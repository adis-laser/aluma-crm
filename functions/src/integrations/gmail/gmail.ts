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
const SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";
export const GMAIL_SCOPE = `https://www.googleapis.com/auth/gmail.readonly ${SEND_SCOPE}`;

const ADDRESS_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const INITIAL_WINDOW_DAYS = 30;
const QUERY_CHUNK = 25;
const MAX_PAGES = 5;
// תקציב זמן לריצה אחת (השרת נסגר ב-540 שניות); מה שנשאר ייעשה בריצה הבאה.
const SYNC_BUDGET_MS = 420_000;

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
  scope?: string;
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
export async function exchangeCode(
  code: string
): Promise<{ accessToken: string; refreshToken: string | null; scope: string }> {
  const { id, secret } = clientCredentials();
  const json = await postToken({
    code,
    client_id: id,
    client_secret: secret,
    redirect_uri: redirectUri(),
    grant_type: "authorization_code",
  });
  return {
    accessToken: json.access_token as string,
    refreshToken: json.refresh_token ?? null,
    scope: json.scope ?? "",
  };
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
  clientIndex: Map<string, string[]>;
  names: Map<string, string>;
  tags: Map<string, string>;
}> {
  const db = admin.firestore();
  const snap = await db.collection("leads").get();
  const index = new Map<string, string[]>();
  // כתובת איש הקשר של לקוח -> מזהי הלקוחות (מייל שנשלח/הגיע לכתובת הזו משויך ללקוח)
  const clientIndex = new Map<string, string[]>();
  const names = new Map<string, string>();
  // תג מייל -> נתיב היעד (leads/..., clients/..., lomdas/...). הכתובת "חשבון+תג@domain" משייכת מייל ליעד הזה.
  const tags = new Map<string, string>();
  for (const collection of ["clients", "lomdas"]) {
    const other = await db.collection(collection).get();
    for (const doc of other.docs) {
      const tag = doc.data().emailTag;
      if (typeof tag === "string" && tag) tags.set(tag, `${collection}/${doc.id}`);
      if (collection === "clients") {
        for (const address of addressesIn(String(doc.data().contactEmail ?? ""))) {
          const list = clientIndex.get(address) ?? [];
          if (!list.includes(doc.id)) list.push(doc.id);
          clientIndex.set(address, list);
        }
      }
    }
  }
  for (const doc of snap.docs) {
    names.set(doc.id, String(doc.data().companyName ?? ""));
    const tag = doc.data().emailTag;
    if (typeof tag === "string" && tag) tags.set(tag, `leads/${doc.id}`);
    const raw = String(doc.data().email ?? "");
    for (const address of addressesIn(raw)) {
      const list = index.get(address) ?? [];
      if (!list.includes(doc.id)) list.push(doc.id);
      index.set(address, list);
    }
  }
  return { index, clientIndex, names, tags };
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
  for (const h of ["From", "To", "Cc", "Bcc", "Subject", "Date", "Message-ID"]) params.append("metadataHeaders", h);
  return gmailGet<MessageMeta>(accessToken, `/messages/${id}?${params.toString()}`);
}

export interface SyncResult {
  scanned: number;
  saved: number;
}

