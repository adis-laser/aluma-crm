/**
 * לקוח HTTP דק ל-API של Morning (המותג הקודם: חשבונית ירוקה / Green Invoice).
 * דורש משתנים: MORNING_API_KEY_ID, MORNING_API_KEY_SECRET (מפתח API מתוך חשבון Morning,
 * לא קיימים עדיין בסביבה הזו - יש להגדיר אותם לפני שהאינטגרציה תעבוד בפועל).
 * MORNING_API_BASE_URL אופציונלי. ברירת המחדל היא כתובת חשבונית ירוקה, כי
 * העסק עבר מיתוג ל-Morning. סוגי המסמך ומבנה שורת ה-income אומתו מול סכימת
 * ה-API האמיתית (מחבר ה-MCP של Morning); מבנה ה-auth (/account/token) טרם
 * נבדק בפועל מול חשבון אמיתי - יש לאמת לפני ייצור.
 */

const DEFAULT_BASE_URL = "https://api.greeninvoice.co.il/api/v1";

/** סוגי מסמך (קודים מאומתים מול סכימת ה-API של Morning). */
export const DOCUMENT_TYPE_QUOTE = 10;
export const DOCUMENT_TYPE_TAX_INVOICE = 305;

let cachedToken: { token: string; expiresAt: number } | null = null;

function getConfig(): { id: string; secret: string; baseUrl: string } {
  const id = process.env.MORNING_API_KEY_ID;
  const secret = process.env.MORNING_API_KEY_SECRET;
  if (!id || !secret) {
    throw new Error(
      "MORNING_API_KEY_ID / MORNING_API_KEY_SECRET חסרים. הגדירו אותם בסביבה לפני השימוש ב-Morning (מפתח API מתוך חשבון Morning)."
    );
  }
  return {
    id,
    secret,
    baseUrl: process.env.MORNING_API_BASE_URL || DEFAULT_BASE_URL,
  };
}

/** כתובת האימות של Morning (OAuth 2.0 client_credentials), נפרדת מכתובת ה-API. */
const AUTH_URL = "https://api.morning.co/idp/v1/oauth/token";

/** מחזיר access token ושומר אותו בזיכרון עד קרוב לתפוגה. expiresAt הוא Unix בשניות. */
async function getToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60000) {
    return cachedToken.token;
  }
  const { id, secret } = getConfig();
  const res = await fetch(AUTH_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      grant_type: "client_credentials",
      client_id: id,
      client_secret: secret,
    }),
  });
  const json = (await res.json().catch(() => null)) as
    | { accessToken?: string; expiresAt?: number }
    | null;
  if (!res.ok || !json?.accessToken) {
    throw new Error(`Morning auth error: ${res.status} ${JSON.stringify(json)}`);
  }
  cachedToken = {
    token: json.accessToken,
    expiresAt: (json.expiresAt ?? Math.floor(Date.now() / 1000) + 3600) * 1000,
  };
  return json.accessToken;
}

/** קריאה מאומתת ל-API של Morning. (לאמת נתיבים ושדות מול התיעוד.) */
export async function request<T>(
  path: string,
  method: "GET" | "POST" | "PUT",
  body?: unknown
): Promise<T> {
  const { baseUrl } = getConfig();
  const token = await getToken();
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(`Morning API error: ${res.status} ${JSON.stringify(json)}`);
  }
  return json as T;
}

/** מחפש לקוח במורנינג לפי ח.פ / מספר עוסק. מחזיר את מזהה הלקוח או null. (לאמת מול החשבון האמיתי.) */
export async function findClientByTaxId(taxId: string): Promise<string | null> {
  const res = await request<{ items: Array<{ id: string }> }>(
    "/clients/search",
    "POST",
    { taxId }
  );
  return res.items[0]?.id ?? null;
}

/** פרטי לקוח כפי שמורנינג מחזירה אותם (רק השדות שאנחנו משווים). */
export interface MorningClientInfo {
  id: string;
  name?: string;
  taxId?: string;
  emails?: string[];
  phone?: string;
  mobile?: string;
}

/** מחפש לקוח במורנינג לפי ח.פ בלבד (התאמה מדויקת), ומחזיר את פרטיו או null. */
export async function findMorningClientByTaxId(taxId: string): Promise<MorningClientInfo | null> {
  const res = await request<{ items: MorningClientInfo[] }>("/clients/search", "POST", { taxId });
  const items = res.items ?? [];
  // התאמה מדויקת לפי ח.פ. אם מורנינג לא החזירה ח.פ בתוצאה, מקבלים רק תוצאה יחידה.
  const exact = items.find((c) => (c.taxId ?? "").trim() === taxId.trim());
  if (exact) return exact;
  return items.length === 1 && !items[0].taxId ? items[0] : null;
}

/**
 * יוצר לקוח חדש במורנינג ומחזיר את מזהה הלקוח.
 * send=false: מורנינג לא שולחת מייל ללקוח כשמשייכים אליו מסמך (ברירת המחדל היא שליחה אם יש מייל).
 */
export async function upsertClient(input: {
  name: string;
  taxId: string;
  emails?: string[];
  phone?: string;
}): Promise<string> {
  const res = await request<{ id: string }>("/clients", "POST", {
    name: input.name,
    taxId: input.taxId,
    ...(input.emails?.length ? { emails: input.emails } : {}),
    ...(input.phone ? { phone: input.phone } : {}),
    send: false,
  });
  return res.id;
}

export interface MorningIncomeLine {
  description: string;
  price: number;
}

export type MorningClient =
  | { id: string }
  | { name: string; taxId: string; emails?: string[]; phone?: string };

export interface MorningDiscount {
  amount: number;
  type: "percentage" | "sum";
}

export interface MorningDocumentInput {
  type: number;
  client: MorningClient;
  income: MorningIncomeLine[];
  discount?: MorningDiscount;
  /** טקסט קטן בתחתית המסמך. */
  footer?: string;
}

export interface MorningDocument {
  id: string;
  number: number;
}

/** יוצר מסמך (הצעת מחיר / חשבונית מס) במורנינג. */
export async function createDocument(
  input: MorningDocumentInput
): Promise<MorningDocument> {
  return request<MorningDocument>("/documents", "POST", {
    type: input.type,
    lang: "he",
    currency: "ILS",
    vatType: 0,
    client: input.client,
    income: input.income.map((line) => ({
      description: line.description,
      quantity: 1,
      price: line.price,
      currency: "ILS",
      vatType: 0,
    })),
    ...(input.discount ? { discount: input.discount } : {}),
    ...(input.footer ? { footer: input.footer } : {}),
  });
}

export interface MorningDocumentSummary {
  id: string;
  number: number;
  documentDate?: string;
  amount?: number;
  amountExcludeVat?: number;
  url?: { he?: string };
  client?: { name?: string; taxId?: string };
}

/** מחפש במורנינג מסמכי הצעת מחיר (סוג 10) לפי שם לקוח. מסננים את התוצאה בצד השרת. */
export async function searchQuoteDocuments(clientName: string): Promise<MorningDocumentSummary[]> {
  const res = await request<{ items: MorningDocumentSummary[] }>("/documents/search", "POST", {
    type: [DOCUMENT_TYPE_QUOTE],
    clientName,
    pageSize: 100,
  });
  return res.items ?? [];
}
