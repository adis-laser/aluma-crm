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

/** מחזיר bearer token ושומר אותו בזיכרון עד קרוב לתפוגה. (לאמת: שדה expires כ-epoch במילישניות.) */
async function getToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60000) {
    return cachedToken.token;
  }
  const { id, secret, baseUrl } = getConfig();
  const res = await fetch(`${baseUrl}/account/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, secret }),
  });
  const json = (await res.json().catch(() => null)) as
    | { token?: string; expires?: number }
    | null;
  if (!res.ok || !json?.token) {
    throw new Error(`Morning auth error: ${res.status} ${JSON.stringify(json)}`);
  }
  cachedToken = {
    token: json.token,
    expiresAt: json.expires ?? Date.now() + 3600000,
  };
  return json.token;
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

/** יוצר לקוח חדש במורנינג ומחזיר את מזהה הלקוח. (לאמת מול החשבון האמיתי.) */
export async function upsertClient(input: {
  name: string;
  taxId: string;
}): Promise<string> {
  const res = await request<{ id: string }>("/clients", "POST", {
    name: input.name,
    taxId: input.taxId,
  });
  return res.id;
}

export interface MorningIncomeLine {
  description: string;
  price: number;
}

export type MorningClient =
  | { id: string }
  | { name: string; emails?: string[]; phone?: string };

export interface MorningDocumentInput {
  type: number;
  client: MorningClient;
  income: MorningIncomeLine[];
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
  });
}
