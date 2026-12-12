import * as admin from "firebase-admin";
import { onRequest } from "firebase-functions/v2/https";

admin.initializeApp();

/**
 * בדיקת חיים בסיסית לפרויקט. שלב 0 בלבד (הקמה + מיגרציה) - endpoints
 * אמיתיים (CRUD, דשבורד, webhooks) מגיעים בשלב 1 ואילך, לפי תוכנית
 * ההטמעה המאושרת במסמך האפיון.
 */
export const health = onRequest((_req, res) => {
  res.json({ ok: true, service: "aluma-crm", phase: 0 });
});

export { api } from "./api";
export { dashboardSummary } from "./dashboard";
