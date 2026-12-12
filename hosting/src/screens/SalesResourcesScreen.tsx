import { useState, type ChangeEvent } from "react";
import type { LicensePriceRow, LmsPriceRow } from "../types";
import { Status, emptyToNull, sendJson, useApi } from "./common";

/**
 * עמוד "חומרי עזר" - תוכן שהועתק מתיקיית "מידע עזר למכירה" במונדיי (קישורים,
 * מחירון לומדות, מצגת הסבר), כדי שלא יהיה צורך לחזור למונדיי בשביל חומרי מכירה.
 * מחירי הלומדות נטענים מהשרת וניתנים לעדכון ידני מהממשק.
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

function LicensePriceTable() {
  const rows = useApi<LicensePriceRow[]>("/price-list/license");
  const [editingId, setEditingId] = useState<string | null>(null);

  return (
    <Status state={rows}>
      {(data) => (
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
                <th />
              </tr>
            </thead>
            <tbody>
              {data.map((r) =>
                editingId === r.id ? (
                  <LicensePriceEditRow
                    key={r.id}
                    row={r}
                    onDone={(updated) => {
                      rows.mutate((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
                      setEditingId(null);
                    }}
                    onCancel={() => setEditingId(null)}
                  />
                ) : (
                  <tr key={r.id}>
                    <td>{r.name}</td>
                    <td>{r.upTo100 ?? "-"}</td>
                    <td>{r.upTo250 ?? "-"}</td>
                    <td>{r.upTo350 ?? "-"}</td>
                    <td>{r.upTo400 ?? "-"}</td>
                    <td>{r.upTo500 ?? "-"}</td>
                    <td>{r.upTo1000 ?? "-"}</td>
                    <td className="muted">{r.notes ?? ""}</td>
                    <td>
                      <button type="button" className="secondary" onClick={() => setEditingId(r.id)}>
                        עריכה
                      </button>
                    </td>
                  </tr>
                )
              )}
            </tbody>
          </table>
        </div>
      )}
    </Status>
  );
}

type LicensePriceFields = Omit<LicensePriceRow, "id" | "order" | "name">;

function LicensePriceEditRow({
  row,
  onDone,
  onCancel,
}: {
  row: LicensePriceRow;
  onDone: (updated: LicensePriceRow) => void;
  onCancel: () => void;
}) {
  const [values, setValues] = useState({
    upTo100: row.upTo100 ?? "",
    upTo250: row.upTo250 ?? "",
    upTo350: row.upTo350 ?? "",
    upTo400: row.upTo400 ?? "",
    upTo500: row.upTo500 ?? "",
    upTo1000: row.upTo1000 ?? "",
    notes: row.notes ?? "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (key: keyof typeof values) => (e: ChangeEvent<HTMLInputElement>) => {
    setValues((v) => ({ ...v, [key]: e.target.value }));
  };

  async function onSave() {
    setBusy(true);
    setError(null);
    try {
      const payload: LicensePriceFields = {
        upTo100: emptyToNull(values.upTo100),
        upTo250: emptyToNull(values.upTo250),
        upTo350: emptyToNull(values.upTo350),
        upTo400: emptyToNull(values.upTo400),
        upTo500: emptyToNull(values.upTo500),
        upTo1000: emptyToNull(values.upTo1000),
        notes: emptyToNull(values.notes),
      };
      const updated = await sendJson<LicensePriceRow>(`/price-list/license/${row.id}`, "PATCH", payload);
      onDone(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  return (
    <tr>
      <td>{row.name}</td>
      <td>
        <input value={values.upTo100} onChange={set("upTo100")} className="cell-input" />
      </td>
      <td>
        <input value={values.upTo250} onChange={set("upTo250")} className="cell-input" />
      </td>
      <td>
        <input value={values.upTo350} onChange={set("upTo350")} className="cell-input" />
      </td>
      <td>
        <input value={values.upTo400} onChange={set("upTo400")} className="cell-input" />
      </td>
      <td>
        <input value={values.upTo500} onChange={set("upTo500")} className="cell-input" />
      </td>
      <td>
        <input value={values.upTo1000} onChange={set("upTo1000")} className="cell-input" />
      </td>
      <td>
        <input value={values.notes} onChange={set("notes")} className="cell-input" />
      </td>
      <td className="cell-actions">
        <button type="button" disabled={busy} onClick={onSave}>
          {busy ? "שומר..." : "שמירה"}
        </button>
        <button type="button" className="secondary" disabled={busy} onClick={onCancel}>
          ביטול
        </button>
        {error && <span className="error">{error}</span>}
      </td>
    </tr>
  );
}

function LmsPriceTable() {
  const rows = useApi<LmsPriceRow[]>("/price-list/lms");
  const [editingId, setEditingId] = useState<string | null>(null);

  return (
    <Status state={rows}>
      {(data) => (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>תיאור</th>
                <th>מחיר (ש"ח)</th>
                <th>שפה נוספת</th>
                <th>הערות</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.map((r) =>
                editingId === r.id ? (
                  <LmsPriceEditRow
                    key={r.id}
                    row={r}
                    onDone={(updated) => {
                      rows.mutate((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
                      setEditingId(null);
                    }}
                    onCancel={() => setEditingId(null)}
                  />
                ) : (
                  <tr key={r.id}>
                    <td>{r.name}</td>
                    <td>{r.price}</td>
                    <td className="muted">{r.extraLang ?? ""}</td>
                    <td className="muted">{r.notes ?? ""}</td>
                    <td>
                      <button type="button" className="secondary" onClick={() => setEditingId(r.id)}>
                        עריכה
                      </button>
                    </td>
                  </tr>
                )
              )}
            </tbody>
          </table>
        </div>
      )}
    </Status>
  );
}

function LmsPriceEditRow({
  row,
  onDone,
  onCancel,
}: {
  row: LmsPriceRow;
  onDone: (updated: LmsPriceRow) => void;
  onCancel: () => void;
}) {
  const [values, setValues] = useState({
    price: row.price ?? "",
    extraLang: row.extraLang ?? "",
    notes: row.notes ?? "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (key: keyof typeof values) => (e: ChangeEvent<HTMLInputElement>) => {
    setValues((v) => ({ ...v, [key]: e.target.value }));
  };

  async function onSave() {
    setBusy(true);
    setError(null);
    try {
      const payload = {
        price: values.price.trim(),
        extraLang: emptyToNull(values.extraLang),
        notes: emptyToNull(values.notes),
      };
      const updated = await sendJson<LmsPriceRow>(`/price-list/lms/${row.id}`, "PATCH", payload);
      onDone(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  return (
    <tr>
      <td>{row.name}</td>
      <td>
        <input value={values.price} onChange={set("price")} className="cell-input" />
      </td>
      <td>
        <input value={values.extraLang} onChange={set("extraLang")} className="cell-input" />
      </td>
      <td>
        <input value={values.notes} onChange={set("notes")} className="cell-input" />
      </td>
      <td className="cell-actions">
        <button type="button" disabled={busy} onClick={onSave}>
          {busy ? "שומר..." : "שמירה"}
        </button>
        <button type="button" className="secondary" disabled={busy} onClick={onCancel}>
          ביטול
        </button>
        {error && <span className="error">{error}</span>}
      </td>
    </tr>
  );
}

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
        <LicensePriceTable />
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
        <LmsPriceTable />
      </section>
    </>
  );
}
