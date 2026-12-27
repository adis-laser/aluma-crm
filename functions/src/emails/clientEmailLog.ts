import * as admin from "firebase-admin";
import { Timestamp } from "firebase-admin/firestore";

/** רישום מייל יוצא שנשלח ללקוח ביומן המיילים שלו (ר' GET /clients/:id/emails), כדי שיהיה נראה בכרטיס. */
export async function logClientEmail(params: {
  clientId: string;
  sentId: string;
  subject: string;
  to: string;
  body: string;
  from?: string;
  authorName?: string | null;
  authorEmail?: string | null;
}): Promise<void> {
  const from = params.from ?? "service@hadrachot.co.il";
  await admin
    .firestore()
    .collection("clients")
    .doc(params.clientId)
    .collection("emails")
    .doc(params.sentId)
    .set({
      id: params.sentId,
      gmailId: params.sentId,
      threadId: null,
      messageId: null,
      subject: params.subject,
      from,
      to: params.to,
      cc: "",
      date: new Date().toISOString(),
      snippet: params.body.slice(0, 200),
      body: params.body,
      direction: "sent",
      accountEmail: from,
      source: "crm",
      createdAt: Timestamp.now(),
      createdAuthorName: params.authorName ?? null,
      createdAuthorEmail: params.authorEmail ?? null,
    });
}
