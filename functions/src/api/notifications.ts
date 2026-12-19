import { Router } from "express";
import * as admin from "firebase-admin";
import type { Request, Response } from "express";
import { requireRole } from "./auth";

/** התראות צוות: GET / (אחרונות + כמה לא נקראו), POST /read (סימון הכול כנקרא אצל המשתמש). */
export const notificationsRouter = Router();

notificationsRouter.use(requireRole(["admin", "sales"]));

const LIST_LIMIT = 30;

/** ids של התראות שהמשתמש כבר לחץ עליהן (מסמן כל התראה בנפרד). */
async function readIdsFor(uid: string): Promise<Set<string>> {
  const snap = await admin.firestore().collection("notificationReads").doc(uid).collection("items").get();
  return new Set(snap.docs.map((d) => d.id));
}

notificationsRouter.get("/", async (req, res) => {
  const uid = req.authedUser!.uid;
  const db = admin.firestore();
  const readSnap = await db.collection("notificationReads").doc(uid).get();
  const lastSeen = readSnap.data()?.lastSeenAt as admin.firestore.Timestamp | undefined;
  const readIds = await readIdsFor(uid);

  // רק התראות שעדיין לא נלחצו: כל התראה נסגרת לבד, בלחיצה עליה (POST /read/:id).
  const snap = await db.collection("notifications").orderBy("createdAt", "desc").limit(LIST_LIMIT).get();
  const items = snap.docs
    .map((d) => {
      const data = d.data();
      const createdAt = (data.createdAt as admin.firestore.Timestamp).toDate();
      return { ...data, id: d.id, createdAt: createdAt.toISOString() };
    })
    .filter((i) => (!lastSeen || new Date(i.createdAt).getTime() > lastSeen.toMillis()) && !readIds.has(i.id));
  res.json({ unread: items.length, items });
});

notificationsRouter.post("/read/:id", async (req, res) => {
  await admin
    .firestore()
    .collection("notificationReads")
    .doc(req.authedUser!.uid)
    .collection("items")
    .doc(req.params.id)
    .set({ readAt: admin.firestore.Timestamp.now() });
  res.json({ ok: true });
});

/* ---------- כתובת ציבורית לווידג'ט (ללא כניסה, קריאה בלבד) ---------- */

const OWNER_EMAIL = "adis@hadrachot.co.il";
let ownerUidPromise: Promise<string> | undefined;

/** ה-uid של הבעלים, נשלף פעם אחת מ-Firebase Auth לפי המייל (ומתאפס אם השליפה נכשלה). */
function ownerUid(): Promise<string> {
  if (!ownerUidPromise) {
    ownerUidPromise = admin
      .auth()
      .getUserByEmail(OWNER_EMAIL)
      .then((u) => u.uid)
      .catch((err) => {
        ownerUidPromise = undefined;
        throw err;
      });
  }
  return ownerUidPromise;
}

/**
 * GET /api/public/notification-count → {"count": N}
 * N = מספר ההתראות הפתוחות שמוצגות לבעלים במסך ההתראות (אותו חישוב כמו GET /).
 * לא מחזיר שום פרט נוסף: בלי שמות, בלי טקסט התראות ובלי מזהים.
 */
export async function publicNotificationCount(_req: Request, res: Response): Promise<void> {
  try {
    const uid = await ownerUid();
    const db = admin.firestore();
    const readSnap = await db.collection("notificationReads").doc(uid).get();
    const lastSeen = readSnap.data()?.lastSeenAt as admin.firestore.Timestamp | undefined;
    const readIds = await readIdsFor(uid);
    const snap = await db.collection("notifications").orderBy("createdAt", "desc").limit(LIST_LIMIT).get();
    const count = snap.docs.filter((d) => {
      const createdAt = (d.data().createdAt as admin.firestore.Timestamp).toDate();
      return (!lastSeen || createdAt.getTime() > lastSeen.toMillis()) && !readIds.has(d.id);
    }).length;
    res.set("Cache-Control", "no-store");
    res.status(200).json({ count });
  } catch (err) {
    console.error(err);
    res.set("Cache-Control", "no-store");
    res.status(500).json({ error: "שגיאת שרת" });
  }
}
