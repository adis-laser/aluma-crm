import { Router } from "express";
import * as admin from "firebase-admin";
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
const REQUIRED_FIELDS = ["companyName", "source", "status"];

export const leadsRouter = Router();
leadsRouter.use(requireRole(["admin", "sales"]));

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
  const data = { id: ref.id, ...buildNew(body, DATE_FIELDS) };
  await ref.set(data);
  res.status(201).json(serialize(data));
});

leadsRouter.patch("/:id", async (req, res) => {
  const ref = (await findOr404("leads", req.params.id)).ref;
  await ref.update(buildUpdate(req.body ?? {}, DATE_FIELDS));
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
