import { Timestamp } from "firebase-admin/firestore";

export interface Client {
  id: string;
  name: string;
  /** ח.פ / מספר עוסק - מפתח ההתאמה היחיד מול Morning. שדה חדש, לא קיים היסטורית במונדיי. */
  taxId: string;
  /** מזהה הלקוח במורנינג, לאחר התאמה/יצירה (עוסק: אלומה בטיחות ופיתוח הדרכות בע"מ בלבד). */
  morningClientId?: string;
  sourceLeadId?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  mondayItemId?: string;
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
