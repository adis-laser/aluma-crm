/**
 * מיגרציה חד-פעמית ממונדיי (לוחות: לידים, לקוחות, אנשי קשר, ניהול
 * לומדות, משימות לומדות) ל-Firestore של המערכת החדשה.
 *
 * הרצה:
 *   export MONDAY_API_TOKEN=...
 *   export GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json
 *   npm run migrate:monday
 *
 * המיגרציה היא additive-safe: כל כתיבה משתמשת ב-mondayItemId כמזהה
 * הדוקומנט ב-Firestore (לא auto-id), כך שהרצה חוזרת היא idempotent
 * (overwrite, לא כפילות).
 */
import * as admin from "firebase-admin";
import { MONDAY_BOARD_IDS } from "./config";
import { fetchAllBoardItems } from "./mondayClient";
import {
  transformLead,
  transformClient,
  transformContact,
  transformLomda,
  transformLomdaTask,
} from "./transform";

if (admin.apps.length === 0) {
  admin.initializeApp();
}
const db = admin.firestore();
// כמה שדות אופציונליים (תאריכים/מספרים/מיילים) יוצאים undefined כשהעמודה
// במונדיי ריקה - זה תקין עבור הסכמה שלנו, רק ש-Firestore דוחה undefined כברירת מחדל.
db.settings({ ignoreUndefinedProperties: true });

const BATCH_LIMIT = 450; // מרווח ביטחון מתחת למגבלת 500 הכתיבות ל-batch.

async function commitInChunks<T>(
  items: T[],
  write: (batch: admin.firestore.WriteBatch, item: T) => void
): Promise<void> {
  for (let i = 0; i < items.length; i += BATCH_LIMIT) {
    const chunk = items.slice(i, i + BATCH_LIMIT);
    const batch = db.batch();
    chunk.forEach((item) => write(batch, item));
    await batch.commit();
    console.log(`  נכתבו ${Math.min(i + BATCH_LIMIT, items.length)}/${items.length}`);
  }
}

/** docId קבוע ויציב לכל פריט מונדיי, כדי שהרצה חוזרת תהיה idempotent. */
function mondayDocId(itemId: string): string {
  return `monday-${itemId}`;
}

async function migrateClients(): Promise<Map<string, string>> {
  console.log("מיגרציית לקוחות...");
  const items = await fetchAllBoardItems(MONDAY_BOARD_IDS.clients);
  const mondayIdToDocId = new Map<string, string>();
  const rows = items.map((item) => {
    const data = transformClient(item);
    const docId = mondayDocId(item.id);
    mondayIdToDocId.set(item.id, docId);
    return { docId, data };
  });
  await commitInChunks(rows, (batch, { docId, data }) =>
    batch.set(db.collection("clients").doc(docId), data, { merge: true })
  );
  console.log(`  הושלם: ${items.length} לקוחות.`);
  console.log(
    "  שימו לב: שדה taxId (ח.פ/עוסק) ריק לכל הלקוחות - יש להשלים לפני התאמה מול Morning."
  );
  return mondayIdToDocId;
}

async function migrateLeads(clientIdMap: Map<string, string>): Promise<void> {
  console.log("מיגרציית לידים...");
  const items = await fetchAllBoardItems(MONDAY_BOARD_IDS.leads);
  const rows = items.map((item) => {
    const data = transformLead(item);
    if (data.convertedToClientId) {
      data.convertedToClientId = clientIdMap.get(data.convertedToClientId);
    }
    return { docId: mondayDocId(item.id), data };
  });
  await commitInChunks(rows, (batch, { docId, data }) =>
    batch.set(db.collection("leads").doc(docId), data, { merge: true })
  );
  console.log(`  הושלם: ${items.length} לידים.`);
}

