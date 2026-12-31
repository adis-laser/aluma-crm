import * as admin from "firebase-admin";
import { onRequest } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { syncAllAccounts } from "./integrations/gmail/gmail";
import { sendDueFollowUpReminders } from "./jobs/leadReminders";
import { sendDueLeadFollowUpEmails } from "./jobs/leadFollowUpEmails";
import { sendDueRenewalReminders } from "./jobs/renewalReminders";

admin.initializeApp();

/**
 * בדיקת חיים בסיסית לפרויקט. שלב 0 בלבד (הקמה + מיגרציה) - endpoints
 * אמיתיים (CRUD, דשבורד, webhooks) מגיעים בשלב 1 ואילך, לפי תוכנית
 * ההטמעה המאושרת במסמך האפיון.
 */
export const health = onRequest({ invoker: "public" }, (_req, res) => {
  res.json({ ok: true, service: "aluma-crm", phase: 0 });
});

export { api } from "./api";

/** סנכרון מיילים אוטומטי מכל חשבונות Gmail המחוברים, כל 15 דקות. */
export const gmailSync = onSchedule(
  // ברירת המחדל של פונקציה מתוזמנת היא 60 שניות - סנכרון מלא נכשל באמצע, ולכן lastSyncAt לא נשמר.
  { schedule: "every 15 minutes", timeZone: "Asia/Jerusalem", region: "us-central1", timeoutSeconds: 540, memory: "512MiB" },
  async () => {
    await syncAllAccounts();
  }
);

/** תזכורות פולואפ ללידים: פעם ביום בבוקר, יוצר התראה לכל ליד שתאריך הפולואפ שלו הוא היום. */
export const leadFollowUpReminders = onSchedule(
  { schedule: "0 7 * * *", timeZone: "Asia/Jerusalem", region: "us-central1" },
  async () => {
    await sendDueFollowUpReminders();
  }
);

/** תזכורות חידוש רישיון אוטומטיות: פעם ביום בבוקר, מייל ללקוחות שהרישיון מסתיים בעוד 3 שבועות או שבוע. */
export const renewalReminders = onSchedule(
  { schedule: "0 8 * * *", timeZone: "Asia/Jerusalem", region: "us-central1" },
  async () => {
    await sendDueRenewalReminders();
  }
);

/**
 * רצף פולואפ אוטומטי ללידים: עד 3 מיילים, כל יומיים, עם קישור הפסקת שליחה בכל מייל.
 * רץ כל שעה בין 09:00-14:00, בימים א'-ה' בלבד (0=ראשון...4=חמישי) - לא בסופ"ש. מגבלת שליחות
 * לכל הרצה (ר' leadFollowUpEmails.ts) מפזרת תור גדול (למשל לידים ישנים) על פני כמה הרצות/ימים,
 * במקום לשלוח לכולם במכה אחת בהרצה הראשונה.
 */
export const leadFollowUpEmails = onSchedule(
  { schedule: "0 9-14 * * 0-4", timeZone: "Asia/Jerusalem", region: "us-central1" },
  async () => {
    await sendDueLeadFollowUpEmails();
  }
);
