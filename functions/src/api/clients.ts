import { Router } from "express";
import * as admin from "firebase-admin";
import { Timestamp } from "firebase-admin/firestore";
import { sendEmail } from "../integrations/email/client";
import { ensureMorningClient } from "../integrations/morning/sync";
import type { Client } from "../types/client";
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

const REQUIRED_FIELDS = ["name", "taxId"];
const UPDATE_DATE_FIELDS = ["date"];

export const clientsRouter = Router();
clientsRouter.use(requireRole(["admin", "sales"]));

clientsRouter.get("/", async (_req, res) => {
  const snap = await admin.firestore().collection("clients").get();
  res.json(serializeDocs(snap.docs));
});

clientsRouter.get("/:id", async (req, res) => {
  const snap = await findOr404("clients", req.params.id);
  res.json(serialize({ id: snap.id, ...snap.data() }));
});

/** אנשי הקשר של לקוח (אוסף contacts שטוח, מסונן לפי clientId). */
clientsRouter.get("/:id/contacts", async (req, res) => {
  await findOr404("clients", req.params.id);
  const snap = await admin
    .firestore()
    .collection("contacts")
    .where("clientId", "==", req.params.id)
    .get();
  res.json(serializeDocs(snap.docs));
});

clientsRouter.post("/", async (req, res) => {
  const body = req.body ?? {};
  requireFields(body, REQUIRED_FIELDS);
  const ref = admin.firestore().collection("clients").doc();
  const data = { id: ref.id, ...buildNew(body, []) };
  await ref.set(data);

  // יוצר את הלקוח גם במורנינג. לא חוסם את יצירת הלקוח ב-CRM אם מורנינג לא מוגדר/נכשל.
  try {
    const morningClientId = await ensureMorningClient(data as unknown as Client);
    (data as Record<string, unknown>).morningClientId = morningClientId;
  } catch (err) {
    console.error("ensureMorningClient failed for new client", ref.id, err);
  }

  res.status(201).json(serialize(data));
});

/** הוספת איש קשר לקיים ללקוח. */
clientsRouter.post("/:id/contacts", async (req, res) => {
  await findOr404("clients", req.params.id);
  const body = { ...(req.body ?? {}), clientId: req.params.id };
  requireFields(body, ["name"]);
  if (body.isPrimary === undefined) body.isPrimary = false;
  const ref = admin.firestore().collection("contacts").doc();
  const data = { id: ref.id, ...buildNew(body, []) };
  await ref.set(data);
  res.status(201).json(serialize(data));
});

/** עדכון איש קשר. */
clientsRouter.patch("/:id/contacts/:contactId", async (req, res) => {
  const ref = (await findOr404("contacts", req.params.contactId)).ref;
  await ref.update(buildUpdate(req.body ?? {}, []));
  res.json(serialize({ id: ref.id, ...(await ref.get()).data() }));
});

clientsRouter.patch("/:id", async (req, res) => {
  const ref = (await findOr404("clients", req.params.id)).ref;
  await ref.update(buildUpdate(req.body ?? {}, []));
  res.json(serialize({ id: ref.id, ...(await ref.get()).data() }));
});

/**
 * חידוש רישיון לכל הלומדות של הלקוח בבת אחת, באותו מצב חידוש
 * (שנה קדימה / שנה קלנדרית) כמו ב-POST /lomdas/:id/renew.
 */
clientsRouter.post("/:id/renew-lomdas", async (req, res) => {
  await findOr404("clients", req.params.id);
  const mode = req.body?.mode as RenewMode;
  if (mode !== "year" && mode !== "calendarYear") {
    throw new ApiError(400, "יש לבחור מצב חידוש: שנה קדימה או שנה קלנדרית.");
  }

  const db = admin.firestore();
  const lomdasSnap = await db.collection("lomdas").where("clientId", "==", req.params.id).get();
  if (lomdasSnap.empty) {
    res.json({ ok: true, renewed: 0 });
    return;
  }

  const now = Timestamp.now();
  const batch = db.batch();
  for (const doc of lomdasSnap.docs) {
    const currentEnd = (doc.data().licenseEndDate as Timestamp).toDate();
    const { start, end } = computeRenewedDates(currentEnd, mode);
    batch.update(doc.ref, {
      licenseStartDate: Timestamp.fromDate(start),
      licenseEndDate: Timestamp.fromDate(end),
      updatedAt: now,
    });
  }
  await batch.commit();
  res.json({ ok: true, renewed: lomdasSnap.docs.length });
});

/**
 * מחיקת לקוח. חסום אם יש לו לומדות (חייבים למחוק/להעביר אותן קודם), כדי שלא
 * יישארו לומדות עם clientId יתום. אנשי קשר ויומן העדכונים נמחקים ביחד.
 */
