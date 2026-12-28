import { Router } from "express";
import { priceQuote } from "./quotes";

/**
 * נתיב אבחון זמני (חד-פעמי): מריץ את חישוב הצעת המחיר (אותה לוגיקה כמו /quotes/preview)
 * עם קלט מהבקשה, ומחזיר את השגיאה המלאה (כולל stack) אם יש - כדי לאתר למה "חישוב מחיר"
 * נכשל ב"שגיאת שרת" במסך הליד. להסרה אחרי השימוש.
 */
export const debugQuoteRouter = Router();

debugQuoteRouter.post("/", async (req, res) => {
  const secret = process.env.DEBUG_QUOTE_SECRET;
  if (!secret || req.headers["x-debug-secret"] !== secret) {
    res.status(403).json({ error: "forbidden" });
    return;
  }
  const employees = Number(req.body?.employees);
  const items = req.body?.items ?? [];
  try {
    const result = await priceQuote(employees, items);
    res.json({ ok: true, result });
  } catch (err) {
    res.json({
      ok: false,
      message: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : null,
    });
  }
});
