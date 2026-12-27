import { Router } from "express";
import * as admin from "firebase-admin";
import { Timestamp } from "firebase-admin/firestore";
import { FIXED_TASK_TEMPLATE, TaskStatus } from "../types";
import { sendNewHtmlMail } from "../integrations/gmail/gmail";
import { requireRole } from "./auth";
import {
  ApiError,
  buildNew,
  buildUpdate,
  computeRenewedDates,
  findOr404,
  requireFields,
  serialize,
  serializeDocs,
  type RenewMode,
} from "./utils";

const DATE_FIELDS = ["licenseStartDate", "licenseEndDate", "openTargetDate", "dealClosedDate"];
const REQUIRED_FIELDS = ["type", "licenseStartDate", "licenseEndDate", "lmsSystem", "status"];
const DEFAULT_TASK_STATUS: TaskStatus = "בעבודה/דורש התייחסות";

export const lomdasRouter = Router();
lomdasRouter.use(requireRole(["admin", "sales"]));

/** GET /api/lomdas?clientId=... */
lomdasRouter.get("/", async (req, res) => {
  let query: admin.firestore.Query = admin.firestore().collection("lomdas");
  if (typeof req.query.clientId === "string") {
    query = query.where("clientId", "==", req.query.clientId);
  }
  const snap = await query.get();
  res.json(serializeDocs(snap.docs));
});

lomdasRouter.get("/:id", async (req, res) => {
  const snap = await findOr404("lomdas", req.params.id);
  res.json(serialize({ id: snap.id, ...snap.data() }));
});

/**
 * פעולות קבוצתיות על כמה לומדות יחד (נבחרות בצ'קבוקסים ברשימת הלומדות).
 * הנתיבים האלה חייבים לקדום ל-"/:id/..." כדי ש-"bulk" לא ייתפס כ-id.
 */
lomdasRouter.patch("/bulk/status", async (req, res) => {
  const { ids, status } = req.body ?? {};
  if (!Array.isArray(ids) || ids.length === 0) throw new ApiError(400, "יש לבחור לפחות לומדה אחת.");
  if (typeof status !== "string" || !status.trim()) throw new ApiError(400, "יש לבחור סטטוס.");

  const db = admin.firestore();
  const now = Timestamp.now();
  const batch = db.batch();
  for (const id of ids) {
    batch.update(db.collection("lomdas").doc(id), { status, updatedAt: now });
  }
  await batch.commit();
  res.json({ ok: true, updated: ids.length });
});

lomdasRouter.post("/bulk/renew", async (req, res) => {
  const { ids, mode } = req.body ?? {};
  if (!Array.isArray(ids) || ids.length === 0) throw new ApiError(400, "יש לבחור לפחות לומדה אחת.");
  if (mode !== "year" && mode !== "calendarYear") {
    throw new ApiError(400, "יש לבחור מצב חידוש: שנה קדימה או שנה קלנדרית.");
  }

  const db = admin.firestore();
  const refs = ids.map((id: string) => db.collection("lomdas").doc(id));
  const docs = await db.getAll(...refs);
  const now = Timestamp.now();
  const batch = db.batch();
  let renewed = 0;
  for (const doc of docs) {
    if (!doc.exists) continue;
    const currentEnd = (doc.data()!.licenseEndDate as Timestamp).toDate();
    const { start, end } = computeRenewedDates(currentEnd, mode as RenewMode);
    batch.update(doc.ref, {
      licenseStartDate: Timestamp.fromDate(start),
      licenseEndDate: Timestamp.fromDate(end),
      updatedAt: now,
    });
    renewed++;
  }
  await batch.commit();
  res.json({ ok: true, renewed });
});

lomdasRouter.post("/bulk/delete", async (req, res) => {
  const { ids } = req.body ?? {};
  if (!Array.isArray(ids) || ids.length === 0) throw new ApiError(400, "יש לבחור לפחות לומדה אחת.");

  const db = admin.firestore();
  const batch = db.batch();
  for (const id of ids as string[]) {
    const ref = db.collection("lomdas").doc(id);
    const [tasksSnap, filesSnap] = await Promise.all([ref.collection("tasks").get(), ref.collection("files").get()]);
    tasksSnap.docs.forEach((d) => batch.delete(d.ref));
    filesSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(ref);
  }
  await batch.commit();
  res.json({ ok: true, deleted: ids.length });
});

lomdasRouter.get("/:id/tasks", async (req, res) => {
  await findOr404("lomdas", req.params.id);
  const snap = await admin
    .firestore()
    .collection("lomdas")
    .doc(req.params.id)
    .collection("tasks")
    .get();
  res.json(serializeDocs(snap.docs));
});

/**
 * יצירת לומדה. כשהדיל נסגר (dealClosedDate או createTasks: true) נוצרות
 * 5 המשימות מתבנית קבועה כ-subcollection, באותו batch כמו הלומדה.
 */
