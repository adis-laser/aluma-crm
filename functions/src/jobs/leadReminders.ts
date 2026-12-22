import * as admin from "firebase-admin";
import { Timestamp } from "firebase-admin/firestore";

const ISRAEL_TZ = "Asia/Jerusalem";
/** לידים בסטטוס הזה כבר לא דורשים פולואפ. */
const SKIP_STATUSES = new Set(["הומר ללקוח קבוע", "קר / לא רלוונטי"]);

/** תאריך לוח-שנה מקומי בישראל (YYYY-MM-DD) של רגע נתון, ללא תלות ב-TZ של תהליך הפונקציה. */
function israelDateKey(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: ISRAEL_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/**
 * תזכורות פולואפ: רץ פעם ביום (ר' index.ts) ויוצר התראה לכל ליד שתאריך הפולואפ שלו הוא היום,
 * כדי שתופיע בפעמון ההתראות. מזהה התראה דטרמיניסטי (לפי ליד+יום) מונע כפילות אם הריצה חוזרת.
 */
export async function sendDueFollowUpReminders(): Promise<void> {
  const db = admin.firestore();
  const now = new Date();
  const todayKey = israelDateKey(now);
  // חלון רחב (ולא שאילתת שוויון) כי followUpDate נשמר כחצות מקומי של מי שבחר את התאריך בדפדפן,
  // לא בהכרח חצות ישראל - קל יותר לסנן התאמה מדויקת בזיכרון לפי israelDateKey.
  const windowStart = Timestamp.fromMillis(now.getTime() - 2 * 24 * 60 * 60 * 1000);
  const windowEnd = Timestamp.fromMillis(now.getTime() + 2 * 24 * 60 * 60 * 1000);

  const snap = await db
    .collection("leads")
    .where("followUpDate", ">=", windowStart)
    .where("followUpDate", "<=", windowEnd)
    .get();

  const due = snap.docs.filter((doc) => {
    const data = doc.data();
    if (SKIP_STATUSES.has(data.status)) return false;
    const followUpDate = data.followUpDate as Timestamp | undefined;
    return !!followUpDate && israelDateKey(followUpDate.toDate()) === todayKey;
  });

  for (const doc of due) {
    const data = doc.data();
    const notifRef = db.collection("notifications").doc(`followup_${doc.id}_${todayKey}`);
    try {
      await notifRef.create({
        kind: "followup",
        leadId: doc.id,
        leadName: data.companyName ?? "",
        subject: "תזכורת פולואפ: לחזור ללקוח",
        from: data.contactName ?? data.phone ?? "",
        date: null,
        createdAt: Timestamp.now(),
      });
    } catch {
      // ה-id הדטרמיניסטי כבר תפוס - התראה להיום כבר נוצרה, לא כופלים.
    }
  }
}
