import * as admin from "firebase-admin";
import { ApiError } from "../../api/utils";

/**
 * חיבור Gmail לכל איש צוות (OAuth 2.0, הרשאה לקריאה בלבד).
 * מאחסנים refresh token לכל משתמש ב-gmailAccounts/{uid} - רק השרת קורא אותו (Admin SDK).
 * הסנכרון שולף מיילים שמזכירים כתובת של ליד, ושומר אותם תחת leads/{leadId}/emails.
 */

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const GMAIL_API = "https://gmail.googleapis.com/gmail/v1/users/me";
export const GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";

const ADDRESS_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const INITIAL_WINDOW_DAYS = 30;
const QUERY_CHUNK = 25;
const MAX_PAGES = 5;

function clientCredentials(): { id: string; secret: string } {
  const id = process.env.GOOGLE_OAUTH_CLIENT_ID;
  const secret = process.env.GOOGLE_OAUTH_CLIENT_SECRET;
  if (!id || !secret) {
    throw new ApiError(500, "חסרים GOOGLE_OAUTH_CLIENT_ID / GOOGLE_OAUTH_CLIENT_SECRET בהגדרות השרת.");
  }
  return { id, secret };
}

export function redirectUri(): string {
  return process.env.GMAIL_REDIRECT_URI || "https://aluma-crm.web.app/api/gmail/callback";
}

export function appUrl(): string {
  return process.env.APP_URL || "https://aluma-crm.web.app/";
}

export function buildAuthUrl(state: string): string {
  const { id } = clientCredentials();
  const params = new URLSearchParams({
    client_id: id,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: GMAIL_SCOPE,
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return `${AUTH_URL}?${params.toString()}`;
}

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  error?: string;
  error_description?: string;
}

async function postToken(body: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
  });
  const json = (await res.json().catch(() => null)) as TokenResponse | null;
  if (!res.ok || !json?.access_token) {
    throw new ApiError(
      res.status === 400 || res.status === 401 ? 400 : 502,
      `Google token error: ${json?.error ?? res.status} ${json?.error_description ?? ""}`.trim()
    );
  }
  return json;
}

/** מחליף קוד הרשאה ב-tokens. מחזיר refresh_token רק כשהמשתמש אישר לראשונה (prompt=consent מבטיח את זה). */
export async function exchangeCode(code: string): Promise<{ accessToken: string; refreshToken: string | null }> {
  const { id, secret } = clientCredentials();
  const json = await postToken({
    code,
    client_id: id,
    client_secret: secret,
    redirect_uri: redirectUri(),
    grant_type: "authorization_code",
  });
  return { accessToken: json.access_token as string, refreshToken: json.refresh_token ?? null };
}

async function accessTokenFor(refreshToken: string): Promise<string> {
  const { id, secret } = clientCredentials();
  const json = await postToken({
    refresh_token: refreshToken,
    client_id: id,
    client_secret: secret,
    grant_type: "refresh_token",
  });
  return json.access_token as string;
}

