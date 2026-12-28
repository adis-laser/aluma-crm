import { Router } from "express";
import * as admin from "firebase-admin";
import {
  createDocument,
  DOCUMENT_TYPE_QUOTE,
  findClientByTaxId,
  type MorningDocumentSummary,
  type MorningIncomeLine,
  searchQuoteDocuments,
  upsertClient,
} from "../integrations/morning/client";
import type { Lead } from "../types";
import { requireRole } from "./auth";
import { ApiError, findOr404, serializeDocs } from "./utils";

/** הצעות מחיר מתוך מסך הליד: מחושבות מהמחירון ב-Firestore (אותו מחירון שמוצג במסך חומרי העזר). */
export const quotesRouter = Router();
quotesRouter.use(requireRole(["admin", "sales"]));

const LICENSE_TIERS = [
  { key: "upTo100", max: 100, label: "עד 100" },
  { key: "upTo250", max: 250, label: "עד 250" },
  { key: "upTo350", max: 350, label: "עד 350" },
  { key: "upTo400", max: 400, label: "עד 400" },
  { key: "upTo500", max: 500, label: "עד 500" },
  { key: "upTo1000", max: 1000, label: "עד 1000" },
] as const;

type Track = "license" | "purchase";

const SECOND_LOMDA_DISCOUNT = 0.1;
const SECOND_LOMDA_NOTE = /לומדה שניה|עוד לומדות/;

interface QuoteItem {
  name: string;
  track: Track;
}

interface QuoteLine {
  name: string;
  track: Track;
  tierLabel: string | null;
  listPrice: number;
  discounted: boolean;
  price: number;
  description: string;
}

interface QuoteDiscount {
  type: "percentage" | "sum";
  amount: number;
}

function parseQuoteRequest(body: unknown): {
  employees: number;
  items: QuoteItem[];
  discount: QuoteDiscount | null;
  footer: string;
} {
  const b = (body ?? {}) as Record<string, unknown>;
  const employees = Number(b.employees);
  if (!Number.isInteger(employees) || employees < 1) {
    throw new ApiError(400, "יש להזין מספר עובדים תקין.");
  }
  if (!Array.isArray(b.items) || b.items.length === 0) {
    throw new ApiError(400, "יש לבחור לפחות לומדה אחת.");
  }
  const items = b.items.map((raw) => {
    const item = raw as Partial<QuoteItem>;
    if (typeof item.name !== "string" || (item.track !== "license" && item.track !== "purchase")) {
      throw new ApiError(400, "פריט הצעה לא תקין.");
    }
    return { name: item.name, track: item.track };
  });

  let discount: QuoteDiscount | null = null;
  const rawDiscount = b.discount as Partial<QuoteDiscount> | null | undefined;
  if (rawDiscount && rawDiscount.amount) {
    const amount = Number(rawDiscount.amount);
    if (rawDiscount.type !== "percentage" && rawDiscount.type !== "sum") {
      throw new ApiError(400, "סוג ההנחה לא תקין.");
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new ApiError(400, "סכום ההנחה חייב להיות מספר חיובי.");
    }
    if (rawDiscount.type === "percentage" && amount > 100) {
      throw new ApiError(400, "הנחה באחוזים לא יכולה להיות מעל 100.");
    }
    discount = { type: rawDiscount.type, amount };
  }

  const footer = typeof b.footer === "string" ? b.footer.trim() : "";
  return { employees, items, discount, footer };
}

/** מחשב את סכום ההנחה על סך ההצעה (לפני מע"מ). לא יורד מתחת לאפס. */
function computeDiscountAmount(total: number, discount: QuoteDiscount | null): number {
  if (!discount) return 0;
  const raw = discount.type === "percentage" ? (total * discount.amount) / 100 : discount.amount;
  return Math.min(total, Math.round(raw));
}

/** סכום בודד מטקסט חופשי של המחירון ("2,700 ש\"ח" -> 2700). מחזיר null אם אין סכום אחד חד-משמעי. */
function parseAmount(text: string | null | undefined): number | null {
  if (!text) return null;
  const numbers = text.replace(/,/g, "").match(/\d+(\.\d+)?/g);
  return numbers?.length === 1 ? Number(numbers[0]) : null;
}

