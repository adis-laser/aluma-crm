import { Router } from "express";
import * as admin from "firebase-admin";
import { requireRole } from "./auth";

/**
 * חיפוש כללי בלידים, לקוחות ולומדות.
 *   GET /api/search?q=...  - עד 8 תוצאות מכל סוג. מתחיל לחפש מ-2 תווים.
 */
export const searchRouter = Router();
searchRouter.use(requireRole(["admin", "sales"]));

const PER_KIND_LIMIT = 8;

type Hit = { kind: "lead" | "client" | "lomda"; id: string; title: string; subtitle: string };

function text(v: unknown): string {
  return typeof v === "string" ? v.toLowerCase() : "";
}

function digitsOf(v: unknown): string {
  return typeof v === "string" ? v.replace(/\D/g, "") : "";
}

searchRouter.get("/", async (req, res) => {
  const q = String(req.query.q ?? "").trim().toLowerCase();
  if (q.length < 2) {
    res.json({ results: [] });
    return;
  }
  const qDigits = q.replace(/\D/g, "");
  const useDigits = qDigits.length >= 3;
  const db = admin.firestore();
  const [leadsSnap, clientsSnap, lomdasSnap] = await Promise.all([
    db.collection("leads").get(),
    db.collection("clients").get(),
    db.collection("lomdas").get(),
  ]);

  const clientNames = new Map<string, string>();
  for (const d of clientsSnap.docs) clientNames.set(d.id, String(d.data().name ?? ""));

  const leads: Hit[] = [];
  for (const d of leadsSnap.docs) {
    const x = d.data();
    const match =
      text(x.companyName).includes(q) ||
      text(x.contactName).includes(q) ||
      text(x.email).includes(q) ||
      (useDigits && (digitsOf(x.phone).includes(qDigits) || digitsOf(x.taxId).includes(qDigits)));
    if (match) {
      leads.push({
        kind: "lead",
        id: d.id,
        title: String(x.companyName ?? ""),
        subtitle: [x.contactName, x.status].filter(Boolean).join(" · "),
      });
    }
  }

  const clients: Hit[] = [];
  for (const d of clientsSnap.docs) {
    const x = d.data();
    const match =
      text(x.name).includes(q) ||
      text(x.contactEmail).includes(q) ||
      (useDigits && (digitsOf(x.taxId).includes(qDigits) || digitsOf(x.mainPhone).includes(qDigits)));
    if (match) {
      clients.push({
        kind: "client",
        id: d.id,
        title: String(x.name ?? ""),
        subtitle: [x.taxId, x.status].filter(Boolean).join(" · "),
      });
    }
  }

  const lomdas: Hit[] = [];
  for (const d of lomdasSnap.docs) {
    const x = d.data();
    const clientName = x.clientId ? clientNames.get(String(x.clientId)) ?? "" : "";
    if (text(x.type).includes(q) || text(clientName).includes(q)) {
      lomdas.push({
        kind: "lomda",
        id: d.id,
        title: String(x.type ?? ""),
        subtitle: clientName || "ללא לקוח",
      });
    }
  }

  res.json({
    results: [
      ...leads.slice(0, PER_KIND_LIMIT),
      ...clients.slice(0, PER_KIND_LIMIT),
      ...lomdas.slice(0, PER_KIND_LIMIT),
    ],
  });
});
