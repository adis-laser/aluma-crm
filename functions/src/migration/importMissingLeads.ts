/**
 * ייבוא חד-פעמי של לידים מונדיי שחסרים במערכת בלבד.
 * לא דורס לידים קיימים (משתמש ב-create, שנכשל אם המסמך כבר קיים), ולא נוגע בלקוחות, לומדות או אנשי קשר.
 *
 * הרצה יבשה (ברירת מחדל - רק מציג מה יתווסף):
 *   node lib/migration/importMissingLeads.js
 * כתיבה בפועל:
 *   node lib/migration/importMissingLeads.js --write
 *
 * דורש: MONDAY_API_TOKEN ופרטי גישה ל-Firestore (GOOGLE_APPLICATION_CREDENTIALS או gcloud ADC).
 */
import * as admin from "firebase-admin";
import { MONDAY_BOARD_IDS } from "./config";
import { fetchAllBoardItems } from "./mondayClient";
import { transformLead } from "./transform";

if (admin.apps.length === 0) {
  admin.initializeApp();
}
const db = admin.firestore();
db.settings({ ignoreUndefinedProperties: true });

async function main(): Promise<void> {
  const write = process.argv.includes("--write");
  const items = await fetchAllBoardItems(MONDAY_BOARD_IDS.leads);

  const missing: { docId: string; name: string; data: ReturnType<typeof transformLead> }[] = [];
  for (const item of items) {
    const docId = `monday-${item.id}`;
    const exists = (await db.collection("leads").doc(docId).get()).exists;
    if (!exists) {
      const data = transformLead(item);
      // הקישור ללקוח דורש מיפוי למזהה החדש, ולכן לא מועבר בייבוא הזה.
      data.convertedToClientId = undefined;
      missing.push({ docId, name: item.name, data });
    }
  }

  console.log(`לידים בלוח מונדיי: ${items.length}. חסרים במערכת: ${missing.length}.`);
  for (const m of missing) console.log(`  + ${m.name} (${m.docId}, סטטוס: ${m.data.rawStatus})`);

  if (!write) {
    console.log("הרצה יבשה - לא נכתב כלום. להרצה בפועל הוסיפו --write.");
    return;
  }

  let created = 0;
  for (const m of missing) {
    try {
      await db.collection("leads").doc(m.docId).create(m.data);
      created++;
    } catch (err) {
      console.error(`  דולג ${m.name}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  console.log(`נוספו ${created} לידים.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