export async function priceQuote(employees: number, items: QuoteItem[]) {
  const db = admin.firestore();
  const [licenseSnap, lmsSnap] = await Promise.all([
    db.collection("licensePrices").get(),
    db.collection("lmsPrices").get(),
  ]);
  const licenseRows = new Map(licenseSnap.docs.map((d) => [d.data().name as string, d.data()]));
  const lmsRows = new Map(lmsSnap.docs.map((d) => [d.data().name as string, d.data()]));
  const tier = LICENSE_TIERS.find((t) => employees <= t.max);

  const lines: QuoteLine[] = items.map((item) => {
    const licenseRow = licenseRows.get(item.name);
    if (!licenseRow) throw new ApiError(400, `"${item.name}" לא קיימת במחירון הרישיונות.`);

    if (item.track === "purchase") {
      const amount = parseAmount(lmsRows.get(item.name)?.price);
      if (amount === null) {
        throw new ApiError(400, `אין מחיר רכישה תקין ל"${item.name}" במחירון (יש לבדוק את חומרי העזר).`);
      }
      return {
        name: item.name,
        track: "purchase",
        tierLabel: null,
        listPrice: amount,
        discounted: false,
        price: amount,
        description: `${item.name} - רכישת קובץ להטמעה ב-LMS`,
      };
    }

    if (!tier) {
      throw new ApiError(400, "מעל 1000 עובדים אין מדרגה במחירון - יש לפנות לצוות.");
    }
    const amount = parseAmount(licenseRow[tier.key]);
    if (amount === null) {
      const available = LICENSE_TIERS.filter((t) => parseAmount(licenseRow[t.key]) !== null).map((t) => t.label);
      throw new ApiError(
        400,
        `אין מחיר ל"${item.name}" במדרגה ${tier.label}.` +
          (available.length ? ` מדרגות זמינות: ${available.join(", ")}.` : " אין מדרגות זמינות בשורה זו.")
      );
    }
    return {
      name: item.name,
      track: "license",
      tierLabel: tier.label,
      listPrice: amount,
      discounted: false,
      price: amount,
      description: `${item.name} - רישיון שנתי כולל מערכת ATS, ${tier.label} עובדים`,
    };
  });

  const discountEligible = (name: string) =>
    SECOND_LOMDA_NOTE.test(String(licenseRows.get(name)?.notes ?? ""));
  const mostExpensive = [...lines].sort((a, b) => b.listPrice - a.listPrice)[0];
  for (const line of lines) {
    if (line.track === "license" && line !== mostExpensive && discountEligible(line.name)) {
      line.discounted = true;
      line.price = Math.round(line.listPrice * (1 - SECOND_LOMDA_DISCOUNT));
      line.description += ` (הנחת לומדה שנייה ${SECOND_LOMDA_DISCOUNT * 100}%)`;
    }
  }

  const total = lines.reduce((sum, line) => sum + line.price, 0);
  return { lines, total };
}

/** POST /api/quotes/preview - חישוב ההצעה בלבד, בלי להפיק מסמך. */
quotesRouter.post("/preview", async (req, res) => {
  const { employees, items, discount } = parseQuoteRequest(req.body);
  const priced = await priceQuote(employees, items);
  const discountAmount = computeDiscountAmount(priced.total, discount);
  res.json({
    ...priced,
    discount,
    discountAmount,
    totalAfterDiscount: priced.total - discountAmount,
  });
});