/** מסנכרן את חשבון Gmail של משתמש אחד. שומר רק מיילים שמשויכים לכתובת של ליד. */
export async function syncAccount(uid: string, budgetMs = SYNC_BUDGET_MS): Promise<SyncResult> {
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

  const { index, clientIndex, names, tags } = await leadEmailIndex();
  // כתובת החשבון עצמו (למשל adis@...) לא משמשת לשיוך: היא מופיעה בכל מייל שהחשבון שולח או מקבל,
  // ואם רשומת ליד נשמרה איתה, כל מייל כזה היה נכנס לליד הזה ומייצר התראה.
  index.delete(accountEmail);
  clientIndex.delete(accountEmail);
  const [localPart, domainPart] = accountEmail.split("@");
  const tagAddress = (tag: string) => `${localPart}+${tag}@${domainPart}`;
  const addresses = [...index.keys(), ...clientIndex.keys(), ...[...tags.keys()].map(tagAddress)];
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
  // הסנכרון עובד בתקציב זמן: מה שנמצא נשמר מיד, ומיילים שכבר נבדקו (gmailSeen) לא נבדקים שוב.
  // אם התקציב נגמר, הריצה הבאה ממשיכה מאותה נקודה ו-lastSyncAt לא מתקדם עד שהסנכרון מסתיים.
  const startedAt = Date.now();
  let complete = true;
  for (const id of ids) {
    if (Date.now() - startedAt > budgetMs) {
      complete = false;
      break;
    }
    const seenRef = db.collection("gmailSeen").doc(`${uid}_${id}`);
    if ((await seenRef.get()).exists) continue;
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
    // יעדים: "leads/ID", "clients/ID" או "lomdas/ID"
    const targets = new Set<string>();
    for (const a of participants) {
      for (const leadId of index.get(a) ?? []) targets.add(`leads/${leadId}`);
      for (const clientId of clientIndex.get(a) ?? []) targets.add(`clients/${clientId}`);
      // כתובת תג של החשבון הזה: "חשבון+תג@domain"
      const plus = a.indexOf("+");
      if (plus > 0) {
        const tag = a.slice(plus + 1, a.indexOf("@"));
        const path = tags.get(tag);
        if (path && a === tagAddress(tag)) targets.add(path);
      }
    }
    if (targets.size === 0) {
      await seenRef.set({ at: admin.firestore.Timestamp.now() });
      continue;
    }

    // מייל שנשלח מהכינוי service@ נחשב יוצא גם הוא
    const fromAddresses = addressesIn(from);
    const direction = fromAddresses.includes(accountEmail) || fromAddresses.includes(SERVICE_SENDER) ? "sent" : "received";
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
      messageId: headerValue(meta, "Message-ID") || null,
      direction,
      accountEmail,
      createdAt: admin.firestore.Timestamp.now(),
    };
    for (const path of targets) {
      const emailRef = db.doc(`${path}/emails/${meta.id}`);
      const existed = (await emailRef.get()).exists;
      await emailRef.set(data);
      // התראה רק על מייל נכנס חדש שלא היה שמור קודם, וליד בלבד.
      if (notify && !existed && direction === "received" && path.startsWith("leads/")) {
        const leadId = path.slice("leads/".length);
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
    await seenRef.set({ at: admin.firestore.Timestamp.now() });
    saved++;
  }

  if (complete) {
    await accountRef.update({
      lastSyncAt: admin.firestore.Timestamp.now(),
      lastError: null,
    });
  } else {
    await accountRef.update({ lastError: null });
  }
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

/** האם חשבון מחובר עם הרשאת שליחה (חיבורים ישנים שאושרו לפני השינוי לא יכולים לשלוח). */
export function canSendFromScope(scope: string | undefined): boolean {
  return String(scope ?? "").includes(SEND_SCOPE);
}

function encodeHeaderValue(value: string): string {
  return `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`;
}

/** כתובת השולח של תשובות מהמערכת (כינוי ב-Gmail של החשבון). */
const SERVICE_SENDER = "service@hadrachot.co.il";
const SERVICE_SENDER_NAME = "אלומה בטיחות ופיתוח הדרכות";
/** לוגו החתימה (PNG שקוף), מאורח באתר. */
const SIGNATURE_IMAGE_URL = "https://aluma-crm.web.app/email/aluma-logo.png";
const SIGNATURE_TEXT = "בברכה,\nצוות אלומה\nadis@hadrachot.co.il\nwww.hadrachot.co.il";

function base64Wrapped(text: string): string {
  return Buffer.from(text, "utf8").toString("base64").replace(/.{1,76}/g, "$&\r\n");
}

/** גוף מייל בשתי גרסאות (טקסט ו-HTML) עם חתימה. */
function replyMime(body: string): { contentType: string; payload: string } {
  const boundary = `aluma-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
  const escaped = body
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\n/g, "<br>");
  const html =
    `<div dir="rtl" style="font-family:Arial,sans-serif;font-size:14px">${escaped}<br><br>` +
    `בברכה,<br><b>צוות אלומה</b><br>` +
    `<a href="mailto:adis@hadrachot.co.il">adis@hadrachot.co.il</a><br>` +
    `<a href="https://www.hadrachot.co.il">www.hadrachot.co.il</a><br><br>` +
    `<img src="${SIGNATURE_IMAGE_URL}" alt="אלומה בטיחות ופיתוח הדרכות" width="180"></div>`;
  const text = `${body}\n\n${SIGNATURE_TEXT}`;
  const payload = [
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    base64Wrapped(text),
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    base64Wrapped(html),
    `--${boundary}--`,
    "",
  ].join("\r\n");
  return { contentType: `multipart/alternative; boundary="${boundary}"`, payload };
}

/**
 * שולח תשובה למייל של ליד מתוך חשבון המשתמש המחובר, בתוך אותו שרשור.
 * התשובה נשמרת בליד כמייל יוצא.
 */
export async function sendReply(
  uid: string,
  parent: { collection: "leads" | "clients"; id: string },
  emailId: string,
  body: string
): Promise<{ id: string }> {
  const db = admin.firestore();
  const accountSnap = await db.collection("gmailAccounts").doc(uid).get();
  if (!accountSnap.exists) throw new ApiError(400, "חשבון Gmail לא מחובר.");
  const account = accountSnap.data() as { email: string; refreshToken: string; scope?: string };
  if (!canSendFromScope(account.scope)) {
    throw new ApiError(400, "צריך לחבר מחדש את חשבון Gmail כדי לאפשר שליחה.");
  }
  const accountEmail = account.email.toLowerCase();

  const emailSnap = await db.collection(parent.collection).doc(parent.id).collection("emails").doc(emailId).get();
  if (!emailSnap.exists) throw new ApiError(404, "המייל לא נמצא.");
  const original = emailSnap.data() as {
    subject: string;
    from: string;
    to: string;
    direction: "sent" | "received";
    threadId: string | null;
    gmailId: string | null;
    messageId?: string | null;
    accountEmail: string | null;
  };

  const recipient = addressesIn(original.direction === "sent" ? original.to : original.from)[0];
  if (!recipient) throw new ApiError(400, "לא נמצאה כתובת נמען למייל.");

  const accessToken = await accessTokenFor(account.refreshToken);
  let messageId = original.messageId ?? null;
  if (!messageId && original.gmailId) {
    messageId = headerValue(await messageMeta(accessToken, original.gmailId), "Message-ID") || null;
  }

  const cleanSubject = (original.subject ?? "").trim();
  const subject = /^re:/i.test(cleanSubject) ? cleanSubject : `Re: ${cleanSubject}`;
  const mime = replyMime(body);
  const headers = [
    `From: ${encodeHeaderValue(SERVICE_SENDER_NAME)} <${SERVICE_SENDER}>`,
    `To: ${recipient}`,
    `Subject: ${encodeHeaderValue(subject)}`,
    "MIME-Version: 1.0",
    `Content-Type: ${mime.contentType}`,
  ];
  if (messageId) headers.push(`In-Reply-To: ${messageId}`, `References: ${messageId}`);
  const raw = Buffer.from(`${headers.join("\r\n")}\r\n\r\n${mime.payload}`, "utf8").toString("base64url");

  // שרשור Gmail תקף רק בחשבון שבו המייל נמצא.
  const threadId = original.accountEmail === accountEmail ? original.threadId ?? undefined : undefined;
  const res = await fetch(`${GMAIL_API}/messages/send`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ raw, threadId }),
  });
  const json = (await res.json().catch(() => null)) as { id?: string; threadId?: string } | null;
  if (!res.ok || !json?.id) {
    throw new ApiError(
      res.status === 403 ? 400 : 502,
      res.status === 403 ? "צריך לחבר מחדש את חשבון Gmail כדי לאפשר שליחה." : "שליחת המייל נכשלה."
    );
  }

  await db.collection(parent.collection).doc(parent.id).collection("emails").doc(json.id).set({
    id: json.id,
    gmailId: json.id,
    threadId: json.threadId ?? null,
    messageId: null,
    subject,
    from: SERVICE_SENDER,
    to: recipient,
    cc: "",
    date: new Date().toISOString(),
    snippet: body.slice(0, 200),
    body,
    direction: "sent",
    accountEmail,
    source: "gmail",
    createdAt: admin.firestore.Timestamp.now(),
  });
  return { id: json.id };
}

/**
 * שולח מייל חדש (לא תשובה) מחשבון המשתמש המחובר ל-Gmail, ומחזיר את פרטי ההודעה שנשלחה.
 * המייל נשלח בשם החשבון המחובר, ולכן הסנכרון ישייך אותו ללקוח גם בלי שמירה נוספת.
 */
export async function sendNewMail(
  uid: string,
  to: string,
  subject: string,
  body: string
): Promise<{ id: string; threadId: string | null; accountEmail: string }> {
  const accountSnap = await admin.firestore().collection("gmailAccounts").doc(uid).get();
  if (!accountSnap.exists) throw new ApiError(400, "חשבון Gmail לא מחובר.");
  const account = accountSnap.data() as { email: string; refreshToken: string; scope?: string };
  if (!canSendFromScope(account.scope)) {
    throw new ApiError(400, "צריך לחבר מחדש את חשבון Gmail כדי לאפשר שליחה.");
  }
  const accountEmail = account.email.toLowerCase();
  const accessToken = await accessTokenFor(account.refreshToken);

  const headers = [
    `To: ${to}`,
    `Subject: ${encodeHeaderValue(subject)}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
  ];
  const encodedBody = Buffer.from(body, "utf8").toString("base64").replace(/.{1,76}/g, "$&\r\n");
  const raw = Buffer.from(`${headers.join("\r\n")}\r\n\r\n${encodedBody}`, "utf8").toString("base64url");

  const res = await fetch(`${GMAIL_API}/messages/send`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ raw }),
  });
  const json = (await res.json().catch(() => null)) as { id?: string; threadId?: string } | null;
  if (!res.ok || !json?.id) {
    throw new ApiError(
      res.status === 403 ? 400 : 502,
      res.status === 403 ? "צריך לחבר מחדש את חשבון Gmail כדי לאפשר שליחה." : "שליחת המייל נכשלה."
    );
  }
  return { id: json.id, threadId: json.threadId ?? null, accountEmail };
}

