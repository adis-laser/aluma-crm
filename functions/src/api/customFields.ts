import { Router } from "express";
import * as admin from "firebase-admin";
import { requireRole } from "./auth";
import { ApiError, buildNew, findOr404, serialize, serializeDocs } from "./utils";

/**
 * הגדרות שדות מותאמים אישית ללקוחות ולידים. ההגדרה נשמרת באוסף customFields,
 * והערך של כל לקוח/ליד נשמר במפה customFields של המסמך עצמו (מפתח = מזהה ההגדרה).
 */
const ENTITIES = ["clients", "leads"] as const;
const FIELD_TYPES = ["text", "number", "date", "select"] as const;
type Entity = (typeof ENTITIES)[number];
type FieldType = (typeof FIELD_TYPES)[number];

const COLLECTION = "customFields";

export const customFieldsRouter = Router();

/** GET /api/custom-fields?entity=clients|leads - ההגדרות של הישות, לפי סדר היצירה. */
customFieldsRouter.get("/", requireRole(["admin", "sales"]), async (req, res) => {
  const entity = req.query.entity;
  if (typeof entity !== "string" || !ENTITIES.includes(entity as Entity)) {
    throw new ApiError(400, "ישות לא תקינה.");
  }
  const snap = await admin.firestore().collection(COLLECTION).where("entity", "==", entity).get();
  const rows = serializeDocs(snap.docs) as Array<{ createdAt?: string }>;
  rows.sort((a, b) => String(a.createdAt ?? "").localeCompare(String(b.createdAt ?? "")));
  res.json(rows);
});

/** POST /api/custom-fields  body: { entity, label, type, options? } */
customFieldsRouter.post("/", requireRole(["admin", "sales"]), async (req, res) => {
  const body = req.body ?? {};
  const entity = body.entity;
  if (typeof entity !== "string" || !ENTITIES.includes(entity as Entity)) {
    throw new ApiError(400, "ישות לא תקינה.");
  }
  const label = typeof body.label === "string" ? body.label.trim() : "";
  if (!label) throw new ApiError(400, "יש להזין שם לשדה.");
  if (label.length > 60) throw new ApiError(400, "שם השדה ארוך מדי (עד 60 תווים).");

  const type = body.type;
  if (typeof type !== "string" || !FIELD_TYPES.includes(type as FieldType)) {
    throw new ApiError(400, "סוג שדה לא תקין.");
  }
  let options: string[] | null = null;
  if (type === "select") {
    const raw: unknown[] = Array.isArray(body.options) ? body.options : [];
    options = [
      ...new Set(
        raw
          .filter((o): o is string => typeof o === "string")
          .map((o) => o.trim())
          .filter(Boolean)
      ),
    ];
    if (options.length === 0) throw new ApiError(400, "לשדה בחירה יש להזין לפחות אפשרות אחת.");
  }

  const ref = admin.firestore().collection(COLLECTION).doc();
  const data = {
    id: ref.id,
    ...buildNew({ entity, label, type, options }, []),
  };
  await ref.set(data);
  res.status(201).json(serialize(data));
});

/** DELETE /api/custom-fields/:id - מוחק את ההגדרה. ערכים שכבר נשמרו בלקוחות/לידים נשארים במסמכים ולא מוצגים. */
customFieldsRouter.delete("/:id", requireRole(["admin", "sales"]), async (req, res) => {
  const ref = (await findOr404(COLLECTION, req.params.id)).ref;
  await ref.delete();
  res.json({ ok: true });
});
