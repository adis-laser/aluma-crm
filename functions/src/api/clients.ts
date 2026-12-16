import { Router } from "express";
import * as admin from "firebase-admin";
import { Timestamp } from "firebase-admin/firestore";
import { sendEmail } from "../integrations/email/client";
import { findMorningClientByTaxId, type MorningClientInfo } from "../integrations/morning/client";
import { ensureMorningClient } from "../integrations/morning/sync";
import { canSendFromScope, sendNewMail } from "../integrations/gmail/gmail";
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

/** מנרמל ערך להשוואה: בלי רווחים מיותרים, באותיות קטנות, וטלפון בלי תווים שאינם ספרות. */
function normalizeForCompare(value: string | undefined | null, field: "name" | "phone" | "email"): string {
  const v = (value ?? "").trim().replace(/\s+/g, " ").toLowerCase();
  return field === "phone" ? v.replace(/\D/g, "") : v;
}

/** הערכים שמורנינג היא המקור שלהם, ממופים לשדות הלקוח ב-CRM. */
function morningValues(m: MorningClientInfo): { name: string; mainPhone: string; contactEmail: string } {
  return {
    name: (m.name ?? "").trim(),
    mainPhone: (m.phone || m.mobile || "").trim(),
    contactEmail: (m.emails?.[0] ?? "").trim(),
  };
}

type MorningCheckStatus = "same" | "different" | "not_found" | "no_taxid";

/**
 * GET /api/clients/morning-check - משווה כל לקוח ב-CRM ללקוח במורנינג לפי ח.פ בלבד.
 * לא כותב כלום. התוצאה: זהה / שונה (עם הערכים משני הצדדים) / לא נמצא במורנינג / אין ח.פ.
 */
clientsRouter.get("/morning-check", async (_req, res) => {
  const snap = await admin.firestore().collection("clients").get();
  const rows: Array<{
    clientId: string;
    name: string;
    taxId: string;
    status: MorningCheckStatus;
    diffs: Array<{ field: "name" | "mainPhone" | "contactEmail"; crm: string; morning: string }>;
  }> = [];
  for (const doc of snap.docs) {
    const c = doc.data() as Client;
    const taxId = (c.taxId ?? "").trim();
    const base = { clientId: doc.id, name: c.name ?? "", taxId };
    if (!taxId) {
      rows.push({ ...base, status: "no_taxid", diffs: [] });
      continue;
    }
    const m = await findMorningClientByTaxId(taxId);
    if (!m) {
      rows.push({ ...base, status: "not_found", diffs: [] });
      continue;
    }
    const mv = morningValues(m);
    const diffs: Array<{ field: "name" | "mainPhone" | "contactEmail"; crm: string; morning: string }> = [];
    if (normalizeForCompare(c.name, "name") !== normalizeForCompare(mv.name, "name") && mv.name) {
      diffs.push({ field: "name", crm: c.name ?? "", morning: mv.name });
    }
    if (normalizeForCompare(c.mainPhone, "phone") !== normalizeForCompare(mv.mainPhone, "phone") && mv.mainPhone) {
      diffs.push({ field: "mainPhone", crm: c.mainPhone ?? "", morning: mv.mainPhone });
    }
    if (normalizeForCompare(c.contactEmail, "email") !== normalizeForCompare(mv.contactEmail, "email") && mv.contactEmail) {
      diffs.push({ field: "contactEmail", crm: c.contactEmail ?? "", morning: mv.contactEmail });
    }
    rows.push({ ...base, status: diffs.length ? "different" : "same", diffs });
  }
  res.json({ rows });
});

/**
 * POST /api/clients/morning-apply  body: { clientIds: string[] }
 * מעדכן ב-CRM את הלקוחות שנבחרו בבדיקה, עם הערכים ממורנינג. רק לקוחות עם התאמה מדויקת לפי ח.פ.
 * לא כותב למורנינג.
 */