/** גוף מייל HTML מוכן מראש (לא escape) + גרסת טקסט חלופית, לשימוש כש-HTML כבר בנוי מראש (למשל כפתור מעוצב). */
function htmlMime(html: string, textFallback: string): { contentType: string; payload: string } {
  const boundary = `aluma-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
  const payload = [
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    base64Wrapped(textFallback),
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    base64Wrapped(html),
    `--${boundary}--`,
    "",
  ].join("\r\n");
  return { contentType: `multipart/alternative; boundary="${boundary}"`, payload };
}

/**
 * שולח מייל HTML חדש (למשל תזכורת חידוש עם כפתור מעוצב) מחשבון המשתמש המחובר
 * ל-Gmail, אבל בשם כתובת המערכת (כמו sendReply) - לא מכתובת המשתמש האישית.
 */
export async function sendNewHtmlMail(
  uid: string,
  to: string,
  subject: string,
  html: string,
  textFallback: string
): Promise<{ id: string }> {
  const accountSnap = await admin.firestore().collection("gmailAccounts").doc(uid).get();
  if (!accountSnap.exists) throw new ApiError(400, "חשבון Gmail לא מחובר.");
  const account = accountSnap.data() as { refreshToken: string; scope?: string };
  if (!canSendFromScope(account.scope)) {
    throw new ApiError(400, "צריך לחבר מחדש את חשבון Gmail כדי לאפשר שליחה.");
  }
  const accessToken = await accessTokenFor(account.refreshToken);

  const mime = htmlMime(html, textFallback);
  const headers = [
    `From: ${encodeHeaderValue(SERVICE_SENDER_NAME)} <${SERVICE_SENDER}>`,
    `To: ${to}`,
    `Subject: ${encodeHeaderValue(subject)}`,
    "MIME-Version: 1.0",
    `Content-Type: ${mime.contentType}`,
  ];
  const raw = Buffer.from(`${headers.join("\r\n")}\r\n\r\n${mime.payload}`, "utf8").toString("base64url");

  const res = await fetch(`${GMAIL_API}/messages/send`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ raw }),
  });
  const json = (await res.json().catch(() => null)) as { id?: string } | null;
  if (!res.ok || !json?.id) {
    throw new ApiError(
      res.status === 403 ? 400 : 502,
      res.status === 403 ? "צריך לחבר מחדש את חשבון Gmail כדי לאפשר שליחה." : "שליחת המייל נכשלה."
    );
  }
  return { id: json.id };
}
