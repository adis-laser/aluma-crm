import { Request, Router } from "express";
import * as admin from "firebase-admin";
import { Timestamp } from "firebase-admin/firestore";
import {
  createDocument,
  DOCUMENT_TYPE_QUOTE,
  DOCUMENT_TYPE_TAX_INVOICE,
} from "../integrations/morning/client";
import { ensureMorningClient } from "../integrations/morning/sync";
import type { Client, Lomda } from "../types";
import { requireRole } from "./auth";
import { ApiError, findOr404 } from "./utils";

/** מורנינג: הפקת הצעת מחיר / חשבונית עסקה ללומדה. מוגש תחת /api/lomdas/:lomdaId/morning. */
export const morningRouter = Router({ mergeParams: true });
morningRouter.use(requireRole(["admin", "sales"]));

/** טוען לומדה ולקוח, מבטיח מזהה במורנינג, ויוצר מסמך מסוג נתון. */
async function issueDocument(lomdaId: string, type: number) {
  const lomdaSnap = await findOr404("lomdas", lomdaId);
  const lomda = { id: lomdaSnap.id, ...lomdaSnap.data() } as Lomda;
  if (lomda.annualPrice == null) {
    throw new ApiError(400, "ללומדה אין מחיר שנתי (annualPrice)");
  }
  if (!lomda.clientId) {
    throw new ApiError(400, "ללומדה אין לקוח מקושר (תבנית ללא לקוח)");
  }

  const clientSnap = await findOr404("clients", lomda.clientId);
  const client = { id: clientSnap.id, ...clientSnap.data() } as Client;
  const morningClientId = await ensureMorningClient(client);

  return createDocument({
    type,
    client: { id: morningClientId },
    income: [{ description: lomda.type, price: lomda.annualPrice }],
  });
}

/** POST /api/lomdas/:lomdaId/morning/quote - הצעת מחיר. */
morningRouter.post("/quote", async (req: Request<{ lomdaId: string }>, res) => {
  const doc = await issueDocument(req.params.lomdaId, DOCUMENT_TYPE_QUOTE);
  res.status(201).json({ id: doc.id, number: doc.number });
});

/** POST /api/lomdas/:lomdaId/morning/invoice - חשבונית עסקה, ומעדכן את סטטוס החשבונית בלומדה. */
morningRouter.post("/invoice", async (req: Request<{ lomdaId: string }>, res) => {
  const doc = await issueDocument(req.params.lomdaId, DOCUMENT_TYPE_TAX_INVOICE);
  await admin
    .firestore()
    .collection("lomdas")
    .doc(req.params.lomdaId)
    .update({
      invoiceStatus: "הופקה חשבונית עסקה ונשלחה",
      updatedAt: Timestamp.now(),
    });
  res.status(201).json({ id: doc.id, number: doc.number });
});
