import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { getDownloadURL, ref as storageRef, uploadBytes } from "firebase/storage";
import { apiFetch } from "../api";
import { clearPendingEmailFocus, peekPendingEmailFocus } from "../emailFocus";
import { storage } from "../firebase";
import {
  LEAD_SOURCES,
  LEAD_STATUSES,
  type Client,
  type Lead,
  type LeadFile,
  type LeadNote,
  type LicensePriceRow,
  type GmailStatus,
  type LeadEmail,
  type QuoteDiscountType,
  type QuotePreview,
  type QuoteRecord,
  type QuoteTrack,
} from "../types";
import {
  FormFooter,
  Status,
  dateInputToIso,
  emptyToNull,
  formatDate,
  formatFileSize,
  isoToDateInput,
  phoneToIntl,
  sendJson,
  useApi,
  useSubmit,
  type FormFieldElement,
} from "./common";
import {
  CustomFieldInputs,
  CustomFieldsManager,
  customValuesToPayload,
  useCustomFieldDefs,
  type CustomValues,
} from "./CustomFields";
import { OpenClientHistoryButton } from "./ClientHistory";

function formatDateTime(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return isNaN(d.getTime()) ? "—" : d.toLocaleString("he-IL");
}

const LEAD_STATUS_BADGE: Record<string, string> = {
  "ליד חדש": "badge-neutral",
  "ממתין לפגישה/פולואפ": "badge-warning",
  "נשלחה דוגמא": "badge-teal",
  "נשלחה הצעת מחיר": "badge-purple",
  "הומר ללקוח קבוע": "badge-success",
  "קר / לא רלוונטי": "badge-danger",
};

function LeadStatusBadge({ status }: { status: string }) {
  return <span className={`badge ${LEAD_STATUS_BADGE[status] ?? "badge-neutral"}`}>{status}</span>;
}

function IconPhoneCall() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z" />
    </svg>
  );
}

function IconSms() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M4 5h16v11H8l-4 4V5Z" />
      <path d="M8 10h8" />
    </svg>
  );
}

/** פעמון סטנדרטי וסימטרי (צורת Material notifications) - לא נוטה לצד, ברור בכל גודל. */
function IconBell() {
  return (
    <svg width="16" height="16" viewBox="0 -960 960 960" fill="currentColor">
      <path d="M160-200v-80h80v-280q0-83 50-147.5T420-798v-22q0-25 17.5-42.5T480-880q25 0 42.5 17.5T540-820v22q80 20 130 84.5T720-560v280h80v80H160Zm320-300Zm0 420q-33 0-56.5-23.5T400-160h160q0 33-23.5 56.5T480-80Z" />
    </svg>
  );
}

function IconWhatsapp() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M4 20l1.3-3.8A8 8 0 1 1 8.5 19L4 20Z" />
      <path d="M9 9.5c0 3 2.5 5.5 5.5 5.5" />
    </svg>
  );
}

/** שלושה קישורי פעולה מהירה על מספר טלפון: שיחה, SMS, ווצאפ. */
function ContactActions({ phone }: { phone: string }) {
  return (
    <span className="contact-actions" onClick={(e) => e.stopPropagation()}>
      <a className="contact-action call" href={`tel:${phone}`} title="התקשרות" aria-label="התקשרות">
        <IconPhoneCall />
      </a>
      <a className="contact-action sms" href={`sms:${phone}`} title="SMS" aria-label="SMS">
        <IconSms />
      </a>
      <a
        className="contact-action whatsapp"
        href={`https://wa.me/${phoneToIntl(phone)}`}
        target="_blank"
        rel="noreferrer"
        title="ווצאפ"
        aria-label="ווצאפ"
      >
        <IconWhatsapp />
      </a>
    </span>
  );
}

/** האם תאריך הפולואפ חלף (overdue) או שהיום בדיוק (today) - לצביעת השורה ברשימה. */
function followUpUrgency(iso?: string | null): "overdue" | "today" | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  if (due.getTime() < today.getTime()) return "overdue";
  if (due.getTime() === today.getTime()) return "today";
  return null;
}

const REMINDER_PRESETS: { label: string; days: number }[] = [
  { label: "מחר", days: 1 },
  { label: "עוד שבוע", days: 7 },
  { label: "עוד שבועיים", days: 14 },
];

function presetDateIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, "0");
  return dateInputToIso(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`)!;
}

/** הגדרת תזכורת (פולואפ) מהירה על ליד, ישירות מהרשימה - בלי לפתוח את הטופס המלא. */
function ReminderQuickSet({
  lead,
  onSet,
}: {
  lead: Lead;
  onSet: (followUpDate: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const wrapRef = useRef<HTMLSpanElement>(null);

  async function apply(followUpDate: string | null) {
    setBusy(true);
    try {
      await sendJson<Lead>(`/leads/${lead.id}`, "PATCH", { followUpDate });
      onSet(followUpDate);
      setOpen(false);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  const urgency = followUpUrgency(lead.followUpDate);

  return (
    <span ref={wrapRef} className="reminder-quick" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        className={"contact-action reminder" + (urgency ? ` reminder-${urgency}` : "")}
        title={lead.followUpDate ? `תזכורת: ${formatDate(lead.followUpDate)}` : "הגדרת תזכורת"}
        aria-label="הגדרת תזכורת"
        onClick={() => setOpen((v) => !v)}
      >
        <IconBell />
      </button>
      {open && (
        <div className="reminder-menu">
          {REMINDER_PRESETS.map((p) => (
            <button key={p.label} type="button" disabled={busy} onClick={() => apply(presetDateIso(p.days))}>
              {p.label}
            </button>
          ))}
          <label className="reminder-menu-date">
            תאריך אחר
            <input
              type="date"
              disabled={busy}
              defaultValue={isoToDateInput(lead.followUpDate)}
              onChange={(e) => e.target.value && apply(dateInputToIso(e.target.value))}
            />
          </label>
          {lead.followUpDate && (
            <button type="button" className="danger" disabled={busy} onClick={() => apply(null)}>
              ביטול תזכורת
            </button>
          )}
        </div>
      )}
    </span>
  );
}

/** לידים: רשימה עם סינון לפי סטטוס, ומסך יצירה/עריכה. */
export function LeadsScreen({
  openLead,
  onLeadOpened,
  startNew,
  onStartNewHandled,
  presetStatus,
}: {
  openLead?: Lead | null;
  onLeadOpened?: () => void;
  startNew?: boolean;
  onStartNewHandled?: () => void;
  /** סטטוס לסינון ראשוני, למשל כשפותחים מכרטיס "לידים חדשים החודש". */
  presetStatus?: string | null;
} = {}) {
  const [filter, setFilter] = useState(presetStatus ?? "");
  const [editing, setEditing] = useState<Lead | "new" | null>(null);

  useEffect(() => {
    if (openLead) {
      setEditing(openLead);
      onLeadOpened?.();
    }
  }, [openLead, onLeadOpened]);

  useEffect(() => {
    if (startNew) {
      setEditing("new");
      onStartNewHandled?.();
    }
  }, [startNew, onStartNewHandled]);

  if (editing) {
    return (
      <LeadForm
        lead={editing === "new" ? undefined : editing}
        onSaved={() => setEditing(null)}
        onCancel={() => setEditing(null)}
        onDeleted={() => setEditing(null)}
      />
    );
  }

  return (
    <section className="card">
      <div className="section-head">
        <h2>לידים</h2>
        <div className="toolbar">
          <label className="filter">
            סטטוס
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">הכול</option>
              {LEAD_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      <LeadTable filter={filter} onOpen={(lead) => setEditing(lead)} />
    </section>
  );
}

function LeadTable({
  filter,
  onOpen,
}: {
  filter: string;
  onOpen: (lead: Lead) => void;
}) {
  const leads = useApi<Lead[]>(filter ? `/leads?status=${encodeURIComponent(filter)}` : "/leads");

  function onReminderSet(leadId: string, followUpDate: string | null) {
    leads.mutate((rows) => rows.map((r) => (r.id === leadId ? { ...r, followUpDate } : r)));
  }

  return (
    <Status state={leads}>
      {(allRows) => {
        const rows = allRows;
        if (rows.length === 0) {
          return <p className="muted">אין לידים להצגה.</p>;
        }
        if (filter) {
          return <LeadStatusGroupTable rows={rows} onOpen={onOpen} onReminderSet={onReminderSet} />;
        }
        // לידים שהומרו ללקוח לא מוצגים ברשימה הרגילה - אפשר לראות אותם עם סינון סטטוס מפורש.
        const visibleStatuses = LEAD_STATUSES.filter((s) => s !== "הומר ללקוח קבוע");
        const groups: { status: string; rows: Lead[] }[] = visibleStatuses.map((status) => ({
          status,
          rows: rows.filter((l) => l.status === status),
        })).filter((g) => g.rows.length > 0);
        const otherRows = rows.filter((l) => !(LEAD_STATUSES as readonly string[]).includes(l.status));
        if (otherRows.length > 0) groups.push({ status: "אחר", rows: otherRows });
        if (groups.length === 0) {
          return (
            <p className="muted">
              אין לידים פתוחים להצגה. לידים שהומרו ללקוח מוצגים בסינון סטטוס "הומר ללקוח קבוע".
            </p>
          );
        }
        return (
          <div className="lead-groups">
            {groups.map((g) => (
              <details key={g.status} className="lead-group">
                <summary>
                  <span className="lead-group-title">
                    <LeadStatusBadge status={g.status} />
                    <span className="lead-group-count">{g.rows.length}</span>
                  </span>
                </summary>
                <LeadStatusGroupTable rows={g.rows} onOpen={onOpen} onReminderSet={onReminderSet} />
              </details>
            ))}
          </div>
        );
      }}
    </Status>
  );
}

function LeadStatusGroupTable({
  rows,
  onOpen,
  onReminderSet,
}: {
  rows: Lead[];
  onOpen: (lead: Lead) => void;
  onReminderSet: (leadId: string, followUpDate: string | null) => void;
}) {
  return (
    <table className="leads-table">
      <thead>
        <tr>
          <th>שם החברה</th>
          <th className="hide-on-mobile">איש קשר</th>
          <th className="hide-on-mobile">טלפון</th>
          <th className="hide-on-mobile">אימייל</th>
          <th className="hide-on-mobile">מקור</th>
          <th className="hide-on-mobile">סטטוס</th>
          <th className="hide-on-mobile">פולואפ</th>
          <th className="hide-on-mobile">נוצר בתאריך</th>
          <th>פעולות</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((l) => (
          <tr key={l.id} className="row-link" onClick={() => onOpen(l)}>
            <td className="lead-name-cell">
              {l.companyName}
              <span className="task-name-sub">
                {(l.contactName ?? "—") + (l.phone ? " · " + l.phone : "")}
                <LeadStatusBadge status={l.status} />
              </span>
            </td>
            <td className="hide-on-mobile">{l.contactName ?? "—"}</td>
            <td dir="ltr" className="hide-on-mobile">{l.phone ?? "—"}</td>
            <td dir="ltr" className="hide-on-mobile">{l.email ?? "—"}</td>
            <td className="hide-on-mobile">{l.source}</td>
            <td className="hide-on-mobile">
              <LeadStatusBadge status={l.status} />
            </td>
            <td className={"hide-on-mobile" + (followUpUrgency(l.followUpDate) ? ` followup-${followUpUrgency(l.followUpDate)}` : "")}>
              {formatDate(l.followUpDate)}
            </td>
            <td className="hide-on-mobile">{formatDate(l.createdAt)}</td>
            <td>
              {l.phone && <ContactActions phone={l.phone} />}
              <ReminderQuickSet lead={l} onSet={(followUpDate) => onReminderSet(l.id, followUpDate)} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

type LeadValues = {
  companyName: string;
  taxId: string;
  contactName: string;
  phone: string;
  email: string;
  source: string;
  status: string;
  followUpDate: string;
  interestedLomdaType: string;
};

/** טופס ליד: יצירה (ללא lead) או עריכה. */
function LeadForm({
  lead,
  onSaved,
  onCancel,
  onDeleted,
}: {
  lead?: Lead;
  onSaved: () => void;
  onCancel: () => void;
  onDeleted: () => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [convertedClientId, setConvertedClientId] = useState<string | null | undefined>(
    lead?.convertedToClientId
  );
  const [convertedClientName, setConvertedClientName] = useState<string | null>(null);
  const [converting, setConverting] = useState(false);
  const [values, setValues] = useState<LeadValues>({
    companyName: lead?.companyName ?? "",
    taxId: lead?.taxId ?? "",
    contactName: lead?.contactName ?? "",
    phone: lead?.phone ?? "",
    email: lead?.email ?? "",
    source: lead?.source ?? "",
    status: lead?.status ?? "",
    followUpDate: isoToDateInput(lead?.followUpDate),
    interestedLomdaType: lead?.interestedLomdaType ?? "",
  });
  const save = useSubmit();
  const defs = useCustomFieldDefs("leads");
  const [custom, setCustom] = useState<CustomValues>(() => ({ ...(lead?.customFields ?? {}) }));

  const set = (key: keyof LeadValues) => (e: ChangeEvent<FormFieldElement>) => {
    const value = e.target.value;
    setValues((v) => ({ ...v, [key]: value }));
  };

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const payload = {
      companyName: values.companyName.trim(),
      taxId: values.taxId.trim(),
      contactName: emptyToNull(values.contactName),
      phone: emptyToNull(values.phone),
      email: emptyToNull(values.email),
      source: values.source,
      status: values.status,
      followUpDate: dateInputToIso(values.followUpDate),
      interestedLomdaType: emptyToNull(values.interestedLomdaType),
      customFields: customValuesToPayload(custom),
    };
    save.submit(async () => {
      if (lead) await sendJson<Lead>(`/leads/${lead.id}`, "PATCH", payload);
      else await sendJson<Lead>("/leads", "POST", payload);
      onSaved();
    });
  }

  function onDelete() {
    if (!lead) return;
    if (!window.confirm(`למחוק לצמיתות את הליד "${lead.companyName}"?`)) return;
    setDeleting(true);
    setDeleteError(null);
    apiFetch(`/leads/${lead.id}`, { method: "DELETE" })
      .then(() => onDeleted())
      .catch((err: unknown) => {
        setDeleting(false);
        setDeleteError(err instanceof Error ? err.message : String(err));
      });
  }

  return (
    <>
    <section className="card">
      <div className="section-head">
        <h2>{lead ? "עריכת ליד" : "ליד חדש"}</h2>
      </div>
      {lead && (
        <div className="lead-actions">
          <button type="button" className="danger lead-action-btn" onClick={onDelete} disabled={deleting}>
            {deleting ? "מוחק..." : "מחיקת ליד"}
          </button>
          {!convertedClientId && !converting && (
            <button type="button" className="btn-cta-green lead-action-btn" onClick={() => setConverting(true)}>
              ✓ המר ללקוח
            </button>
          )}
        </div>
      )}
      {deleteError && (
        <p className="error" role="alert">
          שגיאה במחיקה: {deleteError}
        </p>
      )}
      {convertedClientId && convertedClientName && (
        <p className="success">
          הליד הומר ללקוח "{convertedClientName}" - אפשר למצוא אותו בלשונית "לקוחות".
        </p>
      )}
      {convertedClientId && <OpenClientHistoryButton clientId={convertedClientId} label="היסטוריית הלקוח" />}
      {lead && converting && !convertedClientId && (
        <ConvertToClientForm
          lead={lead}
          onConverted={(client) => {
            setConvertedClientId(client.id);
            setConvertedClientName(client.name);
            setConverting(false);
            setValues((v) => ({ ...v, status: "הומר ללקוח קבוע" }));
          }}
          onCancel={() => setConverting(false)}
        />
      )}
      <form className="form-grid" onSubmit={onSubmit}>
        <label>
          שם החברה *
          <input value={values.companyName} onChange={set("companyName")} required />
        </label>
        <label>
          ח.פ / מספר עוסק *
          <input dir="ltr" value={values.taxId} onChange={set("taxId")} required />
        </label>
        <label>
          איש קשר
          <input value={values.contactName} onChange={set("contactName")} />
        </label>
        <label>
          טלפון
          <span className="field-with-actions">
            <input type="tel" dir="ltr" value={values.phone} onChange={set("phone")} />
            {lead?.phone && <ContactActions phone={lead.phone} />}
          </span>
        </label>
        <label>
          אימייל
          <input type="email" dir="ltr" value={values.email} onChange={set("email")} />
        </label>
        <label>
          מקור *
          <select value={values.source} onChange={set("source")} required>
            <option value="">בחירה...</option>
            {LEAD_SOURCES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label>
          סטטוס *
          <select value={values.status} onChange={set("status")} required>
            <option value="">בחירה...</option>
            {LEAD_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label>
          תאריך פולואפ
          <input type="date" value={values.followUpDate} onChange={set("followUpDate")} />
        </label>
        <label>
          סוג לומדה מבוקש
          <input value={values.interestedLomdaType} onChange={set("interestedLomdaType")} />
        </label>
        <CustomFieldInputs defs={defs.data ?? []} values={custom} onChange={setCustom} />
        <FormFooter busy={save.busy} error={save.error} saved={save.saved} onCancel={onCancel} />
      </form>
      <CustomFieldsManager entity="leads" defs={defs.data ?? []} onChanged={defs.reload} />
    </section>
    {lead && <LeadNotesSection leadId={lead.id} />}
    {lead && <LeadQuoteCard lead={lead} />}
    {lead && <LeadFiles leadId={lead.id} />}
    {lead && <LeadEmailsSection leadId={lead.id} />}
    </>
  );
}

type QuoteRow = { id: string; name: string; track: QuoteTrack };

const TRACK_LABEL: Record<QuoteTrack, string> = {
  license: "רישיון שנתי כולל ATS",
  purchase: "רכישה (קובץ ל-LMS)",
};

/** הצעת מחיר ללידל: בחירת לומדות מהמחירון, מספר עובדים, חישוב מהמחירון והפקה במורנינג. */
function LeadQuoteCard({ lead }: { lead: Lead }) {
  const licensePrices = useApi<LicensePriceRow[]>("/price-list/license");
  const [employees, setEmployees] = useState("");
  const [rows, setRows] = useState<QuoteRow[]>([{ id: crypto.randomUUID(), name: "", track: "license" }]);
  const [discountType, setDiscountType] = useState<QuoteDiscountType | "">("");
  const [discountValue, setDiscountValue] = useState("");
  const [footer, setFooter] = useState("");
  const [preview, setPreview] = useState<QuotePreview | null>(null);
  const [issued, setIssued] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const savedQuotes = useApi<QuoteRecord[]>(`/quotes/lead/${lead.id}`);

  useEffect(() => {
    setPreview(null);
    setIssued(null);
  }, [employees, rows, discountType, discountValue, footer]);

  async function syncFromMorning() {
    setBusy(true);
    setError(null);
    setSyncMsg(null);
    try {
      const r = await sendJson<{ found: number; added: number }>(`/quotes/lead/${lead.id}/sync`, "POST", {});
      setSyncMsg(`נמצאו ${r.found} הצעות במורנינג, נוספו ${r.added} חדשות.`);
      savedQuotes.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const updateRow = (id: string, patch: Partial<QuoteRow>) =>
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  function payload() {
    const amount = Number(discountValue);
    return {
      employees: Number(employees),
      items: rows.filter((r) => r.name).map((r) => ({ name: r.name, track: r.track })),
      discount: discountType && amount > 0 ? { type: discountType, amount } : null,
      footer: footer.trim(),
    };
  }

  async function calculate() {
    setBusy(true);
    setError(null);
    try {
      setPreview(await sendJson<QuotePreview>("/quotes/preview", "POST", payload()));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function issue() {
    setBusy(true);
    setError(null);
    try {
      const doc = await sendJson<{ number: number }>("/quotes/issue", "POST", { ...payload(), leadId: lead.id });
      setIssued(doc.number);
      savedQuotes.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <div className="section-head">
        <h2>הצעות מחיר</h2>
        <div className="toolbar">
          <button type="button" className="secondary" onClick={syncFromMorning} disabled={busy}>
            שליפה ממורנינג
          </button>
        </div>
      </div>
      {syncMsg && <p className="success">{syncMsg}</p>}
      {savedQuotes.data && savedQuotes.data.length === 0 && <p>אין הצעות שמורות לליד זה.</p>}
      {savedQuotes.data && savedQuotes.data.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>מספר</th>
              <th>תאריך</th>
              <th>לפני מע"מ</th>
              <th>מקור</th>
              <th>קובץ</th>
            </tr>
          </thead>
          <tbody>
            {savedQuotes.data.map((q) => (
              <tr key={q.id}>
                <td>#{q.number}</td>
                <td>{q.documentDate ?? ""}</td>
                <td>{q.total !== null ? `${q.total.toLocaleString("he-IL")} ש"ח` : ""}</td>
                <td>{q.source === "crm" ? "נוצרה במערכת" : "נשלפה ממורנינג"}</td>
                <td>
                  {q.url ? (
                    <a href={q.url} target="_blank" rel="noreferrer">
                      פתיחה
                    </a>
                  ) : (
                    ""
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <h3>הפקת הצעה חדשה</h3>
      <div className="form-grid">
        <label>
          מספר עובדים
          <input type="number" min={1} value={employees} onChange={(e) => setEmployees(e.target.value)} />
        </label>
      </div>
      {rows.map((r) => (
        <div key={r.id} className="toolbar">
          <label className="filter">
            לומדה
            <select value={r.name} onChange={(e) => updateRow(r.id, { name: e.target.value })}>
              <option value="">בחירה...</option>
              {(licensePrices.data ?? []).map((p) => (
                <option key={p.id} value={p.name}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="filter">
            מסלול
            <select value={r.track} onChange={(e) => updateRow(r.id, { track: e.target.value as QuoteTrack })}>
              <option value="license">{TRACK_LABEL.license}</option>
              <option value="purchase">{TRACK_LABEL.purchase}</option>
            </select>
          </label>
          {rows.length > 1 && (
            <button type="button" className="secondary" onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))}>
              הסרה
            </button>
          )}
        </div>
      ))}
      <div className="form-grid">
        <label>
          הנחה
          <select value={discountType} onChange={(e) => setDiscountType(e.target.value as QuoteDiscountType | "")}>
            <option value="">ללא הנחה</option>
            <option value="percentage">אחוזים (%)</option>
            <option value="sum">סכום קבוע (ש"ח)</option>
          </select>
        </label>
        {discountType && (
          <label>
            {discountType === "percentage" ? "אחוז הנחה" : "סכום הנחה (ש\"ח, לפני מע\"מ)"}
            <input
              type="number"
              min={0}
              max={discountType === "percentage" ? 100 : undefined}
              value={discountValue}
              onChange={(e) => setDiscountValue(e.target.value)}
            />
          </label>
        )}
        <label>
          טקסט קטן בתחתית ההצעה (אופציונלי)
          <textarea rows={2} value={footer} onChange={(e) => setFooter(e.target.value)} />
        </label>
      </div>
      <div className="toolbar">
        <button type="button" className="secondary" onClick={() => setRows((rs) => [...rs, { id: crypto.randomUUID(), name: "", track: "license" }])}>
          הוספת לומדה
        </button>
        <button type="button" onClick={calculate} disabled={busy || !employees || rows.every((r) => !r.name)}>
          {busy ? "מחשב..." : "חישוב מחיר"}
        </button>
      </div>

      {error && (
        <p className="error" role="alert">
          שגיאה: {error}
        </p>
      )}

      {preview && (
        <>
          <table>
            <thead>
              <tr>
                <th>לומדה</th>
                <th>מסלול</th>
                <th>מחיר מחירון</th>
                <th>מחיר בהצעה</th>
              </tr>
            </thead>
            <tbody>
              {preview.lines.map((l, i) => (
                <tr key={i}>
                  <td>{l.name}</td>
                  <td>
                    {TRACK_LABEL[l.track]}
                    {l.tierLabel ? ` · ${l.tierLabel} עובדים` : ""}
                  </td>
                  <td>{l.listPrice.toLocaleString("he-IL")} ש"ח</td>
                  <td>
                    {l.price.toLocaleString("he-IL")} ש"ח{l.discounted ? " (הנחת לומדה שנייה)" : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            סה"כ לפני הנחה: {preview.total.toLocaleString("he-IL")} ש"ח
          </p>
          {preview.discount && preview.discountAmount > 0 && (
            <p>
              הנחה ({preview.discount.type === "percentage" ? `${preview.discount.amount}%` : "סכום קבוע"}):{" "}
              -{preview.discountAmount.toLocaleString("he-IL")} ש"ח
            </p>
          )}
          <p>
            <strong>סה"כ לפני מע"מ: {preview.totalAfterDiscount.toLocaleString("he-IL")} ש"ח</strong>
          </p>
          {footer.trim() && (
            <p style={{ fontSize: "0.8em", color: "#666" }}>{footer.trim()}</p>
          )}
          {issued === null ? (
            <button type="button" onClick={issue} disabled={busy}>
              {busy ? "מפיק..." : "הפקת הצעת מחיר במורנינג"}
            </button>
          ) : (
            <p className="success">הצעת המחיר #{issued} נוצרה במורנינג.</p>
          )}
        </>
      )}
    </section>
  );
}

/** קבצי הליד (למשל הצעת מחיר), מועלים ישירות ל-Firebase Storage ומתועדים ב-API. */
function LeadFiles({ leadId }: { leadId: string }) {
  const files = useApi<LeadFile[]>(`/leads/${leadId}/files`);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const path = `leads/${leadId}/files/${crypto.randomUUID()}-${file.name}`;
      await uploadBytes(storageRef(storage, path), file, { contentType: file.type || undefined });
      await sendJson<LeadFile>(`/leads/${leadId}/files`, "POST", {
        name: file.name,
        storagePath: path,
        contentType: file.type,
        size: file.size,
      });
      files.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setUploading(false);
    }
  }

  async function onDownload(f: LeadFile) {
    setError(null);
    try {
      const url = await getDownloadURL(storageRef(storage, f.storagePath));
      window.open(url, "_blank");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function onDelete(f: LeadFile) {
    if (!window.confirm(`למחוק את הקובץ "${f.name}"?`)) return;
    setError(null);
    try {
      await apiFetch(`/leads/${leadId}/files/${f.id}`, { method: "DELETE" });
      files.mutate((rows) => rows.filter((r) => r.id !== f.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <section className="card">
      <h2>קבצים</h2>
      <label className="secondary file-upload-btn">
        {uploading ? "מעלה..." : "העלאת קובץ (למשל הצעת מחיר)"}
        <input type="file" onChange={onUpload} disabled={uploading} hidden />
      </label>
      {error && <p className="error" role="alert">שגיאה: {error}</p>}
      <Status state={files}>
        {(rows) =>
          rows.length === 0 ? (
            <p className="muted">אין קבצים לליד זה.</p>
          ) : (
            <ul className="file-list">
              {rows.map((f) => (
                <li key={f.id} className="file-item">
                  <button type="button" className="file-link" onClick={() => onDownload(f)}>
                    📄 {f.name}
                  </button>
                  <span className="muted file-meta">
                    {formatFileSize(f.size)} · {formatDate(f.createdAt)}
                    {f.authorName ? ` · ${f.authorName}` : ""}
                  </span>
                  <button type="button" className="danger file-delete" onClick={() => onDelete(f)}>
                    מחיקה
                  </button>
                </li>
              ))}
            </ul>
          )
        }
      </Status>
    </section>
  );
}

/** מיילים של הליד מ-Gmail. כל משתמש מחבר את החשבון שלו; הסנכרון שולף מיילים שמזכירים את כתובת הליד. */
function LeadEmailsSection({ leadId }: { leadId: string }) {
  const emails = useApi<LeadEmail[]>(`/leads/${leadId}/emails`);
  // מייל שנפתח מהתראה: מגללים אליו ומדגישים אותו פעם אחת
  const [focusId] = useState<string | null>(() => peekPendingEmailFocus());
  const [highlightId, setHighlightId] = useState<string | null>(null);
  // ברירת מחדל: מציגים רק את המייל האחרון, והיסטוריה מלאה נפתחת בכפתור. מהתראה - מציגים הכול כדי שהמייל יימצא.
  const [showAll, setShowAll] = useState<boolean>(() => peekPendingEmailFocus() !== null);
  const shownEmails = emails.data ? (showAll ? emails.data : emails.data.slice(0, 1)) : [];
  const [tag, setTag] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [replyingId, setReplyingId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [replyBusy, setReplyBusy] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualBusy, setManualBusy] = useState(false);
  const [manual, setManual] = useState({
    direction: "received" as "sent" | "received",
    from: "",
    to: "",
    subject: "",
    date: "",
    snippet: "",
  });
  const gmail = useApi<GmailStatus>("/gmail/status");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function connect() {
    setError(null);
    try {
      const r = await apiFetch<{ url: string }>("/gmail/connect");
      window.location.href = r.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function syncNow() {
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      const r = await sendJson<{ scanned: number; saved: number }>("/gmail/sync", "POST", {});
      setMsg(`נסרקו ${r.scanned} מיילים, נשמרו ${r.saved} מיילים לליד.`);
      emails.reload();
      gmail.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    if (!window.confirm("לנתק את חשבון ה-Gmail שלך מהמערכת?")) return;
    setError(null);
    try {
      await apiFetch("/gmail/disconnect", { method: "DELETE" });
      gmail.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function saveManual(e: FormEvent) {
    e.preventDefault();
    setManualBusy(true);
    setError(null);
    try {
      await sendJson<LeadEmail>(`/leads/${leadId}/emails`, "POST", {
        direction: manual.direction,
        from: manual.from.trim(),
        to: manual.to.trim(),
        subject: manual.subject.trim(),
        snippet: manual.snippet.trim(),
        date: manual.date ? new Date(manual.date).toISOString() : undefined,
      });
      setManual({ direction: "received", from: "", to: "", subject: "", date: "", snippet: "" });
      setManualOpen(false);
      emails.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setManualBusy(false);
    }
  }

  async function removeManual(id: string) {
    if (!window.confirm("למחוק את המייל שהוזן ידנית?")) return;
    setError(null);
    try {
      await apiFetch(`/leads/${leadId}/emails/${id}`, { method: "DELETE" });
      emails.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  useEffect(() => {
    if (!focusId || !emails.data) return;
    const el = document.getElementById(`lead-email-${focusId}`);
    clearPendingEmailFocus();
    if (!el) return;
    setHighlightId(focusId);
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    const timer = setTimeout(() => setHighlightId(null), 3000);
    return () => clearTimeout(timer);
  }, [focusId, emails.data]);

  useEffect(() => {
    apiFetch<{ tag: string }>(`/leads/${leadId}/email-tag`, { method: "POST" })
      .then((r) => setTag(r.tag))
      .catch(() => setTag(null));
  }, [leadId]);

  async function sendReplyTo(m: LeadEmail) {
    const to = m.direction === "sent" ? m.to : m.from;
    if (!window.confirm(`לשלוח את התשובה ל-${to}?`)) return;
    setReplyBusy(true);
    setError(null);
    try {
      await sendJson("/gmail/reply", "POST", { leadId, emailId: m.id, body: replyText.trim() });
      setReplyingId(null);
      setReplyText("");
      setMsg("התשובה נשלחה.");
      emails.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setReplyBusy(false);
    }
  }

  const status = gmail.data;
  const tagAddress =
    status?.connected && status.email && tag
      ? `${status.email.split("@")[0]}+${tag}@${status.email.split("@")[1]}`
      : null;

  async function copyTagAddress() {
    if (!tagAddress) return;
    await navigator.clipboard.writeText(tagAddress).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <section className="card">
      <h2>מיילים</h2>
      {status && !status.connected && (
        <div className="toolbar">
          <p>חשבון ה-Gmail שלך לא מחובר למערכת.</p>
          <button type="button" onClick={connect}>
            חיבור חשבון Gmail
          </button>
        </div>
      )}
      {status?.connected && (
        <div className="toolbar">
          <p>
            מחובר: <span dir="ltr">{status.email}</span>
            {status.lastSyncAt ? ` · סנכרון אחרון: ${new Date(status.lastSyncAt).toLocaleString("he-IL")}` : ""}
          </p>
          <button type="button" onClick={syncNow} disabled={busy}>
            {busy ? "מסנכרן..." : "סנכרון עכשיו"}
          </button>
          <button type="button" className="secondary" onClick={disconnect}>
            ניתוק
          </button>
        </div>
      )}
      {status?.connected && !status.canSend && (
        <div className="toolbar">
          <p>כדי לשלוח תשובות מהמערכת צריך לאשר מחדש את חשבון Gmail.</p>
          <button type="button" onClick={connect}>
            חיבור מחדש
          </button>
        </div>
      )}
      {status?.lastError && <p className="error">{status.lastError}</p>}
      {tagAddress && (
        <div style={{ margin: "0.75rem 0", padding: "0.75rem", background: "#f5f9f7", borderRadius: 10 }}>
          <p style={{ margin: "0 0 0.4rem", fontSize: "0.9em" }}>
            מייל שתשלח או תקבל ותוסיף אליו את הכתובת הבאה ב-BCC או CC יישמר אוטומטית בליד הזה:
          </p>
          <div dir="ltr" style={{ fontFamily: "monospace", fontSize: "0.85em", overflowWrap: "anywhere" }}>
            {tagAddress}
          </div>
          <button type="button" className="secondary" onClick={copyTagAddress} style={{ marginTop: "0.5rem" }}>
            {copied ? "הועתק" : "העתקת הכתובת"}
          </button>
        </div>
      )}
      {msg && <p className="success">{msg}</p>}
      {error && (
        <p className="error" role="alert">
          שגיאה: {error}
        </p>
      )}
      <div className="toolbar">
        <button type="button" className="secondary" onClick={() => setManualOpen((o) => !o)}>
          {manualOpen ? "סגירת הוספה ידנית" : "הוספת מייל ידנית"}
        </button>
      </div>
      {manualOpen && (
        <form className="form-grid" onSubmit={saveManual}>
          <label>
            כיוון
            <select
              value={manual.direction}
              onChange={(e) => setManual((m) => ({ ...m, direction: e.target.value as "sent" | "received" }))}
            >
              <option value="received">התקבל</option>
              <option value="sent">נשלח</option>
            </select>
          </label>
          <label>
            תאריך ושעה
            <input type="datetime-local" dir="ltr" value={manual.date} onChange={(e) => setManual((m) => ({ ...m, date: e.target.value }))} />
          </label>
          <label>
            מאת
            <input dir="ltr" value={manual.from} onChange={(e) => setManual((m) => ({ ...m, from: e.target.value }))} />
          </label>
          <label>
            אל
            <input dir="ltr" value={manual.to} onChange={(e) => setManual((m) => ({ ...m, to: e.target.value }))} />
          </label>
          <label>
            נושא
            <input value={manual.subject} onChange={(e) => setManual((m) => ({ ...m, subject: e.target.value }))} />
          </label>
          <label>
            תוכן / תקציר
            <textarea rows={3} value={manual.snippet} onChange={(e) => setManual((m) => ({ ...m, snippet: e.target.value }))} />
          </label>
          <div className="toolbar">
            <button type="submit" disabled={manualBusy || (!manual.subject.trim() && !manual.snippet.trim())}>
              {manualBusy ? "שומר..." : "שמירת המייל"}
            </button>
          </div>
        </form>
      )}
      {emails.data && emails.data.length === 0 && <p>אין מיילים שמורים לליד הזה.</p>}
      {emails.data && emails.data.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {shownEmails.map((m) => (
            <div
              key={m.id}
              id={`lead-email-${m.id}`}
              style={{
                border: highlightId === m.id ? "2px solid #2e7d5b" : "1px solid #e3e8e6",
                background: highlightId === m.id ? "#eef8f2" : undefined,
                transition: "background 0.3s",
                borderRadius: 10,
                padding: "10px 12px",
                minWidth: 0,
                overflowWrap: "anywhere",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: "0.85em", color: "#666" }}>
                <span>{m.date ? new Date(m.date).toLocaleString("he-IL") : ""}</span>
                <span>{m.direction === "sent" ? "נשלח" : "התקבל"}</span>
              </div>
              <div style={{ fontWeight: 600, marginTop: 4 }}>{m.subject || "(ללא נושא)"}</div>
              {m.snippet && <div style={{ fontSize: "0.9em", color: "#555", marginTop: 2 }}>{m.snippet}</div>}
              <div dir="ltr" style={{ fontSize: "0.8em", color: "#777", marginTop: 6 }}>
                מאת: {m.from}
                <br />
                אל: {m.to}
              </div>
              {status?.canSend && (
                <div style={{ marginTop: 6 }}>
                  {replyingId === m.id ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      <textarea
                        rows={4}
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder="כתוב את התשובה..."
                      />
                      <div className="toolbar">
                        <button type="button" onClick={() => sendReplyTo(m)} disabled={replyBusy || !replyText.trim()}>
                          {replyBusy ? "שולח..." : "שליחת תשובה"}
                        </button>
                        <button
                          type="button"
                          className="secondary"
                          onClick={() => {
                            setReplyingId(null);
                            setReplyText("");
                          }}
                        >
                          ביטול
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => {
                        setReplyingId(m.id);
                        setReplyText("");
                      }}
                    >
                      השבה
                    </button>
                  )}
                </div>
              )}
              {m.source === "manual" && (
                <div style={{ marginTop: 6 }}>
                  <button type="button" className="danger" onClick={() => removeManual(m.id)}>
                    מחיקה
                  </button>
                </div>
              )}
            </div>
          ))}
          {emails.data.length > 1 && (
            <button type="button" className="secondary" onClick={() => setShowAll((s) => !s)}>
              {showAll ? "הסתרת ההיסטוריה" : `הצגת עוד היסטוריה (${emails.data.length - 1})`}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function LeadNotesSection({ leadId }: { leadId: string }) {
  const notes = useApi<LeadNote[]>(`/leads/${leadId}/notes`);
  return (
    <section className="card">
      <h2>הערות</h2>
      <LeadNoteForm leadId={leadId} onSaved={() => notes.reload()} />
      <Status state={notes}>
        {(rows) =>
          rows.length === 0 ? (
            <p className="muted">אין הערות עדיין.</p>
          ) : (
            <ul className="update-log">
              {rows.map((n) => (
                <li key={n.id}>
                  <span className="update-log-date">
                    {formatDateTime(n.createdAt)}
                    {n.authorName ? ` · ${n.authorName}` : ""}
                  </span>
                  <span className="update-log-text">{n.text}</span>
                </li>
              ))}
            </ul>
          )
        }
      </Status>
    </section>
  );
}

function ConvertToClientForm({
  lead,
  onConverted,
  onCancel,
}: {
  lead: Lead;
  onConverted: (client: Client) => void;
  onCancel: () => void;
}) {
  const [taxId, setTaxId] = useState(lead.taxId ?? "");
  const save = useSubmit();

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = taxId.trim();
    if (!trimmed) return;
    save.submit(async () => {
      const client = await sendJson<Client>("/clients", "POST", {
        name: lead.companyName,
        taxId: trimmed,
        status: "אונבורדינג לקוח",
        mainPhone: emptyToNull(lead.phone ?? ""),
        contactEmail: emptyToNull(lead.email ?? ""),
        sourceLeadId: lead.id,
      });
      await sendJson<Lead>(`/leads/${lead.id}`, "PATCH", {
        status: "הומר ללקוח קבוע",
        convertedToClientId: client.id,
      });
      onConverted(client);
    });
  }

  return (
    <form className="form-grid subform" onSubmit={onSubmit}>
      <label>
        ח.פ / מספר עוסק *
        <input value={taxId} onChange={(e) => setTaxId(e.target.value)} required />
      </label>
      <FormFooter
        busy={save.busy}
        error={save.error}
        saved={save.saved}
        onCancel={onCancel}
        submitLabel="✓ השלמת ההמרה ללקוח"
        busyLabel="ממיר ללקוח..."
      />
    </form>
  );
}

function LeadNoteForm({ leadId, onSaved }: { leadId: string; onSaved: () => void }) {
  const [text, setText] = useState("");
  const save = useSubmit();

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    save.submit(async () => {
      await sendJson(`/leads/${leadId}/notes`, "POST", { text: trimmed });
      setText("");
      onSaved();
    });
  }

  return (
    <form className="form-grid subform" onSubmit={onSubmit}>
      <label className="wide">
        הערה חדשה
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} />
      </label>
      <FormFooter busy={save.busy} error={save.error} saved={save.saved} />
    </form>
  );
}
