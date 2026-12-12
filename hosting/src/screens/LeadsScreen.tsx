import { useState, type ChangeEvent, type FormEvent } from "react";
import { apiFetch } from "../api";
import { LEAD_SOURCES, LEAD_STATUSES, type Lead, type LeadNote } from "../types";
import {
  FormFooter,
  Status,
  dateInputToIso,
  emptyToNull,
  formatDate,
  isoToDateInput,
  sendJson,
  useApi,
  useSubmit,
  type FormFieldElement,
} from "./common";

function formatDateTime(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return isNaN(d.getTime()) ? "—" : d.toLocaleString("he-IL");
}

/** לידים: רשימה עם סינון לפי סטטוס, ומסך יצירה/עריכה. */
export function LeadsScreen() {
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Lead | "new" | null>(null);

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
            חיפוש
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="שם חברה או איש קשר..."
            />
          </label>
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
          <button type="button" onClick={() => setEditing("new")}>
            ליד חדש
          </button>
        </div>
      </div>
      <LeadTable filter={filter} search={search} onOpen={(lead) => setEditing(lead)} />
    </section>
  );
}

function LeadTable({
  filter,
  search,
  onOpen,
}: {
  filter: string;
  search: string;
  onOpen: (lead: Lead) => void;
}) {
  const leads = useApi<Lead[]>(filter ? `/leads?status=${encodeURIComponent(filter)}` : "/leads");

  return (
    <Status state={leads}>
      {(allRows) => {
        const term = search.trim().toLowerCase();
        const rows = term
          ? allRows.filter(
              (l) =>
                l.companyName.toLowerCase().includes(term) ||
                (l.contactName ?? "").toLowerCase().includes(term)
            )
          : allRows;
        return rows.length === 0 ? (
          <p className="muted">{term ? "לא נמצאו לידים מתאימים." : "אין לידים להצגה."}</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>שם החברה</th>
                <th>איש קשר</th>
                <th>טלפון</th>
                <th>אימייל</th>
                <th>מקור</th>
                <th>סטטוס</th>
                <th>פולואפ</th>
                <th>נוצר בתאריך</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((l) => (
                <tr key={l.id} className="row-link" onClick={() => onOpen(l)}>
                  <td>{l.companyName}</td>
                  <td>{l.contactName ?? "—"}</td>
                  <td dir="ltr">{l.phone ?? "—"}</td>
                  <td dir="ltr">{l.email ?? "—"}</td>
                  <td>{l.source}</td>
                  <td>{l.status}</td>
                  <td>{formatDate(l.followUpDate)}</td>
                  <td>{formatDate(l.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        );
      }}
    </Status>
  );
}

type LeadValues = {
  companyName: string;
  contactName: string;
  phone: string;
  email: string;
  source: string;
  status: string;
  notes: string;
  followUpDate: string;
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
  const [values, setValues] = useState<LeadValues>({
    companyName: lead?.companyName ?? "",
    contactName: lead?.contactName ?? "",
    phone: lead?.phone ?? "",
    email: lead?.email ?? "",
    source: lead?.source ?? "",
    status: lead?.status ?? "",
    notes: lead?.notes ?? "",
    followUpDate: isoToDateInput(lead?.followUpDate),
  });
  const save = useSubmit();

  const set = (key: keyof LeadValues) => (e: ChangeEvent<FormFieldElement>) => {
    const value = e.target.value;
    setValues((v) => ({ ...v, [key]: value }));
  };

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const payload = {
      companyName: values.companyName.trim(),
      contactName: emptyToNull(values.contactName),
      phone: emptyToNull(values.phone),
      email: emptyToNull(values.email),
      source: values.source,
      status: values.status,
      notes: emptyToNull(values.notes),
      followUpDate: dateInputToIso(values.followUpDate),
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
        {lead && (
          <button type="button" className="danger" onClick={onDelete} disabled={deleting}>
            {deleting ? "מוחק..." : "מחיקת ליד"}
          </button>
        )}
      </div>
      {deleteError && (
        <p className="error" role="alert">
          שגיאה במחיקה: {deleteError}
        </p>
      )}
      <form className="form-grid" onSubmit={onSubmit}>
        <label>
          שם החברה *
          <input value={values.companyName} onChange={set("companyName")} required />
        </label>
        <label>
          איש קשר
          <input value={values.contactName} onChange={set("contactName")} />
        </label>
        <label>
          טלפון
          <input type="tel" dir="ltr" value={values.phone} onChange={set("phone")} />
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
        <label className="wide">
          הערות
          <textarea value={values.notes} onChange={set("notes")} rows={3} />
        </label>
        <FormFooter busy={save.busy} error={save.error} saved={save.saved} onCancel={onCancel} />
      </form>
    </section>
    {lead && <LeadNotesSection leadId={lead.id} />}
    </>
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
