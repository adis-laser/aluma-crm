import { Timestamp } from "firebase-admin/firestore";

/** מקור ליד, כפי שמגיע מהטפסים/ערוצי השיווק הקיימים. */
export type LeadSource =
  | "אתר"
  | "טופס באתר"
  | "וואטסאפ"
  | "פייסבוק"
  | "יוטיוב"
  | "המלצה/הפניה"
  | "קמפיין"
  | "מייל"
  | "לקוח קיים";

export type LeadStatus =
  | "ליד חדש"
  | "ממתין לפגישה/פולואפ"
  | "נשלחה דוגמא"
  | "נשלחה הצעת מחיר"
  | "הומר ללקוח קבוע"
  | "קר / לא רלוונטי";

export interface Lead {
  id: string;
  companyName: string;
  /** ח.פ / מספר עוסק - חובה, נדרש להפקת מסמכים במורנינג. */
  taxId?: string;
  contactName?: string;
  phone?: string;
  email?: string;
  source: LeadSource;
  status: LeadStatus;
  /** הטקסט המקורי של הסטטוס במונדיי (יש סטטוסים עדינים יותר, למשל "מעקב עדי"/"מעקב מורן"). */
  rawStatus?: string;
  /** עדי או מורן - בעל הליד. */
  assignedTo?: string;
  /** פולואפ מתוכנן (למשל חודש מהפגישה הראשונה). */
  followUpDate?: Timestamp;
  /** עמודת "שיחה ב-Claude" הקיימת במונדיי - לינק שמתעדכן אוטומטית. */
  claudeConversationLink?: string;
  /** מזוהה כשהליד נסגר לעסקה ("הומר ללקוח קבוע"). */
  convertedToClientId?: string;
  /** מספר מיילי הפולואפ האוטומטיים שכבר נשלחו (0-3). לא מוגדר (ליד ישן) נחשב כ-0. */
  followUpEmailsSent?: number;
  followUpEmailLastSentAt?: Timestamp;
  /** מתעדכן כשהליד לוחץ על "הפסקת שליחה" במייל - עוצר את הרצף האוטומטי. */
  followUpEmailStoppedAt?: Timestamp;
  notes?: string;
  /** סוג הלומדה שהליד ביקש/התעניין בה (למשל "מניעת הטרדה מינית", "בטיחות בעבודה") - טקסט חופשי. */
  interestedLomdaType?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  /** מזהה הפריט המקורי במונדיי, למעקב מיגרציה בלבד. */
  mondayItemId?: string;
}

/** הערה ביומן המעקב של ליד - טקסט חופשי עם חותמת זמן אוטומטית ומי רשם אותה. */
export interface LeadNote {
  id: string;
  leadId: string;
  text: string;
  authorName?: string;
  authorEmail?: string;
  createdAt: Timestamp;
}

/** קובץ שהועלה לליד (למשל הצעת מחיר), נשמר ב-Firebase Storage ומתועד כאן. */
export interface LeadFile {
  id: string;
  leadId: string;
  name: string;
  storagePath: string;
  contentType?: string;
  size?: number;
  authorName?: string;
  authorEmail?: string;
  createdAt: Timestamp;
}
