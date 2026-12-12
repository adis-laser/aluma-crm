import { Timestamp } from "firebase-admin/firestore";

/**
 * תכתובת ג'ימייל מסונכרנת, משויכת לליד/לקוח. נכתב רק על ידי Cloud
 * Functions (סנכרון דו-כיווני), לעולם לא ישירות מהלקוח.
 */
export interface CorrespondenceThread {
  id: string;
  leadId?: string;
  clientId?: string;
  gmailThreadId: string;
  subject: string;
  lastMessageSnippet?: string;
  lastMessageAt: Timestamp;
  direction: "inbound" | "outbound" | "mixed";
  /**
   * מזהה שמוטבע באימיילים שהמערכת שולחת (למשל בכותרת/כגוף נסתר),
   * כדי שתשובות ישוכרשרו אוטומטית לליד/לקוח הנכון.
   */
  linkIdentifier?: string;
}

export type AlertChannel = "email" | "whatsapp";
export type AlertType = "14_days_before_end" | "on_or_after_end";

/**
 * יומן התראות לקוח (חידוש רישיון). טון: רכה ומזמינה, ללא לחץ.
 * נמען: איש הקשר של הלקוח בלבד. עדי/מורן מקבלים עדכון פנימי נפרד
 * (לא התראה חוזרת ללקוח).
 */
export interface AlertLogEntry {
  id: string;
  lomdaId: string;
  clientId: string;
  channel: AlertChannel;
  type: AlertType;
  recipientContactId: string;
  sentAt: Timestamp;
  internalNotificationSent: boolean;
}
