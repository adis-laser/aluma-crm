import { Router } from "express";
import * as admin from "firebase-admin";
import { randomBytes } from "crypto";
import { requireRole } from "./auth";
import {
  ApiError,
  buildNew,
  buildUpdate,
  findOr404,
  requireFields,
  serialize,
  serializeDocs,
} from "./utils";

const DATE_FIELDS = ["followUpDate"];
const REQUIRED_FIELDS = ["companyName", "taxId", "source", "status"];

export const leadsRouter = Router();
leadsRouter.use(requireRole(["admin", "sales"]));

/**
 * כשליד הופך ללקוח, הקבצים שהועלו אליו בזמן שהיה ליד (קבצים זמניים) עוברים
 * לקבצי הלקוח החדש - גם ב-Storage (move בפועל, לא העתקה) וגם ברישום ב-Firestore,
 * כך שמופיעים מעכשיו רק תחת "קבצים" בכרטיס הלקוח.
 */
async function transferLeadFilesToClient(leadId: string, clientId: string): Promise<void> {
  const db = admin.firestore();
  const filesSnap = await db.collection("leads").doc(leadId).collection("files").get();
  if (filesSnap.empty) return;
  const bucket = admin.storage().bucket();
  await Promise.all(
    filesSnap.docs.map(async (doc) => {
      const data = doc.data();
      const oldPath = data.storagePath as string | undefined;
      if (!oldPath) return;
      const newPath = oldPath.replace(`leads/${leadId}/files/`, `clients/${clientId}/files/`);
      try {
        await bucket.file(oldPath).move(newPath);
      } catch (err) {
        console.error("העברת קובץ מליד ללקוח נכשלה (Storage)", oldPath, err);
        return;
      }
      const newRef = db.collection("clients").doc(clientId).collection("files").doc();
      await newRef.set({
        name: data.name,
        storagePath: newPath,
        contentType: data.contentType ?? null,
        size: data.size ?? null,
        authorName: data.authorName ?? null,
        authorEmail: data.authorEmail ?? null,
        createdAt: data.createdAt ?? admin.firestore.Timestamp.now(),
        id: newRef.id,
        clientId,
      });
      await doc.ref.delete();
    })
  );
}

/** GET /api/leads?status=... */
leadsRouter.get("/", async (req, res) => {
  let query: admin.firestore.Query = admin.firestore().collection("leads");
  if (typeof req.query.status === "string") {
    query = query.where("status", "==", req.query.status);
  }
  const snap = await query.orderBy("createdAt", "desc").get();
  res.json(serializeDocs(snap.docs));
});

leadsRouter.get("/:id", async (req, res) => {
  const snap = await findOr404("leads", req.params.id);
  res.json(serialize({ id: snap.id, ...snap.data() }));
});

leadsRouter.post("/", async (req, res) => {
  const body = req.body ?? {};
  requireFields(body, REQUIRED_FIELDS);
  const ref = admin.firestore().collection("leads").doc();
  const data = { id: ref.id, followUpEmailsSent: 0, ...buildNew(body, DATE_FIELDS) };
  await ref.set(data);
  res.status(201).json(serialize(data));
});

leadsRouter.patch("/:id", async (req, res) => {
  const before = await findOr404("leads", req.params.id);
  const ref = before.ref;
  if (req.body && "taxId" in req.body && !String(req.body.taxId ?? "").trim()) {
    throw new ApiError(400, "חובה להזין ח.פ / מספר עוסק.");
  }
  const update = buildUpdate(req.body ?? {}, DATE_FIELDS);
  await ref.update(update);
  const newClientId = update.convertedToClientId;
  const justConverted =
    typeof newClientId === "string" && newClientId && !before.data()?.convertedToClientId;
  if (justConverted) {
    await transferLeadFilesToClient(req.params.id, newClientId as string);
  }
  res.json(serialize({ id: ref.id, ...(await ref.get()).data() }));
});

leadsRouter.delete("/:id", async (req, res) => {
  const ref = (await findOr404("leads", req.params.id)).ref;
  await ref.delete();
  res.json({ ok: true });
});

/** יומן הערות על ליד: טקסט חופשי + חותמת זמן אוטומטית + מי רשם אותה. */
leadsRouter.get("/:id/notes", async (req, res) => {
  await findOr404("leads", req.params.id);
  const snap = await admin
    .firestore()
    .collection("leads")
    .doc(req.params.id)
    .collection("notes")
    .orderBy("createdAt", "desc")
    .get();
  res.json(serializeDocs(snap.docs));
});

leadsRouter.post("/:id/notes", async (req, res) => {
  await findOr404("leads", req.params.id);
  const body = req.body ?? {};
  requireFields(body, ["text"]);
  const ref = admin.firestore().collection("leads").doc(req.params.id).collection("notes").doc();
  const data = {
    ...buildNew({ text: body.text }, []),
    id: ref.id,
    leadId: req.params.id,
    authorName: req.authedUser?.name ?? null,
    authorEmail: req.authedUser?.email ?? null,
  };
  await ref.set(data);
  res.status(201).json(serialize(data));
});