async function gmailGet<T>(accessToken: string, path: string): Promise<T> {
  const res = await fetch(`${GMAIL_API}${path}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(502, `Gmail API error: ${res.status} ${JSON.stringify(json)}`);
  }
  return json as T;
}

export async function profileEmail(accessToken: string): Promise<string> {
  const profile = await gmailGet<{ emailAddress: string }>(accessToken, "/profile");
  return profile.emailAddress.toLowerCase();
}

interface GmailHeader {
  name: string;
  value: string;
}

interface MessageMeta {
  id: string;
  threadId: string;
  snippet?: string;
  internalDate?: string;
  payload?: { headers?: GmailHeader[] };
}

function headerValue(meta: MessageMeta, name: string): string {
  const h = meta.payload?.headers?.find((x) => x.name.toLowerCase() === name.toLowerCase());
  return h?.value ?? "";
}

function addressesIn(text: string): string[] {
  return (text.match(ADDRESS_RE) ?? []).map((a) => a.toLowerCase());
}

/** מפה: כתובת מייל של ליד -> מזהי הלידים שמשויכים אליה, ומפה של מזהה ליד -> שם החברה. */
async function leadEmailIndex(): Promise<{
  index: Map<string, string[]>;
  names: Map<string, string>;
  tags: Map<string, string>;
}> {
  const snap = await admin.firestore().collection("leads").get();
  const index = new Map<string, string[]>();
  const names = new Map<string, string>();
  // תג מייל של ליד -> מזהה הליד. הכתובת "חשבון+תג@domain" משייכת מייל לליד הזה.
  const tags = new Map<string, string>();
  for (const doc of snap.docs) {
    names.set(doc.id, String(doc.data().companyName ?? ""));
    const tag = doc.data().emailTag;
    if (typeof tag === "string" && tag) tags.set(tag, doc.id);
    const raw = String(doc.data().email ?? "");
    for (const address of addressesIn(raw)) {
      const list = index.get(address) ?? [];
      if (!list.includes(doc.id)) list.push(doc.id);
      index.set(address, list);
    }
  }
  return { index, names, tags };
}

/** שאילתת Gmail שמביאה מיילים שבהם מופיעה אחת מהכתובות (מ/אל/עותק/מוסתר). */
function buildQuery(addresses: string[], afterEpochSeconds: number): string {
  const clause = addresses.map((a) => `from:${a} OR to:${a} OR cc:${a} OR bcc:${a}`).join(" OR ");
  return `(${clause}) after:${afterEpochSeconds}`;
}

async function listMessageIds(accessToken: string, query: string): Promise<string[]> {
  const ids: string[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const params = new URLSearchParams({ q: query, maxResults: "100" });
    if (pageToken) params.set("pageToken", pageToken);
    const json = await gmailGet<{ messages?: { id: string }[]; nextPageToken?: string }>(
      accessToken,
      `/messages?${params.toString()}`
    );
    for (const m of json.messages ?? []) ids.push(m.id);
    pageToken = json.nextPageToken;
    if (!pageToken) break;
  }
  return ids;
}

async function messageMeta(accessToken: string, id: string): Promise<MessageMeta> {
  const params = new URLSearchParams({ format: "metadata" });
  for (const h of ["From", "To", "Cc", "Bcc", "Subject", "Date"]) params.append("metadataHeaders", h);
  return gmailGet<MessageMeta>(accessToken, `/messages/${id}?${params.toString()}`);
}

export interface SyncResult {
  scanned: number;
  saved: number;
}

/** מסנכרן את חשבון Gmail של משתמש אחד. שומר רק מיילים שמשויכים לכתובת של ליד. */
export async function syncAccount(uid: string): Promise<SyncResult> {
  const accountRef = admin.firestore().collection("gmailAccounts").doc(uid);
  const accountSnap = await accountRef.get();
  if (!accountSnap.exists) throw new ApiError(404, "חשבון Gmail לא מחובר.");
  const account = accountSnap.data() as {
    email: string;
    refreshToken: string;
    lastSyncAt?: admin.firestore.Timestamp;
  };
  const accountEmail = account.email.toLowerCase();

  let accessToken: string;
  try {
    accessToken = await accessTokenFor(account.refreshToken);
  } catch (err) {
    await accountRef.update({ lastError: "צריך לחבר מחדש את חשבון ה-Gmail." });
    throw err;
  }

  const { index, names, tags } = await leadEmailIndex();
  const [localPart, domainPart] = accountEmail.split("@");
  const tagAddress = (tag: string) => `${localPart}+${tag}@${domainPart}`;
  const addresses = [...index.keys(), ...[...tags.keys()].map(tagAddress)];
  // סנכרון ראשון (בלי lastSyncAt) שולף היסטוריה - לא שולחים עליה התראות, רק מסנכרון שוטף.
  const notify = Boolean(account.lastSyncAt);
  const afterSeconds = account.lastSyncAt
    ? Math.floor(account.lastSyncAt.toMillis() / 1000) - 86400
    : Math.floor(Date.now() / 1000) - INITIAL_WINDOW_DAYS * 86400;

  const ids = new Set<string>();
  for (let i = 0; i < addresses.length; i += QUERY_CHUNK) {
    const chunk = addresses.slice(i, i + QUERY_CHUNK);
    for (const id of await listMessageIds(accessToken, buildQuery(chunk, afterSeconds))) ids.add(id);
  }

  let saved = 0;
  const db = admin.firestore();
  for (const id of ids) {
    const meta = await messageMeta(accessToken, id);
    const from = headerValue(meta, "From");
    const to = headerValue(meta, "To");
    const cc = headerValue(meta, "Cc");
    const bcc = headerValue(meta, "Bcc");
    const participants = new Set([
      ...addressesIn(from),
      ...addressesIn(to),
      ...addressesIn(cc),
      ...addressesIn(bcc),
    ]);
    const leadIds = new Set<string>();
    for (const a of participants) {
      for (const leadId of index.get(a) ?? []) leadIds.add(leadId);
      // כתובת תג של החשבון הזה: "חשבון+תג@domain"
      const plus = a.indexOf("+");
      if (plus > 0) {
        const tag = a.slice(plus + 1, a.indexOf("@"));
        const leadId = tags.get(tag);
        if (leadId && a === tagAddress(tag)) leadIds.add(leadId);
      }
    }
    if (leadIds.size === 0) continue;

    const direction = addressesIn(from).includes(accountEmail) ? "sent" : "received";
    const data = {
      id: meta.id,
      gmailId: meta.id,
      threadId: meta.threadId,
      subject: headerValue(meta, "Subject"),
      from,
      to,
      cc,
      date: meta.internalDate ? new Date(Number(meta.internalDate)).toISOString() : null,
      snippet: meta.snippet ?? "",
      direction,
      accountEmail,
      createdAt: admin.firestore.Timestamp.now(),
    };
    for (const leadId of leadIds) {
      const emailRef = db.collection("leads").doc(leadId).collection("emails").doc(meta.id);
      const existed = (await emailRef.get()).exists;
      await emailRef.set(data);
      // התראה רק על מייל נכנס חדש שלא היה שמור קודם.
      if (notify && !existed && direction === "received") {
        await db.collection("notifications").add({
          kind: "email",
          leadId,
          leadName: names.get(leadId) ?? "",
          emailId: meta.id,
          subject: data.subject,
          from,
          date: data.date,
          createdAt: admin.firestore.Timestamp.now(),
        });
      }
    }
    saved++;
  }

  await accountRef.update({
    lastSyncAt: admin.firestore.Timestamp.now(),
    lastError: null,
  });
  return { scanned: ids.size, saved };
}

/** מסנכרן את כל החשבונות המחוברים. שגיאה בחשבון אחד לא עוצרת את האחרים. */
export async function syncAllAccounts(): Promise<void> {
  const snap = await admin.firestore().collection("gmailAccounts").get();
  for (const doc of snap.docs) {
    try {
      await syncAccount(doc.id);
    } catch (err) {
      console.error("סנכרון Gmail נכשל", doc.id, err);
      await doc.ref.update({ lastError: err instanceof Error ? err.message : String(err) }).catch(() => undefined);
    }
  }
}
