import { Timestamp } from "firebase-admin/firestore";
import {
  MondayItem,
  colText,
  colLinkedItemIds,
} from "./mondayClient";
import {
  LEAD_COLUMNS,
  CLIENT_COLUMNS,
  CONTACT_COLUMNS,
  LOMDA_COLUMNS,
  LOMDA_TASK_COLUMNS,
} from "./config";
import type { Lead, LeadSource, LeadStatus } from "../types/lead";
import type { Client, Contact } from "../types/client";
import type { Lomda, LmsSystem, LomdaStatus } from "../types/lomda";
import type { LomdaTask, TaskStatus, TaskType } from "../types/lomda";

function toTimestamp(dateText: string | null): Timestamp | undefined {
  if (!dateText) return undefined;
  const d = new Date(dateText);
  if (Number.isNaN(d.getTime())) return undefined;
  return Timestamp.fromDate(d);
}

const LEAD_STATUS_MAP: Record<string, LeadStatus> = {
  "ליד חדש": "ליד חדש",
  "ממתין לפגישה": "ממתין לפגישה/פולואפ",
  "פולואפ": "ממתין לפגישה/פולואפ",
  "מעקב עדי": "ממתין לפגישה/פולואפ",
  "מעקב מורן": "ממתין לפגישה/פולואפ",
  "נשלחה הצעה והסבר": "נשלחה הצעת מחיר",
  "הוכנה דוגמא אוטומטית": "נשלחה הצעת מחיר",
  "הומר ללקוח": "הומר ללקוח קבוע",
  "נפתח כלקוח ידני": "הומר ללקוח קבוע",
  "לא רלוונטי": "קר / לא רלוונטי",
  "אולי בהמשך": "קר / לא רלוונטי",
};

const LEAD_SOURCE_MAP: Record<string, LeadSource> = {
  "אתר": "אתר",
  "טופס באתר": "טופס באתר",
  "ווצאפ": "וואטסאפ",
  "ווצאפ ממונים": "וואטסאפ",
  "ואצאפ אתר": "וואטסאפ",
  "פייסבוק": "פייסבוק",
  "פיסבוק": "פייסבוק",
  "יוטיוב": "יוטיוב",
  "הפניה": "המלצה/הפניה",
  "המלצה": "המלצה/הפניה",
  "קמפיין": "קמפיין",
  "מייל": "מייל",
  "לקוח קיים": "לקוח קיים",
};

const LOMDA_SYSTEM_MAP: Record<string, LmsSystem> = {
  ats: "ATS",
  "ats חדשה": "ATS",
  three: "Three",
  scorm: "SCORM",
};

const LOMDA_STATUS_MAP: Record<string, LomdaStatus> = {
  "יצירת לומדה וביצוע התאמות": "יצירת לומדה וביצוע התאמות",
  "בדיקת מערכות": "בדיקת מערכות",
  "פעיל": "פעיל",
  "לא פעיל": "לא פעיל",
  "בשירות": "בשירות",
  "יצירה ללא אוטמציה": "יצירה ללא אוטומציה",
  "נדרש לחדש": "נדרש לחדש",
  "חידוש לומדה": "חידוש לומדה",
  "נשלח מייל עם הצעה לחידוש": "נשלח מייל עם הצעה לחידוש",
};

export function transformLead(item: MondayItem): Omit<Lead, "id"> {
  const rawStatus = colText(item, LEAD_COLUMNS.status) ?? "ליד חדש";
  const rawSource = colText(item, LEAD_COLUMNS.source) ?? "אתר";
  const linkedClients = colLinkedItemIds(item, LEAD_COLUMNS.clientRelation);
  const now = Timestamp.now();

  return {
    companyName: item.name,
    contactName: colText(item, LEAD_COLUMNS.contactName) ?? undefined,
    phone: colText(item, LEAD_COLUMNS.phone) ?? undefined,
    email: colText(item, LEAD_COLUMNS.email) ?? undefined,
    source: LEAD_SOURCE_MAP[rawSource] ?? "אתר",
    status: LEAD_STATUS_MAP[rawStatus] ?? "ליד חדש",
    rawStatus,
    followUpDate: toTimestamp(colText(item, LEAD_COLUMNS.meetingDate)),
    claudeConversationLink:
      colText(item, LEAD_COLUMNS.claudeConversationLink) ?? undefined,
    convertedToClientId: linkedClients[0], // ממופה בפועל ל-id החדש בשלב ה-linking
    notes: colText(item, LEAD_COLUMNS.notes) ?? undefined,
    createdAt: toTimestamp(colText(item, LEAD_COLUMNS.entryDate)) ?? now,
    updatedAt: now,
    mondayItemId: item.id,
  };
}

export function transformClient(item: MondayItem): Omit<Client, "id"> {
  const now = Timestamp.now();
  return {
    name: item.name,
    // ח.פ/עוסק לא קיים במונדיי - יושלם בנפרד (ראו שאלות פתוחות באפיון).
    // placeholder ריק כדי שלא לחסום את המיגרציה; למלא לפני ההתאמה מול Morning.
    taxId: "",
    createdAt: toTimestamp(colText(item, CLIENT_COLUMNS.workStartDate)) ?? now,
    updatedAt: now,
    mondayItemId: item.id,
  };
}

export function transformContact(item: MondayItem): Omit<Contact, "id" | "clientId"> & {
  mondayClientIds: string[];
} {
  const now = Timestamp.now();
  return {
    name: item.name,
    phone: colText(item, CONTACT_COLUMNS.phone) ?? undefined,
    email: colText(item, CONTACT_COLUMNS.email) ?? undefined,
    isPrimary: false, // אין סימון "איש קשר ראשי" במונדיי - לקבוע ידנית לאחר המיגרציה.
    createdAt: now,
    mondayItemId: item.id,
    mondayClientIds: colLinkedItemIds(item, CONTACT_COLUMNS.clientRelation),
  };
}