/** מיילים שסונכרנו מ-Gmail ושייכים לליד, מהחדש לישן. */
leadsRouter.get("/:id/emails", async (req, res) => {
  await findOr404("leads", req.params.id);
  const snap = await admin
    .firestore()
    .collection("leads")
    .doc(req.params.id)
    .collection("emails")
    .orderBy("date", "desc")
    .limit(200)
    .get();
  res.json(serializeDocs(snap.docs));
});

/**
 * תג מייל לליד: מחזיר (ויוצר אם חסר) תג ייחודי. כתובת הליד היא כתובת Gmail של המשתמש עם "+תג",
 * ומייל שבו הכתובת מופיעה (CC/BCC/To) נשמר אוטומטית בליד בסנכרון.
 */
leadsRouter.post("/:id/email-tag", async (req, res) => {
  await findOr404("leads", req.params.id);
  const ref = admin.firestore().collection("leads").doc(req.params.id);
  const existing = (await ref.get()).data()?.emailTag as string | undefined;
  if (existing) {
    res.json({ tag: existing });
    return;
  }
  const tag = randomBytes(5).toString("hex");
  await ref.update({ emailTag: tag });
  res.json({ tag });
});

/** הוספת מייל ידנית לליד (למיילים שהסנכרון לא תפס). */
leadsRouter.post("/:id/emails", async (req, res) => {
  await findOr404("leads", req.params.id);
  const body = req.body ?? {};
  const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const subject = text(body.subject);
  const snippet = text(body.snippet);
  if (!subject && !snippet) throw new ApiError(400, "יש להזין נושא או תוכן למייל.");
  const direction = body.direction === "sent" ? "sent" : "received";
  const parsedDate = text(body.date) ? new Date(text(body.date)) : new Date();
  if (Number.isNaN(parsedDate.getTime())) throw new ApiError(400, "תאריך לא תקין.");

  const ref = admin.firestore().collection("leads").doc(req.params.id).collection("emails").doc();
  const data = {
    id: ref.id,
    gmailId: null,
    threadId: null,
    subject,
    from: text(body.from),
    to: text(body.to),
    cc: "",
    date: parsedDate.toISOString(),
    snippet,
    direction,
    accountEmail: null,
    source: "manual",
    createdAt: admin.firestore.Timestamp.now(),
    createdAuthorName: req.authedUser?.name ?? null,
    createdAuthorEmail: req.authedUser?.email ?? null,
  };
  await ref.set(data);
  res.status(201).json(serialize(data));
});

/** מחיקת מייל שהוזן ידנית. מיילים שסונכרנו מ-Gmail לא נמחקים מכאן. */
leadsRouter.delete("/:id/emails/:emailId", async (req, res) => {
  await findOr404("leads", req.params.id);
  const ref = admin.firestore().collection("leads").doc(req.params.id).collection("emails").doc(req.params.emailId);
  const snap = await ref.get();
  if (!snap.exists) throw new ApiError(404, "לא נמצא");
  if (snap.data()?.source !== "manual") throw new ApiError(400, "אפשר למחוק רק מיילים שהוזנו ידנית.");
  await ref.delete();
  res.json({ ok: true });
});

/** קבצי הליד (למשל הצעת מחיר) - הבייטים כבר הועלו ל-Storage מהדפדפן, כאן רק נרשם המטא-דאטה. */
leadsRouter.get("/:id/files", async (req, res) => {
  await findOr404("leads", req.params.id);
  const snap = await admin
    .firestore()
    .collection("leads")
    .doc(req.params.id)
    .collection("files")
    .orderBy("createdAt", "desc")
    .get();
  res.json(serializeDocs(snap.docs));
});

/** רישום קובץ שהועלה ל-Storage תחת leads/{id}/files/... */
leadsRouter.post("/:id/files", async (req, res) => {
  await findOr404("leads", req.params.id);
  const body = req.body ?? {};
  requireFields(body, ["name", "storagePath"]);
  if (typeof body.storagePath !== "string" || !body.storagePath.startsWith(`leads/${req.params.id}/files/`)) {
    throw new ApiError(400, "storagePath לא תואם לליד.");
  }
  const ref = admin.firestore().collection("leads").doc(req.params.id).collection("files").doc();
  const data = {
    ...buildNew(body, []),
    id: ref.id,
    leadId: req.params.id,
    authorName: req.authedUser?.name ?? null,
    authorEmail: req.authedUser?.email ?? null,
  };
  await ref.set(data);
  res.status(201).json(serialize(data));
});

/** מחיקת קובץ (גם מהתיעוד וגם מ-Storage). */
leadsRouter.delete("/:id/files/:fileId", async (req, res) => {
  await findOr404("leads", req.params.id);
  const fileRef = admin
    .firestore()
    .collection("leads")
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
