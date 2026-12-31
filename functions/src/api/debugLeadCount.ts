import { Router } from "express";
import * as admin from "firebase-admin";

/**
 * נתיב אבחון זמני (חד-פעמי): סופר כמה לידים קיימים יכנסו לרצף הפולואפ האוטומטי
 * (לא קרים/הומרו, יש להם מייל) ברגע שהוא מופעל גם על לידים ישנים. להסרה אחרי השימוש.
 */
export const debugLeadCountRouter = Router();

const SKIP_STATUSES = new Set(["הומר ללקוח קבוע", "קר / לא רלוונטי"]);

debugLeadCountRouter.get("/", async (req, res) => {
  const secret = process.env.DEBUG_LEAD_COUNT_SECRET;
  if (!secret || req.headers["x-debug-secret"] !== secret) {
    res.status(403).json({ error: "forbidden" });
    return;
  }
  const snap = await admin.firestore().collection("leads").select("companyName", "email", "status").get();
  let total = 0;
  let eligible = 0;
  const names: string[] = [];
  for (const doc of snap.docs) {
    total++;
    const data = doc.data();
    if (!data.email) continue;
    if (SKIP_STATUSES.has(data.status as string)) continue;
    eligible++;
    names.push(data.companyName as string);
  }
  res.json({ totalLeads: total, eligibleForFollowUp: eligible, eligibleNames: names });
});
