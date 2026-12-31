import { Router } from "express";
import * as admin from "firebase-admin";

/**
 * נתיב אבחון זמני (חד-פעמי): משייך את שדה "סוג לומדה מבוקש" ללידים קיימים, לפי mondayItemId,
 * מנתונים שנשלפו ממונדיי (עמודת dropdown_mky7kygf, "interest") שמעולם לא עברו למיגרציה. להסרה אחרי השימוש.
 */
export const debugBackfillLeadInterestRouter = Router();

debugBackfillLeadInterestRouter.post("/", async (req, res) => {
  const secret = process.env.DEBUG_LEAD_BACKFILL_SECRET;
  if (!secret || req.headers["x-debug-secret"] !== secret) {
    res.status(403).json({ error: "forbidden" });
    return;
  }
  const items = (req.body?.items ?? []) as Array<{ mondayItemId: string; interestedLomdaType: string }>;
  const db = admin.firestore();
  let updated = 0;
  let notFound = 0;
  for (const item of items) {
    const snap = await db.collection("leads").where("mondayItemId", "==", item.mondayItemId).limit(1).get();
    if (snap.empty) {
      notFound++;
      continue;
    }
    await snap.docs[0].ref.update({ interestedLomdaType: item.interestedLomdaType });
    updated++;
  }
  res.json({ ok: true, updated, notFound, total: items.length });
});
