import { Router } from "express";
import * as admin from "firebase-admin";
import { Timestamp } from "firebase-admin/firestore";
import { FIXED_TASK_TEMPLATE, TaskStatus } from "../types";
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

const DATE_FIELDS = ["licenseStartDate", "licenseEndDate", "openTargetDate", "dealClosedDate"];
const REQUIRED_FIELDS = ["clientId", "type", "licenseStartDate", "licenseEndDate", "lmsSystem", "status"];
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