export function transformLomda(
  item: MondayItem
): Omit<Lomda, "id" | "clientId"> & { mondayClientIds: string[] } {
  const now = Timestamp.now();
  const rawStatus = colText(item, LOMDA_COLUMNS.status) ?? "יצירת לומדה וביצוע התאמות";
  const rawType = colText(item, LOMDA_COLUMNS.type) ?? item.name;
  const rawSystem = (colText(item, LOMDA_COLUMNS.system) ?? "").toLowerCase();
  const userCountText = colText(item, LOMDA_COLUMNS.userCount);
  const priceText = colText(item, LOMDA_COLUMNS.annualPriceExclVat);

  const storagePerLanguage: Record<string, string> = {};
  const storageLink = colText(item, LOMDA_COLUMNS.storageLink);
  if (storageLink) storagePerLanguage["he"] = storageLink;
  const en = colText(item, LOMDA_COLUMNS.storageEnglish);
  if (en) storagePerLanguage["en"] = en;
  const ru = colText(item, LOMDA_COLUMNS.storageRussian);
  if (ru) storagePerLanguage["ru"] = ru;

  const approvalEmail = colText(item, LOMDA_COLUMNS.approvalEmail);
  const reportEmail = colText(item, LOMDA_COLUMNS.reportEmail);

  const startDate = toTimestamp(colText(item, LOMDA_COLUMNS.startDate)) ?? now;
  const endDate = toTimestamp(colText(item, LOMDA_COLUMNS.endDate)) ?? now;
  const remindersDisabledText = colText(item, LOMDA_COLUMNS.remindersDisabled);

  return {
    type: rawType,
    userCount: userCountText ? Number(userCountText) : undefined,
    annualPrice: priceText ? Number(priceText) : undefined,
    paymentFrequency: colText(item, LOMDA_COLUMNS.paymentFrequency) ?? undefined,
    licenseStartDate: startDate,
    licenseEndDate: endDate,
    openTargetDate: startDate,
    lmsSystem: LOMDA_SYSTEM_MAP[rawSystem] ?? "ATS",
    storagePerLanguage:
      Object.keys(storagePerLanguage).length > 0 ? storagePerLanguage : undefined,
    reportFrequency: colText(item, LOMDA_COLUMNS.reportFrequency) ?? undefined,
    approvalEmails: approvalEmail ? [approvalEmail] : undefined,
    reportEmails: reportEmail ? [reportEmail] : undefined,
    invoiceStatus: colText(item, LOMDA_COLUMNS.invoiceStatus) ?? undefined,
    status: LOMDA_STATUS_MAP[rawStatus] ?? "יצירת לומדה וביצוע התאמות",
    rawStatus,
    assignedTo: colText(item, LOMDA_COLUMNS.owner) ?? undefined,
    landingPageUrl: colText(item, LOMDA_COLUMNS.landingPageLink) ?? undefined,
    signatureFormUrl: colText(item, LOMDA_COLUMNS.signatureFormLink) ?? undefined,
    googleSheetsUrl: colText(item, LOMDA_COLUMNS.googleSheetsLink) ?? undefined,
    paymentRequired: colText(item, LOMDA_COLUMNS.paymentRequired) ?? undefined,
    remindersDisabled: remindersDisabledText ? remindersDisabledText === "כן" : undefined,
    notes: colText(item, LOMDA_COLUMNS.notes) ?? undefined,
    renewalMessageStatus: colText(item, LOMDA_COLUMNS.renewalMessageStatus) ?? undefined,
    formFieldsList: colText(item, LOMDA_COLUMNS.formFieldsList) ?? undefined,
    letterText: colText(item, LOMDA_COLUMNS.letterText) ?? undefined,
    createdAt: now,
    updatedAt: now,
    mondayItemId: item.id,
    mondayClientIds: colLinkedItemIds(item, LOMDA_COLUMNS.clientRelation),
  };
}

const TASK_TYPE_PREFIXES: TaskType[] = [
  "התאמת לומדה",
  "הכנת טופס ללקוח",
  "העלאה לשרת",
  "ולידציה",
  "שליחת חשבונית עסקה",
];

function parseTaskType(itemName: string): TaskType | null {
  return TASK_TYPE_PREFIXES.find((prefix) => itemName.startsWith(prefix)) ?? null;
}

/**
 * פריט בלוח "משימות לומדות" הוא תמיד אחד מ-5 סוגי המשימה הקבועים
 * (ראו FIXED_TASK_TEMPLATE), בפורמט "<סוג משימה> - <לקוח> - <סוג לומדה>".
 * פריט שלא תואם לאף prefix מדולג (למשל "יצירת אוטומציה לסטטוס" - פריט
 * תחזוקה פנימי בלוח, לא משימת פתיחה).
 */
export function transformLomdaTask(
  item: MondayItem
): (Omit<LomdaTask, "id" | "lomdaId"> & { mondayLomdaIds: string[] }) | null {
  const type = parseTaskType(item.name);
  if (!type) return null;
  const now = Timestamp.now();
  const rawStatus = colText(item, LOMDA_TASK_COLUMNS.status) ?? "בעבודה/דורש התייחסות";

  return {
    type,
    status: rawStatus as TaskStatus,
    createdAt: toTimestamp(colText(item, LOMDA_TASK_COLUMNS.createdDate)) ?? now,
    updatedAt: now,
    mondayItemId: item.id,
    mondayLomdaIds: colLinkedItemIds(item, LOMDA_TASK_COLUMNS.lomdaRelation),
  };
}
