import { Timestamp } from "firebase-admin/firestore";

/** סטטוס הלקוח במחזור החיים (עמודת "סטטוס" במונדיי). */
export type ClientStatus = "אונבורדינג לקוח" | "פעילים" | "לא פעילים" | "ארכיב";

/** סטטוס המינוי (עמודת "סטטוס מינוי" במונדיי - נפרד מסטטוס הלקוח). */
export type ClientSubscriptionStatus = "בהמתנה" | "פעיל" | "לא פעיל" | "נשלח טופס";

export interface Client {
  id: string;
  name: string;
  /** ח.פ / מספר עוסק - מפתח ההתאמה היחיד מול Morning. שדה חדש, לא קיים היסטורית במונדיי. */
  taxId: string;
  /** מזהה הלקוח במורנינג, לאחר התאמה/יצירה (עוסק: אלומה בטיחות ופיתוח הדרכות בע"מ בלבד). */
  morningClientId?: string;
  sourceLeadId?: string;
  status?: ClientStatus;
  subscriptionStatus?: ClientSubscriptionStatus;
  mainPhone?: string;
  contactEmail?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  mondayItemId?: string;
}

/** עדכון חופשי עם תאריך על לקוח (יומן מעקב - שיחה, פולואפ וכד'). */
export interface ClientUpdate {
  id: string;
  clientId: string;
  /** התאריך שהמשתמש בחר (לא בהכרח תאריך היצירה בפועל). */
  date: Timestamp;
  text: string;
  authorName?: string;
  authorEmail?: string;
  createdAt: Timestamp;
}

/** קובץ שהועלה ללקוח (למשל הצעת מחיר), נשמר ב-Firebase Storage ומתועד כאן. */
export interface ClientFile {
  id: string;
  clientId: string;
  name: string;
  storagePath: string;
  contentType?: string;
  size?: number;
  authorName?: string;
  authorEmail?: string;
  createdAt: Timestamp;
}

export interface Contact {
  id: string;
  clientId: string;
  name: string;
  role?: string;
  phone?: string;
  email?: string;
  /** איש הקשר שמקבל התראות חידוש רישיון (מייל + וואטסאפ) - נמען יחיד לכל לקוח כברירת מחדל. */
  isPrimary: boolean;
  createdAt: Timestamp;
  mondayItemId?: string;
}
