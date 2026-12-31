import * as admin from "firebase-admin";
import { Timestamp } from "firebase-admin/firestore";
import { buildLeadFollowUpEmail } from "../emails/leadFollowUp";
import { followUpStopUrl } from "../api/leadsWebhook";
import { canSendFromScope, sendNewHtmlMail } from "../integrations/gmail/gmail";

/** לידים בסטטוס הזה כבר לא דורשים פולואפ. */
const SKIP_STATUSES = new Set(["הומר ללקוח קבוע", "קר / לא רלוונטי"]);
const INTERVAL_MS = 2 * 24 * 60 * 60 * 1000;
const MAX_EMAILS = 3;

/**
 * רצף פולואפ אוטומטי ללידים: עד 3 מיילים, כל יומיים, מתחיל מרגע יצירת הליד (או, לליד ישן
 * שעדיין פעיל, מההרצה הראשונה של התכונה הזו). רץ פעם ביום (ר' index.ts) וסורק את כל הלידים
 * (לא שאילתת אינדקס) כי followUpEmailsSent לא קיים בלידים ישנים - חסר נחשב 0.
 */
export async function sendDueLeadFollowUpEmails(): Promise<void> {
  const db = admin.firestore();
  const now = Date.now();

  const accountsSnap = await db.collection("gmailAccounts").get();
  const senderDoc = accountsSnap.docs.find((d) => canSendFromScope((d.data() as { scope?: string }).scope));
  if (!senderDoc) return;
  const senderUid = senderDoc.id;

  const snap = await db
    .collection("leads")
    .select(
      "companyName",
      "contactName",
      "email",
      "status",
      "createdAt",
      "interestedLomdaType",
      "followUpEmailsSent",
      "followUpEmailLastSentAt",
      "followUpEmailStoppedAt"
    )
    .get();

  for (const doc of snap.docs) {
    const data = doc.data();
    const sentCount = (data.followUpEmailsSent as number | undefined) ?? 0;
    if (sentCount >= MAX_EMAILS) continue;
    if (data.followUpEmailStoppedAt) continue;
    if (SKIP_STATUSES.has(data.status as string)) continue;
    if (!data.email) continue;

    const lastSent = (data.followUpEmailLastSentAt as Timestamp | undefined)?.toMillis();
    const reference = lastSent ?? (data.createdAt as Timestamp | undefined)?.toMillis();
    if (!reference || now - reference < INTERVAL_MS) continue;

    const step = (sentCount + 1) as 1 | 2 | 3;
    const { subject, html, text } = buildLeadFollowUpEmail(
      {
        companyName: data.companyName as string,
        contactName: data.contactName as string | undefined,
        interestedLomdaType: data.interestedLomdaType as string | undefined,
      },
      step,
      followUpStopUrl(doc.id)
    );
    try {
      await sendNewHtmlMail(senderUid, data.email as string, subject, html, text);
      await doc.ref.update({
        followUpEmailsSent: step,
        followUpEmailLastSentAt: Timestamp.now(),
      });
    } catch (err) {
      console.error(`lead follow-up email failed for lead ${doc.id} (step ${step})`, err);
    }
  }
}
