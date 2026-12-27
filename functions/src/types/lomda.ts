import { Timestamp } from "firebase-admin/firestore";

export type LmsSystem = "ATS" | "ATS ישנה" | "Three" | "SCORM";

export type LomdaStatus =
  | "יצירת לומדה וביצוע התאמות"
  | "בדיקת מערכות"
  | "פעיל"
  | "לא פעיל"
  | "בשירות"
  | "יצירה ללא אוטומציה"
  | "נדרש לחדש"
  | "חידוש לומדה"
  | "נשלח מייל עם הצעה לחידוש";

/**
 * לומדה ורישיון הם ישות אחת: תאריכי ההתחלה/סיום הם תאריכי הרישיון עצמו.
 * שימו לב: המערכת הזו רק קוראת/מעדכנת מטא-דאטה - אין לה שום אחריות
 * על הקבצים/ההרצה בפועל של הלומדה במערכת Three (או ATS/SCORM אחרות).
 */
export interface Lomda {
  id: string;
  /** ללא לקוח = תבנית/קטלוג פנימי, לא שירות ללקוח בפועל (למשל לומדות "בשירות" שהגיעו ממונדיי). */
  clientId?: string;
  /** סוג הלומדה, למשל "מניעת הטרדה מינית", "בטיחות בעבודה" וכו'. */
  type: string;
  userCount?: number;
  annualPrice?: number;
  paymentFrequency?: string;
  licenseStartDate: Timestamp;
  licenseEndDate: Timestamp;
  /** תאריך התחלה/יעד לפתיחה בפועל - משמש למדד "לומדות שנדרש לפתוח החודש". */
  openTargetDate?: Timestamp;
  dealClosedDate?: Timestamp;
  lmsSystem: LmsSystem;
  /** אחסון לכל שפה: מפתח = קוד שפה, ערך = מזהה/קישור אחסון. */
  storagePerLanguage?: Record<string, string>;
  reportFrequency?: string;
  approvalEmails?: string[];
  reportEmails?: string[];
  invoiceStatus?: string;
  status: LomdaStatus;
  /** מתחדש אוטומטית (למשל חוזה רב-שנתי) - לא יוצג כ"נדרש תשומת לב" לקראת סיום רישיון. */
  autoRenew?: boolean;
  /** הטקסט המקורי של הסטטוס במונדיי, לשימור מלא. */
  rawStatus?: string;
  /** מי אחראי על הלומדה (מונדיי: "אחראי"). */
  assignedTo?: string;
  /** לינק לדף הנחיתה של הלומדה עבור העובדים. */
  landingPageUrl?: string;
  /** לינק לטופס החתימה/הצהרת ההשתתפות. */
  signatureFormUrl?: string;
  /** לינק לגיליון גוגל שייטס המשויך ללומדה. */
  googleSheetsUrl?: string;
  /** נדרש תשלום (מונדיי: "נדרש תשלום") - לא/כן/נדרש/לא שולם/הסכם שירות מונה בטיחות לייזר. */
  paymentRequired?: string;
  /** ביטול שליחת תזכורות חידוש אוטומטיות (מונדיי: "ביטול שליחת תזכורות"). */
  remindersDisabled?: boolean;
  /** הערות חופשיות על הלומדה. */
  notes?: string;
  /** סטטוס שליחת הודעת חידוש (מונדיי: "שליחת הודעות חידוש") - שלח הודעה/נשלח בהצלחה. */
  renewalMessageStatus?: string;
  /** תאריך סיום הרישיון שעבורו כבר נשלחה תזכורת אוטומטית (21/7 ימים לפני) - מונע כפילות, ומתאפס אוטומטית בחידוש. */
  renewal21ReminderSentFor?: string;
  renewal7ReminderSentFor?: string;
  /** רשימת השדות שיהיו בטופס ההרשמה/החתימה של הלומדה (למשל שם, ת"ז, מייל, ענף). */
  formFieldsList?: string;
  /** מלל האיגרת/המכתב הנלווה ללומדה. */
  letterText?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  mondayItemId?: string;
}

/** קובץ שהועלה ללומדה (למשל הצעת מחיר), נשמר ב-Firebase Storage ומתועד כאן. */
export interface LomdaFile {
  id: string;
  lomdaId: string;
  name: string;
  storagePath: string;
  contentType?: string;
  size?: number;
  authorName?: string;
  authorEmail?: string;
  createdAt: Timestamp;
}

export type TaskType =
  | "התאמת לומדה"
  | "הכנת טופס ללקוח"
  | "העלאה לשרת"
  | "ולידציה"
  | "שליחת חשבונית עסקה";

export type TaskStatus =
  | "בעבודה/דורש התייחסות"
  | "בוצע"
  | "כרגע לא לשלוח"
  | "רכישה אין צורך";

/**
 * תבנית המשימות הקבועה: זהה לכל סוג לומדה (לא טמפלט נפרד לכל סוג),
 * כפי שאומת מול לוח "משימות לומדות" הקיים במונדיי (185 פריטים).
 * כאשר דיל נסגר (או לומדה נוצרת ידנית) - 5 המשימות האלה נוצרות אוטומטית
 * כ-subcollection מתחת ל-lomdas/{lomdaId}/tasks.
 */
export const FIXED_TASK_TEMPLATE: readonly TaskType[] = [
  "התאמת לומדה",
  "הכנת טופס ללקוח",
  "העלאה לשרת",
  "ולידציה",
  "שליחת חשבונית עסקה",
];

export interface LomdaTask {
  id: string;
  lomdaId: string;
  type: TaskType;
  status: TaskStatus;
  assignedTo?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  mondayItemId?: string;
}
