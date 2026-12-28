import * as admin from "firebase-admin";
import { buildRenewalReminderEmail } from "../emails/renewalReminder";
import { logClientEmail } from "../emails/clientEmailLog";
import { recordRenewalReminderSent } from "../emails/renewalReminderLog";
import { canSendFromScope, sendNewHtmlMail } from "../integrations/gmail/gmail";

const ISRAEL_TZ = "Asia/Jerusalem";
/** שולחים תזכורת 3 שבועות וגם שבוע לפני סיום הרישיון. */
const REMINDER_WINDOWS = [
  { days: 21, field: "renewal21ReminderSentFor" },
  { days: 7, field: "renewal7ReminderSentFor" },
] as const;

function israelDateKey(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: ISRAEL_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** licenseEndDate לא אחיד בדאטה (חלקו Timestamp, חלקו מחרוזת מהמיגרציה הישנה) - תומך בשני המקרים. */
function parseDate(raw: unknown): Date | null {
  if (!raw) return null;
  const maybeTimestamp = raw as { toDate?: () => Date };
  const d = typeof maybeTimestamp.toDate === "function" ? maybeTimestamp.toDate() : new Date(raw as string);
  return isNaN(d.getTime()) ? null : d;
}

/**
 * תזכורות חידוש רישיון אוטומטיות: רץ פעם ביום (ר' index.ts), שולח ללקוח של כל לומדה
 * שהרישיון שלה מסתיים בעוד בדיוק 21 או 7 ימים את אותו מייל תזכורת כמו הכפתור הידני.
 * שדה "נשלח עבור" (תאריך הסיום הנוכחי) נשמר על הלומדה למניעת כפילות, ומתאפס מעצמו
 * בחידוש (כי licenseEndDate משתנה) כך שהתזכורת הבאה תישלח שוב בזמנה.
 */
export async function sendDueRenewalReminders(): Promise<void> {
  const db = admin.firestore();
  const now = new Date();

  // חשבון ה-Gmail שדרכו נשלחות התזכורות האוטומטיות - החשבון המחובר עם הרשאת שליחה.
  const accountsSnap = await db.collection("gmailAccounts").get();
  const senderDoc = accountsSnap.docs.find((d) => canSendFromScope((d.data() as { scope?: string }).scope));
  if (!senderDoc) return; // אין חשבון Gmail מחובר עם הרשאת שליחה - אין איך לשלוח אוטומטית.
  const senderUid = senderDoc.id;

  const snap = await db
    .collection("lomdas")
    .select(
      "clientId",
      "type",
      "status",
      "autoRenew",
      "remindersDisabled",
      "licenseEndDate",
      "renewal21ReminderSentFor",
      "renewal7ReminderSentFor"
    )
    .get();

  for (const doc of snap.docs) {
    const data = doc.data();
    if (data.status === "לא פעיל" || data.autoRenew === true || data.remindersDisabled === true) continue;
    if (!data.clientId) continue;
    const end = parseDate(data.licenseEndDate);
    if (!end) continue;
    const endKey = israelDateKey(end);
    const endIso = end.toISOString();

    for (const { days, field } of REMINDER_WINDOWS) {
      const targetKey = israelDateKey(new Date(now.getTime() + days * 24 * 60 * 60 * 1000));
      if (endKey !== targetKey) continue;
      if (data[field] === endIso) continue; // תזכורת לחלון הזה כבר נשלחה עבור תאריך הסיום הנוכחי.

      const clientSnap = await db.collection("clients").doc(data.clientId as string).get();
      const client = clientSnap.data();
      if (!client?.contactEmail) continue;

      const { subject, html, text } = buildRenewalReminderEmail(data.type as string);
      try {
        const sent = await sendNewHtmlMail(senderUid, client.contactEmail as string, subject, html, text);
        await logClientEmail({
          clientId: data.clientId as string,
          sentId: sent.id,
          subject,
          to: client.contactEmail as string,
          body: text,
        });
        await recordRenewalReminderSent({
          lomdaId: doc.id,
          clientId: data.clientId as string,
          clientName: (client.name as string) ?? "",
          lomdaType: data.type as string,
          window: days === 21 ? "21" : "7",
        });
        await doc.ref.update({ [field]: endIso });
      } catch (err) {
        console.error(`renewal reminder failed for lomda ${doc.id} (${days}d)`, err);
      }
    }
  }
}