async function migrateContacts(clientIdMap: Map<string, string>): Promise<void> {
  console.log("מיגרציית אנשי קשר...");
  const items = await fetchAllBoardItems(MONDAY_BOARD_IDS.contacts);
  const rows = items.flatMap((item) => {
    const { mondayClientIds, ...data } = transformContact(item);
    const clientId = clientIdMap.get(mondayClientIds[0] ?? "");
    if (!clientId) {
      console.warn(`  איש קשר "${item.name}" (${item.id}) בלי לקוח מקושר - דולג.`);
      return [];
    }
    return [{ docId: mondayDocId(item.id), data: { ...data, clientId } }];
  });
  await commitInChunks(rows, (batch, { docId, data }) =>
    batch.set(db.collection("contacts").doc(docId), data, { merge: true })
  );
  console.log(`  הושלם: ${rows.length}/${items.length} אנשי קשר (עם לקוח מקושר).`);
}

async function migrateLomdas(
  clientIdMap: Map<string, string>
): Promise<Map<string, string>> {
  console.log("מיגרציית לומדות...");
  const items = await fetchAllBoardItems(MONDAY_BOARD_IDS.lomdas);
  const mondayIdToDocId = new Map<string, string>();
  const rows = items.flatMap((item) => {
    const { mondayClientIds, ...data } = transformLomda(item);
    const clientId = clientIdMap.get(mondayClientIds[0] ?? "");
    if (!clientId) {
      console.warn(`  לומדה "${item.name}" (${item.id}) בלי לקוח מקושר - דולג.`);
      return [];
    }
    const docId = mondayDocId(item.id);
    mondayIdToDocId.set(item.id, docId);
    return [{ docId, data: { ...data, clientId } }];
  });
  await commitInChunks(rows, (batch, { docId, data }) =>
    batch.set(db.collection("lomdas").doc(docId), data, { merge: true })
  );
  console.log(`  הושלם: ${rows.length}/${items.length} לומדות (עם לקוח מקושר).`);
  return mondayIdToDocId;
}

async function migrateLomdaTasks(lomdaIdMap: Map<string, string>): Promise<void> {
  console.log("מיגרציית משימות לומדות...");
  const items = await fetchAllBoardItems(MONDAY_BOARD_IDS.lomdaTasks);
  let written = 0;
  let skippedNoMatch = 0;
  let skippedNoLomda = 0;

  const rows: Array<{
    lomdaDocId: string;
    docId: string;
    data: Record<string, unknown>;
  }> = [];
  for (const item of items) {
    const transformed = transformLomdaTask(item);
    if (!transformed) {
      skippedNoMatch += 1;
      continue;
    }
    const { mondayLomdaIds, ...data } = transformed;
    const lomdaDocId = lomdaIdMap.get(mondayLomdaIds[0] ?? "");
    if (!lomdaDocId) {
      skippedNoLomda += 1;
      continue;
    }
    rows.push({ lomdaDocId, docId: mondayDocId(item.id), data });
  }

  await commitInChunks(rows, (batch, { lomdaDocId, docId, data }) =>
    batch.set(
      db.collection("lomdas").doc(lomdaDocId).collection("tasks").doc(docId),
      data,
      { merge: true }
    )
  );
  written = rows.length;
  console.log(
    `  הושלם: ${written}/${items.length} משימות (${skippedNoMatch} לא תואמות לתבנית, ${skippedNoLomda} בלי לומדה מקושרת).`
  );
}

export async function runMigration(): Promise<void> {
  const clientIdMap = await migrateClients();
  await migrateLeads(clientIdMap);
  await migrateContacts(clientIdMap);
  const lomdaIdMap = await migrateLomdas(clientIdMap);
  await migrateLomdaTasks(lomdaIdMap);
  console.log("המיגרציה הושלמה.");
}

// רץ אוטומטית רק כשהקובץ מופעל ישירות (npm run migrate:monday), לא כשהוא
// מיובא כמודול (למשל מ-endpoint זמני ב-Cloud Functions).
if (require.main === module) {
  runMigration().catch((err) => {
    console.error("המיגרציה נכשלה:", err);
    process.exitCode = 1;
  });
}
