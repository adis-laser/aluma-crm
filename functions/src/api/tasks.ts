import { Router } from "express";
import * as admin from "firebase-admin";
import { requireRole } from "./auth";
import { serializeTaskDocs } from "./utils";

/** ניהול משימות מרוכז: כל משימות הלומדות (collectionGroup על פני lomdas/*\/tasks). */
export const tasksRouter = Router();
tasksRouter.use(requireRole(["admin", "sales"]));

/** GET /api/tasks?status=...&type=... */
tasksRouter.get("/", async (req, res) => {
  let query: admin.firestore.Query = admin.firestore().collectionGroup("tasks");
  if (typeof req.query.status === "string") {
    query = query.where("status", "==", req.query.status);
  }
  const snap = await query.orderBy("createdAt", "asc").get();
  let rows = serializeTaskDocs(snap.docs) as Array<Record<string, unknown>>;
  if (typeof req.query.type === "string") {
    rows = rows.filter((r) => r.type === req.query.type);
  }
  res.json(rows);
});
