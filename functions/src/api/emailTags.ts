import { randomBytes } from "crypto";
import { Router } from "express";
import * as admin from "firebase-admin";
import { requireRole } from "./auth";
import { ApiError, findOr404, serializeDocs } from "./utils";

/**
 * תג מייל לליד, ללקוח או ללומדה: כתובת "חשבון+תג@domain" שמכניסים ל-CC/BCC,
 * ומייל שמגיע אליה נשמר אוטומטית ביעד בסנכרון Gmail.
 *   POST /api/email-tags/:kind/:id/tag     - מחזיר (ויוצר אם חסר) את התג
 *   GET  /api/email-tags/:kind/:id/emails  - המיילים שנשמרו ביעד
 */
export const emailTagsRouter = Router();

emailTagsRouter.use(requireRole(["admin", "sales"]));

const KINDS = ["leads", "clients", "lomdas"] as const;

function collectionFor(kind: string): (typeof KINDS)[number] {
  if (!(KINDS as readonly string[]).includes(kind)) throw new ApiError(404, "לא נמצא");
  return kind as (typeof KINDS)[number];
}

emailTagsRouter.post("/:kind/:id/tag", async (req, res) => {
  const collection = collectionFor(req.params.kind);
  await findOr404(collection, req.params.id);
  const ref = admin.firestore().collection(collection).doc(req.params.id);
  const existing = (await ref.get()).data()?.emailTag as string | undefined;
  if (existing) {
    res.json({ tag: existing });
    return;
  }
  const tag = randomBytes(5).toString("hex");
  await ref.update({ emailTag: tag });
  res.json({ tag });
});

emailTagsRouter.get("/:kind/:id/emails", async (req, res) => {
  const collection = collectionFor(req.params.kind);
  await findOr404(collection, req.params.id);
  const snap = await admin
    .firestore()
    .collection(collection)
    .doc(req.params.id)
    .collection("emails")
    .orderBy("date", "desc")
    .limit(200)
    .get();
  res.json(serializeDocs(snap.docs));
});
