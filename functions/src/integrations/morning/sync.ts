import * as admin from "firebase-admin";
import { ApiError } from "../../api/utils";
import type { Client } from "../../types";
import { findClientByTaxId, upsertClient } from "./client";

/**
 * מחזיר את מזהה הלקוח במורנינג. אם אין עדיין, מחפש לפי ח.פ, יוצר אם לא נמצא,
 * ושומר את המזהה חזרה ב-clients/{id} כדי שלא נחפש שוב בפעם הבאה.
 */
export async function ensureMorningClient(client: Client): Promise<string> {
  if (client.morningClientId) return client.morningClientId;
  if (!client.taxId) {
    throw new ApiError(
      400,
      "ללקוח אין ח.פ / מספר עוסק (taxId). יש להשלים אותו לפני הפקת מסמך במורנינג."
    );
  }

  const morningClientId =
    (await findClientByTaxId(client.taxId)) ??
    (await upsertClient({ name: client.name, taxId: client.taxId }));

  await admin
    .firestore()
    .collection("clients")
    .doc(client.id)
    .update({ morningClientId });
  return morningClientId;
}
