import { useEffect, useState, type ChangeEvent } from "react";
import type { LicensePriceRow, LmsPriceRow } from "../types";
import { Status, emptyToNull, sendJson, useApi } from "./common";

/** true כשרוחב המסך מתחת לסף הנייד - לעבור בין טבלה למסך רחב לאקורדיון בנייד. */
function useIsMobile(breakpoint = 720): boolean {
  const query = `(max-width: ${breakpoint}px)`;
  const [isMobile, setIsMobile] = useState(() => window.matchMedia(query).matches);

  useEffect(() => {
    const mq = window.matchMedia(query);
    const handler = () => setIsMobile(mq.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, [query]);

  return isMobile;
}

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

const LICENSE_TIERS: { key: keyof LicensePriceFields; label: string }[] = [
  { key: "upTo100", label: "עד 100" },
  { key: "upTo250", label: "עד 250" },
  { key: "upTo350", label: "עד 350" },
  { key: "upTo400", label: "עד 400" },
  { key: "upTo500", label: "עד 500" },
  { key: "upTo1000", label: "עד 1000" },
];

function LicensePriceTable() {
  const rows = useApi<LicensePriceRow[]>("/price-list/license");
  const [editingId, setEditingId] = useState<string | null>(null);
  const isMobile = useIsMobile();

  return (
    <Status state={rows}>
      {(data) => {
        const onDone = (updated: LicensePriceRow) => {
          rows.mutate((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
          setEditingId(null);
        };
        const onCancel = () => setEditingId(null);

        if (isMobile) {
          return (
            <div className="price-accordion">
              {data.map((r) =>
                editingId === r.id ? (
                  <LicensePriceEditRow key={r.id} row={r} layout="stacked" onDone={onDone} onCancel={onCancel} />
                ) : (
                  <details key={r.id} className="price-accordion-item">
                    <summary>{r.name}</summary>
                    <dl className="price-fields">
                      {LICENSE_TIERS.map((t) => (
                        <div key={t.key}>
                          <dt>{t.label}</dt>
                          <dd>{r[t.key] ?? "-"}</dd>
                        </div>
                      ))}
                      <div>
                        <dt>הערות</dt>
                        <dd className="muted">{r.notes ?? ""}</dd>
                      </div>
                    </dl>
                    <button type="button" className="secondary" onClick={() => setEditingId(r.id)}>
                      עריכה
                    </button>
                  </details>
                )
              )}
            </div>
          );
        }

        return (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>תיאור</th>
                  {LICENSE_TIERS.map((t) => (
                    <th key={t.key}>{t.label}</th>
                  ))}
                  <th>הערות</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.map((r) =>
                  editingId === r.id ? (
                    <LicensePriceEditRow key={r.id} row={r} layout="table" onDone={onDone} onCancel={onCancel} />
                  ) : (
                    <tr key={r.id}>
                      <td>{r.name}</td>
                      {LICENSE_TIERS.map((t) => (
                        <td key={t.key}>{r[t.key] ?? "-"}</td>
                      ))}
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
        );
      }}
    </Status>
  );
}

type LicensePriceFields = Omit<LicensePriceRow, "id" | "order" | "name">;

function LicensePriceEditRow({
  row,
  layout,
  onDone,
  onCancel,
}: {
  row: LicensePriceRow;
  layout: "table" | "stacked";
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

  const actions = (
    <>
      <button type="button" disabled={busy} onClick={onSave}>
        {busy ? "שומר..." : "שמירה"}
      </button>
      <button type="button" className="secondary" disabled={busy} onClick={onCancel}>
        ביטול
      </button>
      {error && <span className="error">{error}</span>}
    </>
  );

  if (layout === "stacked") {
    return (
      <div className="price-accordion-item price-accordion-item-editing">
        <strong>{row.name}</strong>
        <div className="price-edit-fields">
          {LICENSE_TIERS.map((t) => (
            <label key={t.key}>
              {t.label}
              <input value={values[t.key]} onChange={set(t.key)} className="cell-input" />
            </label>
          ))}
          <label>
            הערות
            <input value={values.notes} onChange={set("notes")} className="cell-input" />
          </label>
        </div>
        <div className="cell-actions">{actions}</div>
      </div>
    );
  }

  return (
    <tr>
      <td>{row.name}</td>
      {LICENSE_TIERS.map((t) => (
        <td key={t.key}>
          <input value={values[t.key]} onChange={set(t.key)} className="cell-input" />
        </td>
      ))}
      <td>
        <input value={values.notes} onChange={set("notes")} className="cell-input" />
      </td>
      <td className="cell-actions">{actions}</td>
    </tr>
  );
}

function LmsPriceTable() {
  const rows = useApi<LmsPriceRow[]>("/price-list/lms");
  const [editingId, setEditingId] = useState<string | null>(null);
  const isMobile = useIsMobile();

  return (
    <Status state={rows}>
      {(data) => {
        const onDone = (updated: LmsPriceRow) => {
          rows.mutate((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
          setEditingId(null);
        };
        const onCancel = () => setEditingId(null);

        if (isMobile) {
          return (
            <div className="price-accordion">
              {data.map((r) =>
                editingId === r.id ? (
                  <LmsPriceEditRow key={r.id} row={r} layout="stacked" onDone={onDone} onCancel={onCancel} />
                ) : (
                  <details key={r.id} className="price-accordion-item">
                    <summary>{r.name}</summary>
                    <dl className="price-fields">
                      <div>
                        <dt>מחיר (ש"ח)</dt>
                        <dd>{r.price}</dd>
                      </div>
                      <div>
                        <dt>שפה נוספת</dt>
                        <dd className="muted">{r.extraLang ?? ""}</dd>
                      </div>
                      <div>
                        <dt>הערות</dt>
                        <dd className="muted">{r.notes ?? ""}</dd>
                      </div>
                    </dl>
                    <button type="button" className="secondary" onClick={() => setEditingId(r.id)}>
                      עריכה
                    </button>
                  </details>
                )
              )}
            </div>
          );
        }

        return (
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
                    <LmsPriceEditRow key={r.id} row={r} layout="table" onDone={onDone} onCancel={onCancel} />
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
        );
      }}
    </Status>
  );
}

function LmsPriceEditRow({
  row,
  layout,
  onDone,
  onCancel,
}: {
  row: LmsPriceRow;
  layout: "table" | "stacked";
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

  const actions = (
    <>
      <button type="button" disabled={busy} onClick={onSave}>
        {busy ? "שומר..." : "שמירה"}
      </button>
      <button type="button" className="secondary" disabled={busy} onClick={onCancel}>
        ביטול
      </button>
      {error && <span className="error">{error}</span>}
    </>
  );

  if (layout === "stacked") {
    return (
      <div className="price-accordion-item price-accordion-item-editing">
        <strong>{row.name}</strong>
        <div className="price-edit-fields">
          <label>
            מחיר (ש"ח)
            <input value={values.price} onChange={set("price")} className="cell-input" />
          </label>
          <label>
            שפה נוספת
            <input value={values.extraLang} onChange={set("extraLang")} className="cell-input" />
          </label>
          <label>
            הערות
            <input value={values.notes} onChange={set("notes")} className="cell-input" />
          </label>
        </div>
        <div className="cell-actions">{actions}</div>
      </div>
    );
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
      <td className="cell-actions">{actions}</td>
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