clientsRouter.post("/morning-apply", async (req, res) => {
  const ids: unknown = req.body?.clientIds;
  if (!Array.isArray(ids) || ids.some((id) => typeof id !== "string")) {
    throw new ApiError(400, "רשימת לקוחות לא תקינה.");
  }
  const db = admin.firestore();
  let applied = 0;
  const skipped: string[] = [];
  for (const id of ids as string[]) {
    const ref = db.collection("clients").doc(id);
    const snap = await ref.get();
    const c = snap.data() as Client | undefined;
    const taxId = (c?.taxId ?? "").trim();
    const m = c && taxId ? await findMorningClientByTaxId(taxId) : null;
    if (!m) {
      skipped.push(id);
      continue;
    }
    const mv = morningValues(m);
    const update: Record<string, unknown> = { morningClientId: m.id, updatedAt: Timestamp.now() };
    if (mv.name) update.name = mv.name;
    if (mv.mainPhone) update.mainPhone = mv.mainPhone;
    if (mv.contactEmail) update.contactEmail = mv.contactEmail;
    await ref.update(update);
    applied++;
  }
  res.json({ applied, skipped });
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

/**
 * היסטוריה מלאה של הלקוח במקום אחד, מהחדש לישן: עדכונים, מיילים, קבצים, לומדות,
 * וגם הערות ומיילים של הליד שממנו הלקוח נוצר (אם הומר).
 */
clientsRouter.get("/:id/history", async (req, res) => {
  await findOr404("clients", req.params.id);
  const db = admin.firestore();
  const clientRef = db.collection("clients").doc(req.params.id);

  const [updatesSnap, emailsSnap, filesSnap, lomdasSnap, leadsSnap] = await Promise.all([
    clientRef.collection("updates").get(),
    clientRef.collection("emails").get(),
    clientRef.collection("files").get(),
    db.collection("lomdas").where("clientId", "==", req.params.id).get(),
    db.collection("leads").where("convertedToClientId", "==", req.params.id).get(),
  ]);

  type Item = {
    kind: "update" | "email" | "file" | "lomda" | "leadNote" | "leadEmail";
    date: string;
    title: string;
    text: string | null;
    by: string | null;
  };
  const items: Item[] = [];

  for (const u of serializeDocs(updatesSnap.docs) as Array<Record<string, unknown>>) {
    items.push({
      kind: "update",
      date: String(u.date ?? u.createdAt ?? ""),
      title: "עדכון",
      text: (u.text as string) ?? null,
      by: (u.authorName as string) ?? null,
    });
  }
  for (const m of serializeDocs(emailsSnap.docs) as Array<Record<string, unknown>>) {
    const direction = m.direction === "sent" ? "נשלח" : "התקבל";
    items.push({
      kind: "email",
      date: String(m.date ?? ""),
      title: `מייל ${direction}: ${(m.subject as string) || "(ללא נושא)"}`,
      text: (m.snippet as string) || null,
      by: (m.from as string) ?? null,
    });
  }
  for (const f of serializeDocs(filesSnap.docs) as Array<Record<string, unknown>>) {
    items.push({
      kind: "file",
      date: String(f.createdAt ?? ""),
      title: `קובץ: ${(f.name as string) ?? ""}`,
      text: null,
      by: (f.authorName as string) ?? null,
    });
  }
  for (const l of serializeDocs(lomdasSnap.docs) as Array<Record<string, unknown>>) {
    const start = String(l.licenseStartDate ?? "").slice(0, 10);
    const end = String(l.licenseEndDate ?? "").slice(0, 10);
    items.push({
      kind: "lomda",
      date: String(l.licenseStartDate ?? l.createdAt ?? ""),
      title: `לומדה: ${(l.type as string) ?? ""}`,
      text: `רישיון ${start} עד ${end} · סטטוס: ${(l.status as string) ?? "-"}`,
      by: null,
    });
  }
  for (const leadDoc of leadsSnap.docs) {
    const leadName = String(leadDoc.data().companyName ?? "");
    const [notesSnap, leadEmailsSnap] = await Promise.all([
      leadDoc.ref.collection("notes").get(),
      leadDoc.ref.collection("emails").get(),
    ]);
    for (const n of serializeDocs(notesSnap.docs) as Array<Record<string, unknown>>) {
      items.push({
        kind: "leadNote",
        date: String(n.createdAt ?? ""),
        title: `הערה מהליד ${leadName}`,
        text: (n.text as string) ?? null,
        by: (n.authorName as string) ?? null,
      });
    }
    for (const m of serializeDocs(leadEmailsSnap.docs) as Array<Record<string, unknown>>) {
      items.push({
        kind: "leadEmail",
        date: String(m.date ?? ""),
        title: `מייל מהליד ${leadName}: ${(m.subject as string) || "(ללא נושא)"}`,
        text: (m.snippet as string) || null,
        by: (m.from as string) ?? null,
      });
    }
  }

  items.sort((a, b) => b.date.localeCompare(a.date));
  res.json(items.slice(0, 500));
});

/** מיילים שסונכרנו מ-Gmail ושייכים ללקוח (או שנשלחו אליו בתג הלקוח), מהחדש לישן. */
clientsRouter.get("/:id/emails", async (req, res) => {
  await findOr404("clients", req.params.id);
  const snap = await admin
    .firestore()
    .collection("clients")
    .doc(req.params.id)
    .collection("emails")
    .orderBy("date", "desc")
    .limit(200)
    .get();
  res.json(serializeDocs(snap.docs));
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

  // אם חשבון Gmail של המשתמש מחובר עם הרשאת שליחה - שולחים דרכו, והמייל נשמר ב"היסטוריית מיילים" של הלקוח.
  const gmailSnap = await admin.firestore().collection("gmailAccounts").doc(req.authedUser!.uid).get();
  if (gmailSnap.exists && canSendFromScope((gmailSnap.data() as { scope?: string }).scope)) {
    const sent = await sendNewMail(req.authedUser!.uid, client.contactEmail, subject, text);
    const emailRef = admin.firestore().collection("clients").doc(req.params.id).collection("emails").doc(sent.id);
    const emailData = {
      id: sent.id,
      gmailId: sent.id,
      threadId: sent.threadId,
      messageId: null,
      subject,
      from: sent.accountEmail,
      to: client.contactEmail,
      cc: "",
      date: new Date().toISOString(),
      snippet: text.slice(0, 200),
      body: text,
      direction: "sent",
      accountEmail: sent.accountEmail,
      source: "crm",
      createdAt: Timestamp.now(),
      createdAuthorName: req.authedUser?.name ?? null,
      createdAuthorEmail: req.authedUser?.email ?? null,
    };
    await emailRef.set(emailData);
    res.status(201).json(serialize(emailData));
    return;
  }

  // ללא חיבור Gmail עם הרשאת שליחה - שליחה דרך שרת המייל הישן, עם תיעוד ביומן העדכונים.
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