lomdasRouter.post("/", async (req, res) => {
  const { createTasks, ...body } = req.body ?? {};
  requireFields(body, REQUIRED_FIELDS);

  const db = admin.firestore();
  const ref = db.collection("lomdas").doc();
  const data = { id: ref.id, ...buildNew(body, DATE_FIELDS) };

  const batch = db.batch();
  batch.set(ref, data);
  if (createTasks === true || body.dealClosedDate != null) {
    const now = Timestamp.now();
    for (const type of FIXED_TASK_TEMPLATE) {
      const taskRef = ref.collection("tasks").doc();
      batch.set(taskRef, {
        id: taskRef.id,
        lomdaId: ref.id,
        type,
        status: DEFAULT_TASK_STATUS,
        createdAt: now,
        updatedAt: now,
      });
    }
  }
  await batch.commit();
  res.status(201).json(serialize(data));
});

lomdasRouter.patch("/:id", async (req, res) => {
  const ref = (await findOr404("lomdas", req.params.id)).ref;
  await ref.update(buildUpdate(req.body ?? {}, DATE_FIELDS));
  res.json(serialize({ id: ref.id, ...(await ref.get()).data() }));
});

/**
 * חידוש רישיון הלומדה: ההתחלה היא תאריך הסיום הנוכחי, והסיום - שנה קדימה
 * (mode: "year") או עד סוף השנה הקלנדרית (mode: "calendarYear").
 */
lomdasRouter.post("/:id/renew", async (req, res) => {
  const snap = await findOr404("lomdas", req.params.id);
  const mode = req.body?.mode as RenewMode | "manual";
  let start: Date;
  let end: Date;
  if (mode === "manual") {
    // תאריכים שהוזנו ידנית: תחילת רישיון וסוף רישיון
    start = new Date(req.body?.licenseStartDate);
    end = new Date(req.body?.licenseEndDate);
    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
      throw new ApiError(400, "יש להזין תאריך תחילה וסיום תקינים.");
    }
    if (end <= start) throw new ApiError(400, "תאריך הסיום חייב להיות אחרי תאריך התחילה.");
  } else {
    if (mode !== "year" && mode !== "calendarYear") {
      throw new ApiError(400, "יש לבחור מצב חידוש: שנה קדימה, שנה קלנדרית או תאריך ידני.");
    }
    const currentEnd = (snap.data()!.licenseEndDate as Timestamp).toDate();
    ({ start, end } = computeRenewedDates(currentEnd, mode));
  }
  await snap.ref.update({
    licenseStartDate: Timestamp.fromDate(start),
    licenseEndDate: Timestamp.fromDate(end),
    updatedAt: Timestamp.now(),
  });
  res.json(serialize({ id: snap.id, ...(await snap.ref.get()).data() }));
});

/**
 * שליחת תזכורת חידוש ללקוח של הלומדה, כמייל HTML עם כפתור "תחזרו אליי" -
 * נשלח מחשבון ה-Gmail המחובר, אבל בשם כתובת המערכת (לא כתובת המשתמש האישית).
 */
lomdasRouter.post("/:id/renewal-email", async (req, res) => {
  const snap = await findOr404("lomdas", req.params.id);
  const lomda = snap.data()!;
  if (!lomda.clientId) throw new ApiError(400, "ללומדה הזו אין לקוח משויך.");

  const clientSnap = await admin.firestore().collection("clients").doc(lomda.clientId as string).get();
  if (!clientSnap.exists) throw new ApiError(404, "הלקוח לא נמצא.");
  const client = clientSnap.data()!;
  if (!client.contactEmail) throw new ApiError(400, "ללקוח הזה אין כתובת אימייל.");

  const subject = `חידוש רישיון לומדה ${lomda.type}`;
  const replySubject = encodeURIComponent(subject);
  const logoUrl = "https://aluma-crm.web.app/email/aluma-logo.png";
  const html =
    `<div dir="rtl" style="font-family:Arial,sans-serif;background:#f4f6fb;padding:24px 0;">` +
    `<div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;` +
    `box-shadow:0 1px 4px rgba(0,0,0,0.08);">` +
    `<div style="background:#1e3a8a;padding:20px 24px;text-align:center;">` +
    `<img src="${logoUrl}" alt="אלומה בטיחות ופיתוח הדרכות" width="140" style="display:inline-block;">` +
    `</div>` +
    `<div style="padding:28px 24px;">` +
    `<h2 style="margin:0 0 16px;color:#1e293b;font-size:18px;">תזכורת חידוש רישיון</h2>` +
    `<p style="margin:0 0 12px;color:#334155;font-size:15px;line-height:1.7;">שלום,</p>` +
    `<p style="margin:0 0 20px;color:#334155;font-size:15px;line-height:1.7;">` +
    `רישיון הלומדה "<b>${lomda.type}</b>" מסתיים בקרוב, ונשמח לחדש אותו עבורכם.</p>` +
    `<div style="text-align:center;margin:28px 0;">` +
    `<a href="mailto:service@hadrachot.co.il?subject=${replySubject}" ` +
    `style="display:inline-block;padding:14px 32px;background-color:#2563eb;color:#ffffff;` +
    `text-decoration:none;border-radius:8px;font-weight:bold;font-size:15px;font-family:Arial,sans-serif;">` +
    `תחזרו אליי</a></div>` +
    `<p style="margin:0;color:#64748b;font-size:13px;line-height:1.6;">אפשר גם פשוט להשיב למייל הזה.</p>` +
    `</div>` +
    `<div style="background:#f8fafc;padding:18px 24px;text-align:center;border-top:1px solid #e2e8f0;">` +
    `<p style="margin:0;color:#475569;font-size:13px;">בברכה, <b>צוות אלומה</b></p>` +
    `<p style="margin:4px 0 0;font-size:12px;">` +
    `<a href="mailto:adis@hadrachot.co.il" style="color:#2563eb;text-decoration:none;">adis@hadrachot.co.il</a> · ` +
    `<a href="https://www.hadrachot.co.il" style="color:#2563eb;text-decoration:none;">www.hadrachot.co.il</a></p>` +
    `</div></div></div>`;
  const text = `שלום,\nרישיון הלומדה "${lomda.type}" מסתיים בקרוב, ונשמח לחדש אותו עבורכם.\n` +
    `לתיאום, אפשר להשיב למייל זה.\n\nבברכה,\nצוות אלומה`;

  const sent = await sendNewHtmlMail(req.authedUser!.uid, client.contactEmail as string, subject, html, text);

  // תיעוד המייל שנשלח בהיסטוריית המיילים של הלקוח, כדי שיהיה נראה בכרטיס שלו.
  const emailRef = admin.firestore().collection("clients").doc(lomda.clientId as string).collection("emails").doc(sent.id);
  await emailRef.set({
    id: sent.id,
    gmailId: sent.id,
    threadId: null,
    messageId: null,
    subject,
    from: "service@hadrachot.co.il",
    to: client.contactEmail,
    cc: "",
    date: new Date().toISOString(),
    snippet: text.slice(0, 200),
    body: text,
    direction: "sent",
    accountEmail: "service@hadrachot.co.il",
    source: "crm",
    createdAt: Timestamp.now(),
    createdAuthorName: req.authedUser?.name ?? null,
    createdAuthorEmail: req.authedUser?.email ?? null,
  });

  res.json({ ok: true });
});

