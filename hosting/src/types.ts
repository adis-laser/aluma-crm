// טיפוסים לתצוגה - משקפים את אובייקטי ה-API (ראו functions/src/types).

// ערכי ה-select - זהים לאיחודים ב-functions/src/types.
export const LEAD_SOURCES = [
  "אתר",
  "טופס באתר",
  "וואטסאפ",
  "פייסבוק",
  "יוטיוב",
  "המלצה/הפניה",
  "קמפיין",
  "מייל",
  "לקוח קיים",
] as const;

export const LEAD_STATUSES = [
  "ליד חדש",
  "ממתין לפגישה/פולואפ",
  "נשלחה דוגמא",
  "נשלחה הצעת מחיר",
  "הומר ללקוח קבוע",
  "קר / לא רלוונטי",
] as const;

export const LMS_SYSTEMS = ["ATS", "ATS ישנה", "Three", "SCORM"] as const;

export const LOMDA_STATUSES = [
  "יצירת לומדה וביצוע התאמות",
  "בדיקת מערכות",
  "פעיל",
  "לא פעיל",
  "בשירות",
  "יצירה ללא אוטומציה",
  "נדרש לחדש",
  "חידוש לומדה",
  "נשלח מייל עם הצעה לחידוש",
] as const;

export const PAYMENT_REQUIRED_OPTIONS = [
  "לא",
  "כן",
  "נדרש",
  "לא שולם",
  "הסכם שירות מונה בטיחות לייזר",
] as const;

export const RENEWAL_MESSAGE_STATUSES = ["שלח הודעה", "נשלח בהצלחה"] as const;

export const TASK_STATUSES = [
  "בעבודה/דורש התייחסות",
  "בוצע",
  "כרגע לא לשלוח",
  "רכישה אין צורך",
] as const;

// תפקידי משתמשים - זהים ל-functions/src/types/user.ts
export const ROLES = ["admin", "sales"] as const;

export type LeadSource = (typeof LEAD_SOURCES)[number];
export type LeadStatus = (typeof LEAD_STATUSES)[number];
export type LmsSystem = (typeof LMS_SYSTEMS)[number];
export type LomdaStatus = (typeof LOMDA_STATUSES)[number];
export type TaskStatus = (typeof TASK_STATUSES)[number];
export type Role = (typeof ROLES)[number];
export const TASK_TYPES = [
  "התאמת לומדה",
  "הכנת טופס ללקוח",
  "העלאה לשרת",
  "ולידציה",
  "שליחת חשבונית עסקה",
] as const;
export type TaskType = (typeof TASK_TYPES)[number];

export interface DashboardSummary {
  month: { from: string; to: string };
  newLeads: { count: number; from: string; to: string };
  lomdasToOpenThisMonth: number;
  activeLomdas: number;
  licensesEndingThisMonth: number;
  activeLomdasByClient: Record<string, number>;
}

export interface RenewalReminderLogEntry {
  id: string;
  lomdaId: string;
  clientId: string;
  clientName: string;
  lomdaType: string;
  window: "manual" | "21" | "7";
  sentAt: string;
}

export interface LeadFollowUpLogEntry {
  id: string;
  leadId: string;
  companyName: string;
  contactName: string | null;
  step: 1 | 2 | 3;
  sentAt: string;
}

export interface Lead {
  id: string;
  companyName: string;
  /** ח.פ / מספר עוסק - חובה, נדרש להפקת מסמכים במורנינג. */
  taxId?: string | null;
  contactName?: string | null;
  phone?: string | null;
  email?: string | null;
  source: LeadSource;
  status: LeadStatus;
  notes?: string | null;
  interestedLomdaType?: string | null;
  followUpDate?: string | null;
  convertedToClientId?: string | null;
  /** שדות מותאמים: מזהה הגדרה -> ערך. */
  customFields?: Record<string, string> | null;
  createdAt: string;
}

export type ClientStatus = "אונבורדינג לקוח" | "פעילים" | "לא פעילים" | "ארכיב";
export type ClientSubscriptionStatus = "בהמתנה" | "פעיל" | "לא פעיל" | "נשלח טופס";

export interface Client {
  id: string;
  name: string;
  taxId: string;
  status?: ClientStatus | null;
  subscriptionStatus?: ClientSubscriptionStatus | null;
  mainPhone?: string | null;
  contactEmail?: string | null;
  sourceLeadId?: string | null;
  /** שדות מותאמים: מזהה הגדרה -> ערך. */
  customFields?: Record<string, string> | null;
  createdAt: string;
}