/** POST /api/quotes/issue - מפיק הצעת מחיר במורנינג עבור ליד, לפי אותו חישוב. */
quotesRouter.post("/issue", async (req, res) => {
  const leadId = req.body?.leadId;
  if (typeof leadId !== "string" || !leadId) throw new ApiError(400, "חסר מזהה ליד.");
  const { employees, items, discount, footer } = parseQuoteRequest(req.body);
  const lead = (await findOr404("leads", leadId)).data() as Lead;
  if (!lead.taxId?.trim()) {
    throw new ApiError(400, "חסר ח.פ / מספר עוסק בליד. יש להשלים אותו לפני הפקת הצעה.");
  }
  const { lines, total } = await priceQuote(employees, items);
  const discountAmount = computeDiscountAmount(total, discount);

  const income: MorningIncomeLine[] = lines.map((line) => ({
    description: line.description,
    price: line.price,
  }));
  const taxId = lead.taxId.trim();
  // קודם מוודאים שהלקוח קיים במורנינג (לפי ח.פ), ורק אז מפיקים את המסמך משויך אליו.
  const morningClientId =
    (await findClientByTaxId(taxId)) ??
    (await upsertClient({
      name: lead.companyName,
      taxId,
      emails: lead.email ? [lead.email] : undefined,
      phone: lead.phone ?? undefined,
    }));
  const doc = await createDocument({
    type: DOCUMENT_TYPE_QUOTE,
    client: { id: morningClientId },
    income,
    ...(discount && discountAmount > 0
      ? { discount: { type: discount.type, amount: discount.amount } }
      : {}),
    ...(footer ? { footer } : {}),
  });
  const totalAfterDiscount = total - discountAmount;
  // שומרים רשומה בליד, כדי שההצעה תופיע ברשימת ההצעות של הליד גם אחרי שהדף נסגר.
  const quotesCol = admin.firestore().collection("leads").doc(leadId).collection("quotes");
  const recordRef = quotesCol.doc(String(doc.id));
  await recordRef.set({
    id: recordRef.id,
    morningDocId: String(doc.id),
    number: doc.number,
    source: "crm",
    documentDate: new Date().toISOString().slice(0, 10),
    total: totalAfterDiscount,
    totalBeforeDiscount: total,
    discount: discount ?? null,
    discountAmount,
    footer: footer || null,
    url: null,
    lines: lines.map((l) => ({ name: l.name, track: l.track, tierLabel: l.tierLabel, price: l.price })),
    createdAt: admin.firestore.Timestamp.now(),
    createdAuthorName: req.authedUser?.name ?? null,
    createdAuthorEmail: req.authedUser?.email ?? null,
  });
  res.status(201).json({ id: doc.id, number: doc.number, total, discountAmount, totalAfterDiscount });
});

/** GET /api/quotes/lead/:leadId - ההצעות השמורות של ליד, מהחדשה לישנה. */
quotesRouter.get("/lead/:leadId", async (req, res) => {
  await findOr404("leads", req.params.leadId);
  const snap = await admin
    .firestore()
    .collection("leads")
    .doc(req.params.leadId)
    .collection("quotes")
    .orderBy("number", "desc")
    .get();
  res.json(serializeDocs(snap.docs));
});

/**
 * POST /api/quotes/lead/:leadId/sync - שולף מורנינג את הצעות המחיר של אותו לקוח (לפי שם החברה
 * או לפי ח.פ) ושומר את אלה שעדיין לא מופיעים אצלנו. הצעות שנוצרו מחוץ למערכת נשמרות בלי פירוט לומדות.
 */
quotesRouter.post("/lead/:leadId/sync", async (req, res) => {
  const lead = (await findOr404("leads", req.params.leadId)).data() as Lead;
  const name = (lead.companyName ?? "").trim();
  const taxId = (lead.taxId ?? "").trim();
  const found: MorningDocumentSummary[] = (await searchQuoteDocuments(name)).filter(
    (d) => d.client?.name?.trim() === name || (taxId !== "" && d.client?.taxId === taxId)
  );

  const quotesCol = admin.firestore().collection("leads").doc(req.params.leadId).collection("quotes");
  const existing = await quotesCol.get();
  const known = new Set(existing.docs.map((d) => String(d.data().morningDocId)));
  let added = 0;
  for (const doc of found) {
    const morningDocId = String(doc.id);
    if (known.has(morningDocId)) continue;
    await quotesCol.doc(morningDocId).set({
      id: morningDocId,
      morningDocId,
      number: doc.number,
      source: "morning",
      documentDate: doc.documentDate ?? null,
      total: doc.amountExcludeVat ?? doc.amount ?? null,
      totalBeforeDiscount: null,
      discount: null,
      discountAmount: null,
      footer: null,
      url: doc.url?.he ?? null,
      lines: [],
      createdAt: admin.firestore.Timestamp.now(),
      createdAuthorName: null,
      createdAuthorEmail: null,
    });
    added++;
  }
  res.json({ found: found.length, added });
});
