import { Router } from "express";
import * as admin from "firebase-admin";
import { requireRole } from "./auth";

/** התראות צוות: GET / (אחרונות + כמה לא נקראו), POST /read (סימון הכול כנקרא אצל המשתמש). */
export const notificationsRouter = Router();

notificationsRouter.use(requireRole(["admin", "sales"]));

const LIST_LIMIT = 30;

notificationsRouter.get("/", async (req, res) => {
  const uid = req.authedUser!.uid;
  const db = admin.firestore();
  const readSnap = await db.collection("notificationReads").doc(uid).get();
  const lastSeen = readSnap.data()?.lastSeenAt as admin.firestore.Timestamp | undefined;

  // רק התראות שלא נסגרו עדיין: אחרי שסוגרים את הרשימה הן נעלמות (POST /read).
  const snap = await db.collection("notifications").orderBy("createdAt", "desc").limit(LIST_LIMIT).get();
  const items = snap.docs
    .map((d) => {
      const data = d.data();
      const createdAt = (data.createdAt as admin.firestore.Timestamp).toDate();
      return { ...data, id: d.id, createdAt: createdAt.toISOString() };
    })
    .filter((i) => !lastSeen || new Date(i.createdAt).getTime() > lastSeen.toMillis());
  res.json({ unread: items.length, items });
});

notificationsRouter.post("/read", async (req, res) => {
  await admin
    .firestore()
    .collection("notificationReads")
    .doc(req.authedUser!.uid)
    .set({ lastSeenAt: admin.firestore.Timestamp.now() }, { merge: true });
  res.json({ ok: true });
});