export interface ClientUpdate {
  id: string;
  clientId: string;
  date: string;
  text: string;
  authorName?: string | null;
  authorEmail?: string | null;
  createdAt: string;
}

export interface ClientFile {
  id: string;
  clientId: string;
  name: string;
  storagePath: string;
  contentType?: string;
  size?: number;
  authorName?: string;
  authorEmail?: string;
  createdAt?: string;
}

export interface LeadNote {
  id: string;
  leadId: string;
  text: string;
  authorName?: string | null;
  authorEmail?: string | null;
  createdAt: string;
}

export interface LeadFile {
  id: string;
  leadId: string;
  name: string;
  storagePath: string;
  contentType?: string;
  size?: number;
  authorName?: string;
  authorEmail?: string;
  createdAt?: string;
}

export interface Contact {
  id: string;
  clientId: string;
  name: string;
  role?: string | null;
  phone?: string | null;
  email?: string | null;
  isPrimary: boolean;
}

export interface Lomda {
  id: string;
  /** ללא לקוח = תבנית/קטלוג פנימי, לא שירות ללקוח בפועל (למשל לומדות "בשירות" שהגיעו ממונדיי). */
  clientId?: string | null;
  type: string;
  userCount?: number | null;
  annualPrice?: number | null;
  paymentFrequency?: string | null;
  licenseStartDate: string;
  licenseEndDate: string;
  openTargetDate?: string | null;
  dealClosedDate?: string | null;
  lmsSystem: LmsSystem;
  status: LomdaStatus;
  /** מתחדש אוטומטית (למשל חוזה רב-שנתי) - לא יוצג כ"נדרש תשומת לב" לקראת סיום רישיון. */
  autoRenew?: boolean;
  assignedTo?: string | null;
  landingPageUrl?: string | null;
  signatureFormUrl?: string | null;
  googleSheetsUrl?: string | null;
  paymentRequired?: string | null;
  remindersDisabled?: boolean;
  notes?: string | null;
  renewalMessageStatus?: string | null;
  formFieldsList?: string | null;
  letterText?: string | null;
  createdAt?: string;
}

export interface LomdaTask {
  id: string;
  lomdaId: string;
  type: TaskType;
  status: TaskStatus;
  createdAt?: string;
}

export interface LomdaFile {
  id: string;
  lomdaId: string;
  name: string;
  storagePath: string;
  contentType?: string;
  size?: number;
  authorName?: string;
  authorEmail?: string;
  createdAt?: string;
}

export interface AppUser {
  uid: string;
  name: string;
  email: string;
  role: Role;
}

export interface LicensePriceRow {
  id: string;
  order: number;
  name: string;
  upTo100?: string | null;
  upTo250?: string | null;
  upTo350?: string | null;
  upTo400?: string | null;
  upTo500?: string | null;
  upTo1000?: string | null;
  notes?: string | null;
}

export type QuoteTrack = "license" | "purchase";

export interface QuoteLine {
  name: string;
  track: QuoteTrack;
  tierLabel: string | null;
  listPrice: number;
  discounted: boolean;
  price: number;
  description: string;
}

export type QuoteDiscountType = "percentage" | "sum";

export interface QuoteDiscount {
  type: QuoteDiscountType;
  amount: number;
}

export interface QuotePreview {
  lines: QuoteLine[];
  total: number;
  discount: QuoteDiscount | null;
  discountAmount: number;
  totalAfterDiscount: number;
}

/** מייל שסונכרן מ-Gmail ושייך לליד. */
export interface LeadEmail {
  id: string;
  subject: string;
  from: string;
  to: string;
  cc: string;
  date: string | null;
  snippet: string;
  direction: "sent" | "received";
  accountEmail: string | null;
  source?: "gmail" | "manual";
}

export interface GmailStatus {
  connected: boolean;
  canSend?: boolean;
  email?: string;
  lastSyncAt?: string | null;
  lastError?: string | null;
}

/** הצעת מחיר שנשמרה בליד: הופקה מהמערכת (crm) או נשלפה ממורנינג (morning). */
export interface QuoteRecord {
  id: string;
  morningDocId: string;
  number: number;
  source: "crm" | "morning";
  documentDate?: string | null;
  /** סכום לפני מע"מ, אחרי הנחה. */
  total: number | null;
  url?: string | null;
  lines?: { name: string; track: QuoteTrack; tierLabel: string | null; price: number }[];
}

export interface LmsPriceRow {
  id: string;
  order: number;
  name: string;
  price: string;
  extraLang?: string | null;
  notes?: string | null;
}
