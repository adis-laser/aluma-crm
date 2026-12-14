/**
 * מזהי הלוחות והעמודות הרלוונטיים במונדיי הקיים, כפי שאומתו ב-2026-12-12
 * מול לוח העבודה בפועל (workspace "אלומה הדרכות ראשי", id 5257739).
 * המיגרציה היא חד-פעמית: מריצים אותה פעם אחת כדי ליישב את הנתונים
 * למערכת החדשה, ואז מונדיי יוצא מהשימוש.
 */
export const MONDAY_BOARD_IDS = {
  leads: 5088148876, // "לידים" - 237 פריטים
  clients: 5088149132, // "לקוחות" - 79 פריטים
  contacts: 5088150666, // "אנשי קשר" - 71 פריטים
  lomdas: 5088150277, // "ניהול לומדות" - 132 פריטים
  lomdaTasks: 5102925554, // "משימות לומדות" - 185 פריטים
} as const;

/** עמודות לוח "לידים". */
export const LEAD_COLUMNS = {
  status: "status",
  interest: "dropdown_mky7kygf",
  price: "numeric_mkz49rg1",
  entryDate: "date4",
  phone: "phone_mky14f1j",
  email: "email_mky1majz",
  source: "color_mky16d8p",
  contactName: "text_mky7977t",
  notes: "long_text_mky7svh6",
  meetingDate: "date_mky1q67g",
  role: "text_mky7n0qy",
  clientRelation: "board_relation_mky9pf1z",
  followUpStatus: "color_mkz33p9h",
  followUpTransitionDate: "date_mkz3n2v5",
  trackFlag: "boolean_mm52ced4",
  claudeConversationLink: "link_mm9re3q9",
} as const;

/** עמודות לוח "לקוחות". שימו לב: אין עמודת ח.פ/עוסק קיימת - חייבים להוסיף ולהשלים. */
export const CLIENT_COLUMNS = {
  status: "status",
  mainPhone: "phone_mky14f1j",
  lomdasOpened: "color_mky79wg5",
  workStartDate: "date4",
  contactEmail: "email_mky1majz",
  reminderEmail2: "email_mkya6by4",
  contactsRelation: "board_relation_mky1cs2f",
  lomdasRelation: "board_relation_mky1nvzs",
  leadsRelation: "board_relation_mky96qcp",
  subscriptionStatus: "color_mkygsp8a",
} as const;

/** עמודות לוח "אנשי קשר". */
export const CONTACT_COLUMNS = {
  phone: "phone_mky1y955",
  email: "email_mky159cj",
  notes: "text_mky1exk7",
  clientRelation: "board_relation_mky1wctf",
} as const;

/** עמודות לוח "ניהול לומדות" (לומדה + רישיון - ישות אחת). */
export const LOMDA_COLUMNS = {
  owner: "person",
  clientRelation: "board_relation_mky16b94",
  status: "status",
  type: "color_mky75qg8",
  userCount: "numeric_mm7nvjrs",
  annualPriceExclVat: "numeric_mky18w23",
  paymentFrequency: "color_mky7c3br",
  startDate: "date4",
  endDate: "date_mky1v0xp",
  system: "color_mm9jybxj", // ats | three | scorm
  storageLink: "link_mky73daf",
  signatureFormLink: "link_mky1pfz0",
  reportFrequency: "color_mky1fkw7",
  approvalEmail: "email_mky1gexp",
  reportEmail: "email_mky1j3se",
  invoiceStatus: "color_mky19e41",
  paymentRequired: "color_mky7hp1p",
  remindersDisabled: "color_mky9mptq",
  notes: "text_mky77hay",
  renewalMessageStatus: "color_mky8pb0n",
  storageEnglish: "text_mkzxcn5m",
  storageRussian: "text_mkzxg",
  tasksRelation: "board_relation_mm6keejz",
  landingPageLink: "link_mky1826x",
  googleSheetsLink: "link_mky12xa",
  formFieldsList: "long_text_mkyv2sw1",
  letterText: "long_text_mkyvsq1c",
} as const;

/** עמודות לוח "משימות לומדות" (התבנית הקבועה: 5 שלבים לכל פתיחת לומדה). */
export const LOMDA_TASK_COLUMNS = {
  owner: "person",
  status: "status",
  createdDate: "date4",
  lomdaRelation: "board_relation_mm6kjmzd",
} as const;
