import { Router } from "express";
import * as admin from "firebase-admin";

/**
 * תיקון חד-פעמי: דאטה ישנה מבקאפיל ידני הכניסה אובייקטים (לא מחרוזות) לשדות טקסט חופשי
 * בכמה לומדות, מה שגם הציג "[object Object]" וגם הקריס את שמירת הטופס כולו (כולל תאריכים).
 * מוגן בסוד חד-פעמי (DATA_FIX_SECRET), נמחק אחרי השימוש כמו lomdaBackfill הקודם.
 */
export const dataFixRouter = Router();

const TEXT_FIELDS = [
  "type",
  "paymentFrequency",
  "lmsSystem",
  "status",
  "assignedTo",
  "landingPageUrl",
  "signatureFormUrl",
  "googleSheetsUrl",
  "paymentRequired",
  "renewalMessageStatus",
  "notes",
  "formFieldsList",
  "letterText",
];

dataFixRouter.get("/", async (req, res) => {
  const secret = process.env.DATA_FIX_SECRET;
  if (!secret || req.headers["x-fix-secret"] !== secret) {
    res.status(403).json({ error: "forbidden" });
    return;
  }

  const apply = req.query.apply === "true";
  const snap = await admin.firestore().collection("lomdas").get();
  const affected: { id: string; fields: string[] }[] = [];
  const batch = admin.firestore().batch();
  let batchHasWrites = false;

  for (const doc of snap.docs) {
    const data = doc.data();
    const badFields = TEXT_FIELDS.filter((f) => data[f] != null && typeof data[f] !== "string");
    if (badFields.length === 0) continue;
    affected.push({ id: doc.id, fields: badFields });
    if (apply) {
      const update: Record<string, null> = {};
      for (const f of badFields) update[f] = null;
      batch.update(doc.ref, update);
      batchHasWrites = true;
    }
  }

  if (apply && batchHasWrites) await batch.commit();
  res.json({ ok: true, apply, affectedCount: affected.length, affected });
});
