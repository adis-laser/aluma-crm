import { Router } from "express";
import * as admin from "firebase-admin";
import { Timestamp } from "firebase-admin/firestore";
import { ApiError } from "./utils";

export const leadsWebhookRouter = Router();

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
