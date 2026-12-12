# Aluma CRM

מערכת ה-CRM/בקאנד העצמאית של אלומה הדרכות — מקור האמת היחיד לניהול לידים,
לקוחות, לומדות ורישיונות, בתכנון להחליף את מונדיי כליל.

מסמך האפיון המלא: https://claude.ai/artifact/DfcpcRtfPLrQZjJ8rk8c7L

## סטטוס

**שלב 0 (הקמה + מיגרציה) — בבנייה.**

- [x] שלד פרויקט Firebase (Cloud Functions + Firestore) ב-TypeScript
- [x] מודל נתונים (`functions/src/types`): לידים, לקוחות, אנשי קשר, לומדות
      (כולל רישיון כשדות באותה ישות), משימות פתיחה, משתמשים, תכתובת, התראות
- [x] `firestore.rules` לפי הרשאות עדי (admin, גישה מלאה) ומורן (sales, גישה
      מוגבלת כמוגדר באפיון)
- [x] סקריפט מיגרציה ממונדיי (`functions/src/migration`), מאומת מול
      המבנה האמיתי של 5 הלוחות (לידים, לקוחות, אנשי קשר, ניהול לומדות,
      משימות לומדות)
- [ ] שלבים 1–6 (CRM בסיסי + דשבורד, Morning, ג'ימייל, אלמנטור, התראות,
      הרשאות+QA+ניתוק ממונדיי) — ממתינים לאישור להתחיל, שלב אחר שלב

**מגבלת סיכון:** הפרויקט הזה עצמאי ומבודד. אין לשתף משאבי Firebase עם
מערכת התגובות הקיימת, ואין לגעת או לשנות שום דבר במערכת Three — המערכת
החדשה רק קוראת ממנה מטא-דאטה (כגון תאריכי רישיון), לעולם לא עריכה.

## הקמה (צעדים שרק עדי יכולה לעשות, דורשים חשבון Google)

1. ליצור פרויקט חדש ב-https://console.firebase.google.com (שם מוצע:
   `aluma-crm`), עם Firestore מופעל (במצב production, לא test — ה-rules
   כאן כבר אוכפים הרשאות).
2. להחליף את `REPLACE_WITH_YOUR_FIREBASE_PROJECT_ID` בקובץ `.firebaserc`
   במזהה הפרויקט שנוצר.
3. להקים Custom Domain לסאב-דומיין נפרד (Hosting → Add custom domain),
   למשל `crm.aluma-training.co.il`.
4. ליצור Service Account key (Project Settings → Service Accounts →
   Generate new private key) עבור הרצת סקריפט המיגרציה מחוץ ל-Cloud
   Functions.
5. `firebase login` + `firebase use <project-id>` במחשב/בסביבה שתפעיל
   את הפריסה.

## הרצת המיגרציה ממונדיי (חד-פעמית)

```bash
cd functions
npm install
export MONDAY_API_TOKEN="<טוקן אישי ממונדיי: Avatar → Admin → API>"
export GOOGLE_APPLICATION_CREDENTIALS="/path/to/service-account.json"
npm run migrate:monday
```

**לפני ההרצה:** שדה `taxId` (ח.פ/מספר עוסק) לא קיים במונדיי ויישאר ריק
אחרי המיגרציה לכל 79 הלקוחות — זה פריט פתוח באפיון, יש להשלים אותו
(ידנית, או בסקריפט השלמה נפרד) לפני שמתחילים התאמה מול 304 הלקוחות
במורנינג.

המיגרציה היא idempotent: היא כותבת ל-Firestore עם מזהה דוקומנט יציב
(`monday-<item-id>`), כך שהרצה חוזרת מעדכנת ולא משכפלת.

## פיתוח

```bash
cd functions
npm install
npm run build        # קומפילציה
npm run serve         # אמולטור מקומי (Functions + Firestore)
npm run deploy         # פריסה בפועל (אחרי firebase use)
```
