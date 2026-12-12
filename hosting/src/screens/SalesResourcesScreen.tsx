/**
 * עמוד "חומרי עזר" - תוכן שהועתק מתיקיית "מידע עזר למכירה" במונדיי (קישורים,
 * מחירון לומדות, מצגת הסבר), כדי שלא יהיה צורך לחזור למונדיי בשביל חומרי מכירה.
 */

const LINKS: { label: string; url: string }[] = [
  { label: "אתר", url: "https://hadrachot.co.il/" },
  { label: "דף נחיתה", url: "https://hadrachot.co.il/lp" },
  { label: "אתר תרגום", url: "https://doclingo.ai/en/translate/free" },
  { label: "הירו של סטורליין", url: "https://community.articulate.com/category/free-downloads" },
  { label: "אתר תמונות", url: "https://www.magnific.com/app" },
  { label: "זמינות עדי", url: "https://calendar.app.google/fqa5CTg4bFDLv3if8" },
  { label: "הצהרת נגישות", url: "https://hadrachot.co.il/נגישות/" },
];

type PriceRow = {
  name: string;
  upTo100?: string;
  upTo250?: string;
  upTo350?: string;
  upTo400?: string;
  upTo500?: string;
  upTo1000?: string;
  notes?: string;
};

const LICENSE_PRICES: PriceRow[] = [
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

type LmsRow = { name: string; price: string; extraLang?: string; notes?: string };
const LMS_PRICES: LmsRow[] = [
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

export function SalesResourcesScreen() {
  return (
    <>
      <section className="card">
        <h2>קישורים</h2>
        <ul className="resource-links">
          {LINKS.map((l) => (
            <li key={l.url}>
              <a href={l.url} target="_blank" rel="noreferrer">
                {l.label}
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section className="card">
        <h2>מצגת הסבר - מערכת ATS</h2>
        <a className="resource-doc-link" href="/resources/aluma-ats-presentation.pdf" target="_blank" rel="noreferrer">
          📄 פתיחת המצגת (PDF)
        </a>
      </section>

      <section className="card">
        <h2>מחירון לומדות - רישיון שנתי כולל מערכת ATS</h2>
        <p className="muted">תיקונים עד 2 סבבים. מעבר לפי שעות עבודה בפועל: 350 ש"ח לשעה (לא כולל מע"מ).</p>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>תיאור</th>
                <th>עד 100</th>
                <th>עד 250</th>
                <th>עד 350</th>
                <th>עד 400</th>
                <th>עד 500</th>
                <th>עד 1000</th>
                <th>הערות</th>
              </tr>
            </thead>
            <tbody>
              {LICENSE_PRICES.map((r) => (
                <tr key={r.name}>
                  <td>{r.name}</td>
                  <td>{r.upTo100 ?? "-"}</td>
                  <td>{r.upTo250 ?? "-"}</td>
                  <td>{r.upTo350 ?? "-"}</td>
                  <td>{r.upTo400 ?? "-"}</td>
                  <td>{r.upTo500 ?? "-"}</td>
                  <td>{r.upTo1000 ?? "-"}</td>
                  <td className="muted">{r.notes ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <h2>מכירה - קובץ להטמעה במערכת LMS של הלקוח</h2>
        <ul className="resource-notes">
          <li>הלקוח מקבל קובץ ניתן להטמעה במערכת ניהול הלמידה שלו (תומכים בכל הפורמטים)</li>
          <li>עלות שעת עבודה לכל שינוי: 350 ש"ח לשעה (לא כולל מע"מ)</li>
          <li>תנאי תשלום: 50% לפני תחילת העבודה, 50% בסיומה</li>
          <li>התאמה מינימלית כמו לוגו ועמוד ראשי - ללא עלות</li>
          <li>שינוי צבעים והתאמה לצבעי הלקוח - תוספת 4,000 ש"ח ללא מע"מ</li>
          <li>לנסות לכוון את הלקוח לשינוי מינימלי</li>
        </ul>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>תיאור</th>
                <th>מחיר (ש"ח)</th>
                <th>שפה נוספת</th>
                <th>הערות</th>
              </tr>
            </thead>
            <tbody>
              {LMS_PRICES.map((r) => (
                <tr key={r.name}>
                  <td>{r.name}</td>
                  <td>{r.price}</td>
                  <td className="muted">{r.extraLang ?? ""}</td>
                  <td className="muted">{r.notes ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
