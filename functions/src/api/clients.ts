import { Router } from "express";
import * as admin from "firebase-admin";
import { ensureMorningClient } from "../integrations/morning/sync";
import type { Client } from "../types/client";
import { requireRole } from "./auth";
import {
  buildNew,
  buildUpdate,
  findOr404,
  requireFields,
  serialize,
  serializeDocs,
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
