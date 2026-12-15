import * as admin from "firebase-admin";
import { Timestamp } from "firebase-admin/firestore";

/** שגיאת API עם סטטוס HTTP (400/404 וכד'), מטופלת ב-error handler של ה-app. */
export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export type Body = Record<string, unknown>;

/** מוודא ששדות החובה קיימים בבקשה. */
export function requireFields(body: Body, fields: string[]): void {
  const missing = fields.filter((f) => body[f] === undefined || body[f] === "");
  if (missing.length) throw new ApiError(400, `שדות חובה חסרים: ${missing.join(", ")}`);
}

/** ממיר שדות תאריך (ISO string) ל-Timestamp של Firestore. null מותר (ניקוי שדה). */
export function parseDates(body: Body, fields: string[]): Body {
  const out: Body = {};
  for (const f of fields) {
    if (!(f in body)) continue;
    const v = body[f];
    if (v === null) {
      out[f] = null;
      continue;
    }
    const d = typeof v === "string" ? new Date(v) : null;
    if (!d || isNaN(d.getTime())) throw new ApiError(400, `תאריך לא תקין: ${f}`);
    out[f] = Timestamp.fromDate(d);
  }
  return out;
}

export type RenewMode = "year" | "calendarYear";

/**
 * מחשב תאריכי רישיון חדשים לחידוש לומדה: ההתחלה היא תמיד תאריך הסיום הנוכחי,
 * והסיום הוא שנה קדימה מאותו תאריך ("year") או עד סוף השנה הקלנדרית ("calendarYear") -
 * ואם הסיום הנוכחי כבר ב-31.12, מוארך עד סוף השנה שאחריה כדי שהחידוש לא יהיה באורך אפס.
 */
export function computeRenewedDates(currentEnd: Date, mode: RenewMode): { start: Date; end: Date } {
  const start = currentEnd;
  if (mode === "year") {
    const end = new Date(start);
    end.setFullYear(end.getFullYear() + 1);
    return { start, end };
  }
  let end = new Date(start.getFullYear(), 11, 31, 23, 59, 59, 999);
  if (end <= start) end = new Date(start.getFullYear() + 1, 11, 31, 23, 59, 59, 999);
  return { start, end };
}

/** מסיר שדות שאסור לקלינט לכתוב ידנית (מזהה וחותמות זמן מנוהלים בשרת). */
export function writableFields(body: Body): Body {
  const { id, createdAt, updatedAt, ...rest } = body;
  return rest;
}

/** payload ליצירת מסמך: שדות מהבקשה + תאריכים ממוירים + חותמות זמן. */
export function buildNew(body: Body, dateFields: string[]): Body {
  const now = Timestamp.now();
  return { ...writableFields(body), ...parseDates(body, dateFields), createdAt: now, updatedAt: now };
}

/** payload לעדכון חלקי (PATCH): רק שדות שנשלחו + updatedAt. */
export function buildUpdate(body: Body, dateFields: string[]): Body {
  return { ...writableFields(body), ...parseDates(body, dateFields), updatedAt: Timestamp.now() };
}

/** קורא מסמך לפי מזהה, או זורק 404. */
export async function findOr404(
  collection: string,
  id: string
): Promise<admin.firestore.DocumentSnapshot> {
  const snap = await admin.firestore().collection(collection).doc(id).get();
  if (!snap.exists) throw new ApiError(404, "לא נמצא");
  return snap;
}

/** ממיר Timestamp לתאריך ISO לפני שליחה ב-JSON (recursive). */
export function serialize(value: unknown): unknown {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (Array.isArray(value)) return value.map(serialize);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, serialize(v)])
    );
  }
  return value;
}

export function serializeDocs(snaps: admin.firestore.QueryDocumentSnapshot[]): unknown[] {
  return snaps.map((s) => serialize({ id: s.id, ...s.data() }));
}

/**
 * כמו serializeDocs, אבל עבור collectionGroup("tasks") על lomdas/{lomdaId}/tasks/{taskId}:
 * תמיד מחזיר lomdaId מתוך נתיב המסמך בפיירסטור (מקור האמת), ולא מתוך שדה lomdaId
 * שאולי חסר במסמך עצמו - משימות שהגיעו מהמיגרציה המקורית ממונדיי נכתבו בלי השדה הזה.
 */
export function serializeTaskDocs(snaps: admin.firestore.QueryDocumentSnapshot[]): unknown[] {
  return snaps.map((s) =>
    serialize({ id: s.id, ...s.data(), lomdaId: s.ref.parent.parent!.id })
  );
}