/** קבצי הלומדה (למשל הצעת מחיר) - הבייטים כבר הועלו ל-Storage מהדפדפן, כאן רק נרשם המטא-דאטה. */
lomdasRouter.get("/:id/files", async (req, res) => {
  await findOr404("lomdas", req.params.id);
  const snap = await admin
    .firestore()
    .collection("lomdas")
    .doc(req.params.id)
    .collection("files")
    .orderBy("createdAt", "desc")
    .get();
  res.json(serializeDocs(snap.docs));
});

/** רישום קובץ שהועלה ל-Storage תחת lomdas/{id}/files/... */
lomdasRouter.post("/:id/files", async (req, res) => {
  await findOr404("lomdas", req.params.id);
  const body = req.body ?? {};
  requireFields(body, ["name", "storagePath"]);
  if (typeof body.storagePath !== "string" || !body.storagePath.startsWith(`lomdas/${req.params.id}/files/`)) {
    throw new ApiError(400, "storagePath לא תואם ללומדה.");
  }
  const ref = admin.firestore().collection("lomdas").doc(req.params.id).collection("files").doc();
  const data = {
    ...buildNew(body, []),
    id: ref.id,
    lomdaId: req.params.id,
    authorName: req.authedUser?.name ?? null,
    authorEmail: req.authedUser?.email ?? null,
  };
  await ref.set(data);
  res.status(201).json(serialize(data));
});

/** מחיקת קובץ (גם מהתיעוד וגם מ-Storage). */
lomdasRouter.delete("/:id/files/:fileId", async (req, res) => {
  await findOr404("lomdas", req.params.id);
  const fileRef = admin
    .firestore()
    .collection("lomdas")
    .doc(req.params.id)
    .collection("files")
    .doc(req.params.fileId);
  const snap = await fileRef.get();
  if (!snap.exists) throw new ApiError(404, "לא נמצא");
  const storagePath = snap.data()?.storagePath as string | undefined;
  await fileRef.delete();
  if (storagePath) {
    await admin
      .storage()
      .bucket()
      .file(storagePath)
      .delete({ ignoreNotFound: true })
      .catch((err) => console.error("מחיקת קובץ מ-Storage נכשלה", storagePath, err));
  }
  res.json({ ok: true });
});

/** עדכון סטטוס/שיוך של משימה אחת מתוך צ'קליסט הלומדה. */
lomdasRouter.patch("/:id/tasks/:taskId", async (req, res) => {
  await findOr404("lomdas", req.params.id);
  const taskRef = admin
    .firestore()
    .collection("lomdas")
    .doc(req.params.id)
    .collection("tasks")
    .doc(req.params.taskId);
  const snap = await taskRef.get();
  if (!snap.exists) throw new ApiError(404, "לא נמצא");
  await taskRef.update(buildUpdate(req.body ?? {}, []));
  res.json(serialize({ id: taskRef.id, ...(await taskRef.get()).data() }));
});
