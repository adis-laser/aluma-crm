import { Router } from "express";
import * as admin from "firebase-admin";
import { requireRole } from "./auth";
import { buildUpdate, findOr404, serialize, serializeDocs } from "./utils";

export const priceListRouter = Router();
priceListRouter.use(requireRole(["admin", "sales"]));

/** מחירון רישיון שנתי ללומדה, לפי מספר עובדים - ערכי התחלה שהועתקו ממונדיי. */
const DEFAULT_LICENSE_PRICES = [
  { name: "בטיחות בעבודה לעובדי משרד", upTo100: "2000", upTo250: "2700 ש\"ח", upTo350: "3050", upTo400: "3200", upTo500: "3,500 ש\"ח", upTo1000: "6200ש\"ח", notes: "הנחת לומדה שניה-10%; לומדת בטיחות לעובדי משרד חינם לרוכש לומדת בטיחות בעבודה" },
  { name: "בטיחות לעובדי מרלו\"ג-מחסן", upTo100: "3000", notes: "הנחת לומדה שניה-10%" },
  { name: "בטיחות בעבודה מורחב", upTo100: "3,000 ש\"ח", upTo250: "4000 ש\"ח", upTo350: "4400", upTo400: "4600", upTo500: "5,000 ש\"ח", upTo1000: "6700ש\"ח", notes: "מחסנים, חומרים מסוכנים, לייזר, קרינה מייננת, מעבדות, עבודה בשטח, עבודה בשדה" },
  { name: "מניעת הטרדה מינית", upTo100: "2200ש\"ח", upTo250: "2700 ש\"ח", upTo350: "2900", upTo400: "3000", upTo500: "3200ש\"ח", upTo1000: "5200ש\"ח", notes: "עד 50 עובדים 10% הנחה; עמותות 5% הנחה; הנחת לומדה שניה-10%" },
  { name: "אבטחת מידע", upTo100: "2200", upTo350: "2400", upTo400: "2450", upTo500: "2,500 ש\"ח", upTo1000: "3200ש\"ח" },
  { name: "קיימות", upTo100: "2000", upTo350: "2950", upTo400: "3150", upTo500: "3500", upTo1000: "6200" },
  { name: "רענון נהיגה", upTo100: "2200ש\"ח", upTo350: "3450", upTo400: "3700", upTo500: "4200ש\"ח", upTo1000: "6200ש\"ח" },
  { name: "רענון מלגזות", upTo100: "2200", upTo350: "2400", upTo400: "2450", upTo500: "2500", upTo1000: "3200ש\"ח" },
  { name: "קרינת לייזר", upTo100: "2200ש\"ח", upTo350: "4100", upTo400: "4450", upTo500: "5200", upTo1000: "6200ש\"ח" },
  { name: "קרינה מייננת", upTo100: "2200ש\"ח", upTo350: "4100", upTo400: "4450", upTo500: "5200ש\"ח", upTo1000: "6200ש\"ח" },
  { name: "קוד אתי /נגישות", upTo100: "1200", upTo350: "1700", upTo400: "1800", upTo500: "2000", upTo1000: "3000", notes: "אם נרכשו עוד לומדות אפשר לתת 10% הנחה" },
];

/** מחירון קובץ להטמעה במערכת LMS של הלקוח - ערכי התחלה שהועתקו ממונדיי. */
const DEFAULT_LMS_PRICES = [
  { name: "בטיחות בעבודה לעובדי משרד", price: "5,000", extraLang: "מחיר לפי שפה ומורכבות" },
  { name: "בטיחות בעבודה מורחב", price: "6,000 (קלוד) / 9,000 (סטורליין)", extraLang: "750 ש\"ח לשפה נוספת", notes: "מחסנים, חומרים מסוכנים, לייזר, קרינה מייננת, מעבדות, עבודה בשטח, עבודה בשדה" },
  { name: "מניעת הטרדה מינית", price: "6,000", extraLang: "רוסית/אנגלית/ערבית/תאילנדית/הינדית/אמהרית - אין תוספת", notes: "להסביר שמקבלים קובץ מקור, לא קובץ עריכה - שינוי עתידי לפי שעת עבודה" },
  { name: "אבטחת מידע", price: "5,000", extraLang: "רוסית, אנגלית 6,000" },
  { name: "קיימות", price: "5,000" },
  { name: "רענון נהיגה", price: "6,000", extraLang: "מחיר לפי שפה ומורכבות" },
  { name: "רענון מלגזות", price: "6,000", extraLang: "רוסית, אנגלית 6,000" },
  { name: "קרינת לייזר", price: "6,000", extraLang: "רוסית, אנגלית 6,000" },
  { name: "קרינה מייננת", price: "6,000", extraLang: "רוסית, אנגלית 6,000" },
];

/** טוען אוסף; אם ריק, זורע אותו מהערכים שלמעלה (פעם ראשונה בלבד) ומחזיר את התוצאה. */
async function loadOrSeed(
  collectionName: string,
  defaults: Record<string, string | undefined>[]
): Promise<admin.firestore.QueryDocumentSnapshot[]> {
  const col = admin.firestore().collection(collectionName);
  const snap = await col.orderBy("order", "asc").get();
  if (!snap.empty) return snap.docs;

  const batch = admin.firestore().batch();
  defaults.forEach((row, i) => {
    const ref = col.doc();
    batch.set(ref, { id: ref.id, order: i, ...row });
  });
  await batch.commit();
  return (await col.orderBy("order", "asc").get()).docs;
}

priceListRouter.get("/license", async (_req, res) => {
  const docs = await loadOrSeed("licensePrices", DEFAULT_LICENSE_PRICES);
  res.json(serializeDocs(docs));
});

priceListRouter.get("/lms", async (_req, res) => {
  const docs = await loadOrSeed("lmsPrices", DEFAULT_LMS_PRICES);
  res.json(serializeDocs(docs));
});

priceListRouter.patch("/license/:id", async (req, res) => {
  const ref = (await findOr404("licensePrices", req.params.id)).ref;
  await ref.update(buildUpdate(req.body ?? {}, []));
  res.json(serialize({ id: ref.id, ...(await ref.get()).data() }));
});

priceListRouter.patch("/lms/:id", async (req, res) => {
  const ref = (await findOr404("lmsPrices", req.params.id)).ref;
  await ref.update(buildUpdate(req.body ?? {}, []));
  res.json(serialize({ id: ref.id, ...(await ref.get()).data() }));
});
