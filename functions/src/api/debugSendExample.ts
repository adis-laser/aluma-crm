import { Router } from "express";
import * as admin from "firebase-admin";
import { buildLeadFollowUpEmail } from "../emails/leadFollowUp";
import { canSendFromScope, sendNewHtmlMail } from "../integrations/gmail/gmail";

/** נתיב אבחון זמני (חד-פעמי): שולח דוגמה אמיתית של מייל הפולואפ ללידים לכתובת שהוזנה. להסרה אחרי השימוש. */
export const debugSendExampleRouter = Router();

debugSendExampleRouter.post("/", async (req, res) => {
  const secret = process.env.DEBUG_SEND_EXAMPLE_SECRET;
  if (!secret || req.headers["x-debug-secret"] !== secret) {
    res.status(403).json({ error: "forbidden" });
    return;
  }
  const to = String(req.body?.to ?? "");
  const step = (Number(req.body?.step) || 1) as 1 | 2 | 3;
  if (!to) {
    res.status(400).json({ error: "missing to" });
    return;
  }

  const db = admin.firestore();
  const accountsSnap = await db.collection("gmailAccounts").get();
  const senderDoc = accountsSnap.docs.find((d) => canSendFromScope((d.data() as { scope?: string }).scope));
  if (!senderDoc) {
    res.status(400).json({ error: "no connected gmail account" });
    return;
  }

  const { subject, html, text } = buildLeadFollowUpEmail(
    { companyName: 'חברת דוגמה בע"מ', contactName: "דנה כהן", interestedLomdaType: "מניעת הטרדה מינית" },
    step,
    "https://aluma-crm.web.app/api/leads-webhook/stop-followups?leadId=EXAMPLE&token=xxxx"
  );
  const sent = await sendNewHtmlMail(senderDoc.id, to, `[דוגמה] ${subject}`, html, text);
  res.json({ ok: true, id: sent.id });
});
