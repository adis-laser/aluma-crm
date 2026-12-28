import * as admin from "firebase-admin";
import { Timestamp } from "firebase-admin/firestore";

export type RenewalReminderWindow = "manual" | "21" | "7";

/**
 * רישום תזכורת חידוש שנשלחה (ידנית או אוטומטית) באוסף ייעודי, כדי שאפשר יהיה להציג
 * בדשבורד "למי נשלחה אתראה" בלי לסרוק את כל יומני המיילים של כל הלקוחות.
 */
export async function recordRenewalReminderSent(params: {
  lomdaId: string;
  clientId: string;
  clientName: string;
  lomdaType: string;
  window: RenewalReminderWindow;
}): Promise<void> {
  await admin.firestore().collection("renewalReminderLog").add({
    lomdaId: params.lomdaId,
    clientId: params.clientId,
    clientName: params.clientName,
    lomdaType: params.lomdaType,
    window: params.window,
    sentAt: Timestamp.now(),
  });
}
