import { Router } from "express";
import * as admin from "firebase-admin";

/**
 * נתיב אבחון זמני (חד-פעמי): מציג את הלומדות שנכנסות לחישוב כרטיס "הכנסה"
 * בדשבורד, עם המחיר השנתי שלהן, כדי לבדוק למה הסכום נמוך מהצפוי. להסרה
 * אחרי השימוש.
 */
export const debugRevenueRouter = Router();

debugRevenueRouter.get("/", async (req, res) => {
  const secret = process.env.DEBUG_REVENUE_SECRET;
  if (!secret || req.headers["x-debug-secret"] !== secret) {
    res.status(403).json({ error: "forbidden" });
    return;
  }
  const year = Number(req.query.year);
  const month = Number(req.query.month); // 0-11
  const snap = await admin.firestore().collection("lomdas").get();
  const rows = snap.docs
    .map((d) => {
      const data = d.data();
      const raw = data.licenseStartDate;
      const date = raw?.toDate ? raw.toDate() : raw ? new Date(raw) : null;
      return { id: d.id, date, data };
    })
    .filter((r) => r.date && !isNaN(r.date.getTime()) && r.date.getFullYear() === year && r.date.getMonth() === month)
    .map((r) => ({
      id: r.id,
      type: r.data.type,
      clientId: r.data.clientId ?? null,
      licenseStartDate: r.date!.toISOString(),
      annualPrice: r.data.annualPrice ?? null,
      paymentFrequency: r.data.paymentFrequency ?? null,
      status: r.data.status,
    }));
  const total = rows.reduce((sum, r) => sum + (r.annualPrice ?? 0), 0);
  res.json({ ok: true, count: rows.length, total, rows });
});
