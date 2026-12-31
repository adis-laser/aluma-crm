import * as admin from "firebase-admin";
import { Timestamp } from "firebase-admin/firestore";

/**
 * רישום מייל פולואפ אוטומטי שנשלח לליד באוסף ייעודי, כדי שאפשר יהיה להציג בדשבורד
 * "פולואפ לידים שנשלח" בלי לסרוק את כל הלידים.
 */
export async function recordLeadFollowUpSent(params: {
  leadId: string;
  companyName: string;
  contactName?: string;
  step: 1 | 2 | 3;
}): Promise<void> {
  await admin.firestore().collection("leadFollowUpLog").add({
    leadId: params.leadId,
    companyName: params.companyName,
    contactName: params.contactName ?? null,
    step: params.step,
    sentAt: Timestamp.now(),
  });
}