clientsRouter.delete("/:id", async (req, res) => {
  const ref = (await findOr404("clients", req.params.id)).ref;
  const db = admin.firestore();

  const lomdasSnap = await db.collection("lomdas").where("clientId", "==", req.params.id).limit(1).get();
  if (!lomdasSnap.empty) {
    throw new ApiError(400, "לא ניתן למחוק לקוח שיש לו לומדות. יש למחוק או להעביר את הלומדות קודם.");
  }

  const [contactsSnap, updatesSnap, filesSnap] = await Promise.all([
    db.collection("contacts").where("clientId", "==", req.params.id).get(),
    ref.collection("updates").get(),
    ref.collection("files").get(),
  ]);
  const batch = db.batch();
  contactsSnap.docs.forEach((d) => batch.delete(d.ref));
  updatesSnap.docs.forEach((d) => batch.delete(d.ref));
  filesSnap.docs.forEach((d) => batch.delete(d.ref));
  batch.delete(ref);
  await batch.commit();

  await Promise.all(
    filesSnap.docs.map((d) => {
      const storagePath = d.data()?.storagePath as string | undefined;
      if (!storagePath) return Promise.resolve();
      return admin
        .storage()
        .bucket()
        .file(storagePath)
        .delete({ ignoreNotFound: true })
        .catch((err) => console.error("מחיקת קובץ מ-Storage נכשלה", storagePath, err));
    })
  );

  res.json({ ok: true });
});

/** קבצי הלקוח (למשל הצעת מחיר) - הבייטים כבר הועלו ל-Storage מהדפדפן, כאן רק נרשם המטא-דאטה. */
clientsRouter.get("/:id/files", async (req, res) => {
  await findOr404("clients", req.params.id);
  const snap = await admin
    .firestore()
    .collection("clients")
    .doc(req.params.id)
    .collection("files")
    .orderBy("createdAt", "desc")
    .get();
  res.json(serializeDocs(snap.docs));
});

/** רישום קובץ שהועלה ל-Storage תחת clients/{id}/files/... */
clientsRouter.post("/:id/files", async (req, res) => {
  await findOr404("clients", req.params.id);
  const body = req.body ?? {};
  requireFields(body, ["name", "storagePath"]);
  if (typeof body.storagePath !== "string" || !body.storagePath.startsWith(`clients/${req.params.id}/files/`)) {
    throw new ApiError(400, "storagePath לא תואם ללקוח.");
  }
  const ref = admin.firestore().collection("clients").doc(req.params.id).collection("files").doc();
  const data = {
    ...buildNew(body, []),
    id: ref.id,
    clientId: req.params.id,
    authorName: req.authedUser?.name ?? null,
    authorEmail: req.authedUser?.email ?? null,
  };
  await ref.set(data);
  res.status(201).json(serialize(data));
});

/** מחיקת קובץ לקוח (גם מהתיעוד וגם מ-Storage). */
clientsRouter.delete("/:id/files/:fileId", async (req, res) => {
  await findOr404("clients", req.params.id);
  const fileRef = admin
    .firestore()
    .collection("clients")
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

/** עדכונים חופשיים עם תאריך על הלקוח (יומן מעקב), מהחדש לישן. */
clientsRouter.get("/:id/updates", async (req, res) => {
  await findOr404("clients", req.params.id);
  const snap = await admin
    .firestore()
    .collection("clients")
    .doc(req.params.id)
    .collection("updates")
    .orderBy("date", "desc")
    .get();
  res.json(serializeDocs(snap.docs));
});

/**
 * שליחת מייל ללקוח (לכתובת contactEmail) ותיעוד אוטומטי ביומן העדכונים.
 * דורש GMAIL_SENDER_EMAIL / GMAIL_APP_PASSWORD מוגדרים בסביבת ה-functions.
 */
clientsRouter.post("/:id/send-email", async (req, res) => {
  const snap = await findOr404("clients", req.params.id);
  const client = { id: snap.id, ...snap.data() } as Client;
  if (!client.contactEmail) {
    throw new ApiError(400, "אין כתובת מייל ליצירת קשר ללקוח.");
  }
  const body = req.body ?? {};
  requireFields(body, ["subject", "text"]);
  const subject = String(body.subject).trim();
  const text = String(body.text).trim();
  if (!subject || !text) {
    throw new ApiError(400, "נושא ותוכן המייל נדרשים.");
  }

  await sendEmail({ to: client.contactEmail, subject, text });

  const ref = admin.firestore().collection("clients").doc(req.params.id).collection("updates").doc();
  const updateBody = {
    text: `נשלח מייל ל-${client.contactEmail}\nנושא: ${subject}\n\n${text}`,
    date: new Date().toISOString(),
  };
  const data = {
    ...buildNew(updateBody, UPDATE_DATE_FIELDS),
    id: ref.id,
    clientId: req.params.id,
    authorName: req.authedUser?.name ?? null,
    authorEmail: req.authedUser?.email ?? null,
  };
  await ref.set(data);

  res.status(201).json(serialize(data));
});

clientsRouter.post("/:id/updates", async (req, res) => {
  await findOr404("clients", req.params.id);
  const body = req.body ?? {};
  requireFields(body, ["text", "date"]);
  const ref = admin.firestore().collection("clients").doc(req.params.id).collection("updates").doc();
  const data = {
    ...buildNew(body, UPDATE_DATE_FIELDS),
    id: ref.id,
    clientId: req.params.id,
    authorName: req.authedUser?.name ?? null,
    authorEmail: req.authedUser?.email ?? null,
  };
  await ref.set(data);
  res.status(201).json(serialize(data));
});
