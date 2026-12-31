import { Router } from "express";
import * as admin from "firebase-admin";
import { Timestamp } from "firebase-admin/firestore";
import { createHmac } from "crypto";
import { ApiError } from "./utils";

export const leadsWebhookRouter = Router();

/** טוקן קצר ובלתי-ניתן-לניחוש לקישור "הפסקת שליחה", חתום עם הסוד הקיים של הטופס הציבורי. */
function followUpStopToken(leadId: string): string {
  const secret = process.env.LEADS_WEBHOOK_SECRET ?? "";
  return createHmac("sha256", secret).update(leadId).digest("hex").slice(0, 24);
}

/** קישור "הפסקת שליחה" שמוטבע במיילי הפולואפ האוטומטיים - לא דורש התחברות, כי הנמען הוא הליד. */
export function followUpStopUrl(leadId: string): string {
  return `https://aluma-crm.web.app/api/leads-webhook/stop-followups?leadId=${encodeURIComponent(leadId)}&token=${followUpStopToken(leadId)}`;
}

/**
 * שולף שדות מגוף בקשת webhook, בכל אחת מהצורות שטפסי אלמנטור שולחים אותה:
 * { fields: { name: { value: "..." } } } (Elementor Pro), { form_fields: { name: "..." } },
 * או גוף ישיר { name: "..." }.
 */
function extractFields(body: Record<string, unknown>): Record<string, string> {
  const raw =
    (body.fields as Record<string, unknown> | undefined) ??
    (body.form_fields as Record<string, unknown> | undefined) ??
    body;
  const out: Record<string, string> = {};
  for (const [key, val] of Object.entries(raw ?? {})) {
    if (val === null || val === undefined) continue;
    if (typeof val === "object") {
      const inner = (val as Record<string, unknown>).value;
      if (inner !== undefined && inner !== null) out[key.toLowerCase()] = String(inner);
    } else {
      out[key.toLowerCase()] = String(val);
    }
  }
  return out;
}

function pick(fields: Record<string, string>, keys: string[]): string | undefined {
  for (const k of keys) {
    const v = fields[k.toLowerCase()]?.trim();
    if (v) return v;
  }
  return undefined;
}

/**
 * POST /api/leads-webhook?key=<LEADS_WEBHOOK_SECRET> - יצירת ליד מטופס חוץ (למשל אלמנטור).
 * מוגן בסוד משותף במקום באימות משתמש, כי הטופס באתר הציבורי ולא מחובר ל-CRM.
 */
leadsWebhookRouter.post("/", async (req, res) => {
  const secret = process.env.LEADS_WEBHOOK_SECRET;
  if (!secret || req.query.key !== secret) {
    throw new ApiError(403, "forbidden");
  }

  const fields = extractFields((req.body ?? {}) as Record<string, unknown>);
  const contactName = pick(fields, ["name", "full_name", "your-name", "שם", "שם מלא", "שם איש קשר"]);
  const companyName =
    pick(fields, [
      "company",
      "company_name",
      "organization",
      "חברה",
      "שם חברה",
      "שם העסק",
      "שם הארגון",
      "שם האירגון",
    ]) ??
    contactName;
  if (!companyName) {
    throw new ApiError(400, "חסר שם איש קשר/חברה בטופס");
  }
  const phone = pick(fields, ["phone", "tel", "your-phone", "טלפון"]);
  const email = pick(fields, ["email", "your-email", "מייל", "אימייל"]);
  const notes = pick(fields, ["message", "notes", "your-message", "הודעה", "תוכן ההודעה"]);

  const now = Timestamp.now();
  const data: Record<string, unknown> = {
    companyName,
    source: "טופס באתר",
    status: "ליד חדש",
    followUpEmailsSent: 0,
    createdAt: now,
    updatedAt: now,
  };
  if (contactName && contactName !== companyName) data.contactName = contactName;
  if (phone) data.phone = phone;
  if (email) data.email = email;
  if (notes) data.notes = notes;

  const db = admin.firestore();
  const ref = db.collection("leads").doc();
  // הליד וההתראה לצוות נכתבים יחד: לא נוצר ליד בלי התראה, ולא להפך.
  const batch = db.batch();
  batch.set(ref, { id: ref.id, ...data });
  batch.set(db.collection("notifications").doc(), {
    kind: "lead",
    leadId: ref.id,
    leadName: companyName,
    subject: "ליד חדש מטופס באתר",
    from: email ?? phone ?? "",
    date: null,
    createdAt: now,
  });
  await batch.commit();
  res.status(200).json({ ok: true });
});

const STOP_PAGE_STYLE =
  'style="font-family: Arial, sans-serif; text-align: center; padding: 60px 20px; direction: rtl;"';

/**
 * GET /api/leads-webhook/stop-followups?leadId=&token= - קישור "הפסקת שליחה" במיילי הפולואפ
 * האוטומטיים ללידים. ציבורי (בלי התחברות, כי הנמען הוא הליד) ומוגן בטוקן חתום במקום בסוד גלוי.
 */
leadsWebhookRouter.get("/stop-followups", async (req, res) => {
  const leadId = String(req.query.leadId ?? "");
  const token = String(req.query.token ?? "");
  if (!leadId || !token || token !== followUpStopToken(leadId)) {
    res.status(403).send(`<!doctype html><html dir="rtl" lang="he"><body ${STOP_PAGE_STYLE}><h2>קישור לא תקין</h2></body></html>`);
    return;
  }
  const ref = admin.firestore().collection("leads").doc(leadId);
  if ((await ref.get()).exists) {
    // הלקוח לחץ "הפסקת שליחה" - מסמנים גם שהוא לא מעוניין, כדי שהליד ירד מהמעקב הפעיל (לא רק מהרצף האוטומטי).
    const now = Timestamp.now();
    await ref.update({ followUpEmailStoppedAt: now, status: "קר / לא רלוונטי", updatedAt: now });
  }
  res
    .status(200)
    .send(
      `<!doctype html><html dir="rtl" lang="he"><body ${STOP_PAGE_STYLE}><h2>בוצע</h2><p>לא יישלחו אליך יותר הודעות פולואפ אוטומטיות.</p></body></html>`
    );
});
