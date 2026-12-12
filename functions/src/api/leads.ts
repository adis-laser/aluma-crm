import { Router } from "express";
import * as admin from "firebase-admin";
import { requireRole } from "./auth";
import {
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
