import { Router } from "express";
import * as admin from "firebase-admin";
import { createDocument, DOCUMENT_TYPE_QUOTE, type MorningIncomeLine } from "../integrations/morning/client";
import type { Lead } from "../types";
import { requireRole } from "./auth";
import { ApiError, findOr404 } from "./utils";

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

function parseQuoteRequest(body: unknown): { employees: number; items: QuoteItem[] } {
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
  return { employees, items };
}

/** סכום בודד מטקסט חופשי של המחירון ("2,700 ש\"ח" -> 2700). מחזיר null אם אין סכום אחד חד-משמעי. */
function parseAmount(text: string | null | undefined): number | null {
  if (!text) return null;
  const numbers = text.replace(/,/g, "").match(/\d+(\.\d+)?/g);
  return numbers?.length === 1 ? Number(numbers[0]) : null;
}

async function priceQuote(employees: number, items: QuoteItem[]) {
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
  const { employees, items } = parseQuoteRequest(req.body);
  res.json(await priceQuote(employees, items));
});

/** POST /api/quotes/issue - מפיק הצעת מחיר במורנינג עבור ליד, לפי אותו חישוב. */
quotesRouter.post("/issue", async (req, res) => {
  const leadId = req.body?.leadId;
  if (typeof leadId !== "string" || !leadId) throw new ApiError(400, "חסר מזהה ליד.");
  const { employees, items } = parseQuoteRequest(req.body);
  const lead = (await findOr404("leads", leadId)).data() as Lead;
  const { lines, total } = await priceQuote(employees, items);

  const income: MorningIncomeLine[] = lines.map((line) => ({
    description: line.description,
    price: line.price,
  }));
  const doc = await createDocument({
    type: DOCUMENT_TYPE_QUOTE,
    client: {
      name: lead.companyName,
      emails: lead.email ? [lead.email] : undefined,
      phone: lead.phone ?? undefined,
    },
    income,
  });
  res.status(201).json({ id: doc.id, number: doc.number, total });
});
