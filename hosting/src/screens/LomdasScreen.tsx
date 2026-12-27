import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import {
  getDownloadURL,
  ref as storageRef,
  uploadBytes,
} from "firebase/storage";
import { apiFetch } from "../api";
import { storage } from "../firebase";
import { EmailTagCard } from "./EmailTagCard";
import { OpenClientHistoryButton } from "./ClientHistory";
import {
  LMS_SYSTEMS,
  LOMDA_STATUSES,
  PAYMENT_REQUIRED_OPTIONS,
  RENEWAL_MESSAGE_STATUSES,
  TASK_STATUSES,
  type Client,
  type Lomda,
  type LomdaFile,
  type LomdaTask,
  type TaskStatus,
} from "../types";
import {
  FormFooter,
  RenewalCard,
  Status,
  dateInputToIso,
  emptyToNull,
  formatDate,
  formatFileSize,
  isoToDateInput,
  numberOrNull,
  numberToInput,
  phoneToIntl,
  sendJson,
  useApi,
  useSubmit,
  type FormFieldElement,
  type RenewMode,
} from "./common";

const LOMDA_STATUS_BADGE: Record<string, string> = {
  "יצירת לומדה וביצוע התאמות": "badge-neutral",
  "בדיקת מערכות": "badge-teal",
  "פעיל": "badge-success",
  "לא פעיל": "badge-danger",
  "בשירות": "badge-purple",
  "יצירה ללא אוטומציה": "badge-warning",
  "נדרש לחדש": "badge-danger",
  "חידוש לומדה": "badge-warning",
  "נשלח מייל עם הצעה לחידוש": "badge-purple",
};

function LomdaStatusBadge({ status }: { status: string }) {
  return <span className={`badge ${LOMDA_STATUS_BADGE[status] ?? "badge-neutral"}`}>{status}</span>;
}

/** לומדות: רשימה, יצירה ומסך פרטי לומדה. הלומדה הנבחרת נשמרת ב-App כדי שאפשר לפתוח אותה מלקוח. */
/** סינון מוגדר מראש שמגיע מכרטיס מדד בדשבורד. */
export type LomdaPreset = "openThisMonth" | "active" | "endingThisMonth";

const PRESET_LABEL: Record<LomdaPreset, string> = {
  openThisMonth: "לומדות לפתוח החודש",
  active: "לומדות פעילות",
  endingThisMonth: "רישיונות מסתיימים החודש",
};

export function LomdasScreen({
  selectedId,
  onSelect,
  createForClientId,
  onCreateHandled,
  preset,
  startNew,
  onStartNewHandled,
  onOpenClient,
}: {
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  createForClientId?: string | null;
  onCreateHandled?: () => void;
  preset?: LomdaPreset | null;
  /** פתיחת טופס "לומדה חדשה" מכפתור ה-"+" הירוק. */
  startNew?: boolean;
  onStartNewHandled?: () => void;
  onOpenClient?: (client: Client) => void;
}) {
  const clients = useApi<Client[]>("/clients");
  const [creating, setCreating] = useState(false);
  const [presetClientId, setPresetClientId] = useState<string | null>(null);

  useEffect(() => {
    if (createForClientId) {
      setPresetClientId(createForClientId);
      setCreating(true);
      onCreateHandled?.();
    }
  }, [createForClientId, onCreateHandled]);

  useEffect(() => {
    if (startNew) {
      setCreating(true);
      onStartNewHandled?.();
    }
  }, [startNew, onStartNewHandled]);

  return (
    <Status state={clients}>
      {(clientRows) => {
        if (selectedId) {
          return (
            <LomdaDetail
              key={selectedId}
              id={selectedId}
              clients={clientRows}
              onBack={() => onSelect(null)}
              onOpenClient={onOpenClient}
            />
          );
        }
        if (creating) {
          return (
            <LomdaForm
              clients={clientRows}
              initialClientId={presetClientId ?? undefined}
              onSaved={() => {
                setCreating(false);
                setPresetClientId(null);
              }}
              onCancel={() => {
                setCreating(false);
                setPresetClientId(null);
              }}
            />
          );
        }
        return (
          <LomdaList
            clients={clientRows}
            onOpen={onSelect}
            preset={preset ?? null}
          />
        );
      }}
    </Status>
  );
}

function LomdaList({
  clients,
  onOpen,
  preset,
}: {
  clients: Client[];
  preset: LomdaPreset | null;
  onOpen: (id: string) => void;
}) {
  const lomdas = useApi<Lomda[]>("/lomdas");
  const clientName = (id?: string | null) =>
    id ? clients.find((c) => c.id === id)?.name ?? "—" : "תבנית (ללא לקוח)";
  const [typeFilter, setTypeFilter] = useState("");
  const [licensePeriod, setLicensePeriod] = useState<"" | "thisMonth" | "nextMonth">(
    preset === "endingThisMonth" ? "thisMonth" : ""
  );
  const [quick, setQuick] = useState<LomdaPreset | null>(
    preset === "active" || preset === "openThisMonth" ? preset : null
  );
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const toggleSelected = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleSelectedAll = (ids: string[], checked: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => (checked ? next.add(id) : next.delete(id)));
      return next;
    });

  return (
    <section className="card">
      <div className="section-head">
        <h2>לומדות</h2>
      </div>
      <Status state={lomdas}>
        {(allRows) => {
          const types = Array.from(new Set(allRows.map((l) => l.type))).sort((a, b) => a.localeCompare(b, "he"));
          let rows = allRows;
          if (typeFilter) rows = rows.filter((l) => l.type === typeFilter);
          if (quick === "active") rows = rows.filter((l) => l.status === "פעיל");
          if (quick === "openThisMonth") {
            const now = new Date();
            rows = rows.filter((l) => {
              const d = l.openTargetDate ? new Date(l.openTargetDate) : null;
              return !!d && !isNaN(d.getTime()) && d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
            });
          }
          if (licensePeriod) {
            const now = new Date();
            const targetMonth = licensePeriod === "thisMonth" ? now.getMonth() : now.getMonth() + 1;
            const target = new Date(now.getFullYear(), targetMonth, 1);
            rows = rows.filter((l) => {
              if (l.status === "לא פעיל" || l.autoRenew) return false;
              const d = l.licenseEndDate ? new Date(l.licenseEndDate) : null;
              return (
                !!d &&
                !isNaN(d.getTime()) &&
                d.getFullYear() === target.getFullYear() &&
                d.getMonth() === target.getMonth()
              );
            });
          }
          const periodLabel = licensePeriod === "nextMonth" ? "רישיונות מסתיימים בחודש הבא" : PRESET_LABEL.endingThisMonth;
          return (
            <>
              {(quick || licensePeriod) && (
                <div className="toolbar">
                  <span className="status-pill">
                    מסנן: {quick ? PRESET_LABEL[quick] : periodLabel}
                  </span>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => {
                      setQuick(null);
                      setLicensePeriod("");
                    }}
                  >
                    ביטול הסינון
                  </button>
                </div>
              )}
              <div className="toolbar lomda-filters">
                <label className="filter">
                  סוג לומדה
                  <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
                    <option value="">הכול</option>
                    {types.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="filter">
                  סיום רישיון
                  <select
                    value={licensePeriod}
                    onChange={(e) => setLicensePeriod(e.target.value as "" | "thisMonth" | "nextMonth")}
                  >
                    <option value="">הכול</option>
                    <option value="thisMonth">חודש נוכחי</option>
                    <option value="nextMonth">חודש הבא</option>
                  </select>
                </label>
              </div>
              {selected.size > 0 && (
                <LomdaBulkToolbar
                  selectedIds={Array.from(selected)}
                  onDone={() => {
                    setSelected(new Set());
                    lomdas.reload();
                  }}
                  onCancel={() => setSelected(new Set())}
                />
              )}
              {rows.length === 0 ? (
                <p className="muted">אין לומדות מתאימות לסינון.</p>
              ) : (
                (() => {
                  const groups: { status: string; rows: Lomda[] }[] = LOMDA_STATUSES.map((status) => ({
                    status,
                    rows: rows.filter((l) => l.status === status),
                  })).filter((g) => g.rows.length > 0);
                  const otherRows = rows.filter((l) => !(LOMDA_STATUSES as readonly string[]).includes(l.status));
                  if (otherRows.length > 0) groups.push({ status: "אחר", rows: otherRows });
                  return (
                    <div className="lead-groups">
                      {groups.map((g) => (
                        <details key={g.status} className="lead-group">
                          <summary>
                            <span className="lead-group-title">
                              <LomdaStatusBadge status={g.status} />
                              <span className="lead-group-count">{g.rows.length}</span>
                            </span>
                          </summary>
                          <LomdaTable
                            rows={g.rows}
                            clientName={clientName}
                            onOpen={onOpen}
                            selected={selected}
                            onToggle={toggleSelected}
                            onToggleAll={toggleSelectedAll}
                          />
                        </details>
                      ))}
                    </div>
                  );
                })()
              )}
            </>
          );
        }}
      </Status>
    </section>
  );
}

function LomdaTable({
  rows,
  clientName,
  onOpen,
  selected,
  onToggle,
  onToggleAll,
}: {
  rows: Lomda[];
  clientName: (id?: string | null) => string;
  onOpen: (id: string) => void;
  selected: Set<string>;
  onToggle: (id: string) => void;
  onToggleAll: (ids: string[], checked: boolean) => void;
}) {
  const allChecked = rows.length > 0 && rows.every((l) => selected.has(l.id));
  return (
    <table className="lomdas-table">
      <thead>
        <tr>
          <th>לקוח</th>
          <th className="hide-on-mobile">סוג לומדה</th>
          <th className="hide-on-mobile">מערכת LMS</th>
          <th className="hide-on-mobile">סטטוס</th>
          <th className="hide-on-mobile">תחילת רישיון</th>
          <th className="hide-on-mobile">סיום רישיון</th>
          <th className="lomda-select-col">
            <input
              type="checkbox"
              checked={allChecked}
              onChange={(e) => onToggleAll(rows.map((l) => l.id), e.target.checked)}
              aria-label="בחירת כל הלומדות בקבוצה"
            />
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((l) => (
          <tr key={l.id} className="row-link" onClick={() => onOpen(l.id)}>
            <td className="lomda-name-cell">
              {l.clientId ? clientName(l.clientId) : l.notes || clientName(l.clientId)}
              <span className="task-name-sub">
                {l.type}
                <LomdaStatusBadge status={l.status} />
              </span>
            </td>
            <td className="hide-on-mobile">{l.type}</td>
            <td className="hide-on-mobile">{l.lmsSystem}</td>
            <td className="hide-on-mobile">
              <LomdaStatusBadge status={l.status} />
              {l.autoRenew && <span className="badge badge-neutral auto-renew-badge">↻ אוטומטי</span>}
            </td>
            <td className="hide-on-mobile">{formatDate(l.licenseStartDate)}</td>
            <td className="hide-on-mobile">{formatDate(l.licenseEndDate)}</td>
            <td className="lomda-select-col" onClick={(e) => e.stopPropagation()}>
              <input
                type="checkbox"
                checked={selected.has(l.id)}
                onChange={() => onToggle(l.id)}
                aria-label="בחירת הלומדה"
              />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** סרגל פעולות קבוצתיות על הלומדות שנבחרו בצ'קבוקסים: שינוי סטטוס, חידוש רישיון, מחיקה. */
function LomdaBulkToolbar({
  selectedIds,
  onDone,
  onCancel,
}: {
  selectedIds: string[];
  onDone: () => void;
  onCancel: () => void;
}) {
  const [status, setStatus] = useState("");
  const [renewMode, setRenewMode] = useState<RenewMode>("year");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function applyStatus() {
    if (!status) return;
    run(() => sendJson("/lomdas/bulk/status", "PATCH", { ids: selectedIds, status }));
  }

  function renew() {
    run(() => sendJson("/lomdas/bulk/renew", "POST", { ids: selectedIds, mode: renewMode }));
  }

  function remove() {
    if (!window.confirm(`למחוק לצמיתות ${selectedIds.length} לומדות?`)) return;
    run(() => sendJson("/lomdas/bulk/delete", "POST", { ids: selectedIds }));
  }

  return (
    <div className="toolbar lomda-bulk-toolbar">
      <span className="status-pill">נבחרו {selectedIds.length} לומדות</span>
      <select value={status} onChange={(e) => setStatus(e.target.value)} disabled={busy}>
        <option value="">שינוי סטטוס ל...</option>
        {LOMDA_STATUSES.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
      <button type="button" className="secondary" onClick={applyStatus} disabled={busy || !status}>
        עדכון סטטוס
      </button>
      <select value={renewMode} onChange={(e) => setRenewMode(e.target.value as RenewMode)} disabled={busy}>
        <option value="year">שנה קדימה מהסיום הנוכחי</option>
        <option value="calendarYear">עד סוף השנה הקלנדרית</option>
      </select>
      <button type="button" className="secondary" onClick={renew} disabled={busy}>
        חידוש רישיון
      </button>
      <button type="button" className="danger" onClick={remove} disabled={busy}>
        מחיקה
      </button>
      <button type="button" className="secondary" onClick={onCancel} disabled={busy}>
        ביטול בחירה
      </button>
      {error && <p className="error">{error}</p>}
    </div>
  );
}

function LomdaDetail({
  id,
  clients,
  onBack,
  onOpenClient,
}: {
  id: string;
  clients: Client[];
  onBack: () => void;
  onOpenClient?: (client: Client) => void;
}) {
  const lomda = useApi<Lomda>(`/lomdas/${id}`);

  return (
    <Status state={lomda}>
      {(l) => {
        const client = clients.find((c) => c.id === l.clientId);
        return (
        <>
          <div className="toolbar">
            <button type="button" className="secondary" onClick={onBack}>
              חזרה לרשימה
            </button>
            {l.clientId && <OpenClientHistoryButton clientId={l.clientId} label="היסטוריית הלקוח" />}
            {client && onOpenClient && (
              <button type="button" className="secondary" onClick={() => onOpenClient(client)}>
                מעבר לכרטיס הלקוח
              </button>
            )}
          </div>
          <LomdaForm lomda={l} clients={clients} onSaved={(saved) => lomda.mutate(() => saved)} />
          <RenewalCard
            allowManual
            endpoint={`/lomdas/${l.id}/renew`}
            onRenewed={(saved: Lomda) => {
              lomda.mutate(() => saved);
              return `הרישיון חודש עד ${formatDate(saved.licenseEndDate)}.`;
            }}
          />
          <RenewalMessageButtons client={client} lomdaId={l.id} lomdaType={l.type} />
          <MorningActions lomdaId={l.id} hasPrice={l.annualPrice != null} />
          <EmailTagCard kind="lomdas" id={l.id} />
          <LomdaFiles lomdaId={l.id} />
          <LomdaTasks lomdaId={l.id} />
        </>
        );
      }}
    </Status>
  );
}

/** כפתורי שליחת תזכורת חידוש ללקוח (ווטסאפ/מייל), עם סוג הלומדה כערך דינמי בטקסט. */
function RenewalMessageButtons({
  client,
  lomdaId,
  lomdaType,
}: {
  client: Client | undefined;
  lomdaId: string;
  lomdaType: string;
}) {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sendEmail() {
    setBusy(true);
    setError(null);
    setSent(false);
    try {
      await sendJson(`/lomdas/${lomdaId}/renewal-email`, "POST", {});
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  if (!client || (!client.mainPhone && !client.contactEmail)) return null;
  const text = `שלום, רישיון הלומדה "${lomdaType}" מסתיים, נשמח לחדש.`;
  return (
    <div className="toolbar">
      {client.mainPhone && (
        <a
          className="secondary button-link"
          href={`https://wa.me/${phoneToIntl(client.mainPhone)}?text=${encodeURIComponent(text)}`}
          target="_blank"
          rel="noreferrer"
        >
          שליחת תזכורת חידוש בווטסאפ
        </a>
      )}
      {client.contactEmail && (
        <>
          <button type="button" className="secondary" onClick={sendEmail} disabled={busy}>
            {busy ? "שולח..." : "שליחת תזכורת חידוש במייל"}
          </button>
          {sent && <span className="success">המייל נשלח.</span>}
          {error && <span className="error">{error}</span>}
        </>
      )}
    </div>
  );
}

/** הפקת הצעת מחיר במורנינג עבור הלומדה (לפי המחיר השנתי שלה). */
function MorningActions({ lomdaId, hasPrice }: { lomdaId: string; hasPrice: boolean }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ number: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function createQuote() {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const doc = await sendJson<{ id: string; number: number }>(
        `/lomdas/${lomdaId}/morning/quote`,
        "POST",
        {}
      );
      setResult({ number: doc.number });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <h2>מורנינג</h2>
      {!hasPrice && <p className="muted">יש להזין מחיר שנתי ללומדה לפני הפקת הצעת מחיר.</p>}
      <button type="button" className="secondary" onClick={createQuote} disabled={busy || !hasPrice}>
        {busy ? "מפיק..." : "צור הצעת מחיר"}
      </button>
      {result && <p className="success">הצעת המחיר #{result.number} נוצרה במורנינג.</p>}
      {error && (
        <p className="error" role="alert">
          שגיאה בהפקת הצעת מחיר: {error}
        </p>
      )}
    </section>
  );
}

/** קבצי הלומדה (למשל הצעת מחיר) - העלאה ישירה ל-Firebase Storage, ותיעוד ב-Firestore דרך ה-API. */
function LomdaFiles({ lomdaId }: { lomdaId: string }) {
  const files = useApi<LomdaFile[]>(`/lomdas/${lomdaId}/files`);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const path = `lomdas/${lomdaId}/files/${crypto.randomUUID()}-${file.name}`;
      await uploadBytes(storageRef(storage, path), file, { contentType: file.type || undefined });
      await sendJson<LomdaFile>(`/lomdas/${lomdaId}/files`, "POST", {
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

  async function onDownload(f: LomdaFile) {
    setError(null);
    try {
      const url = await getDownloadURL(storageRef(storage, f.storagePath));
      window.open(url, "_blank");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function onDelete(f: LomdaFile) {
    if (!window.confirm(`למחוק את הקובץ "${f.name}"?`)) return;
    setError(null);
    try {
      await apiFetch(`/lomdas/${lomdaId}/files/${f.id}`, { method: "DELETE" });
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
      {error && (
        <p className="error" role="alert">
          שגיאה: {error}
        </p>
      )}
      <Status state={files}>
        {(rows) =>
          rows.length === 0 ? (
            <p className="muted">אין קבצים ללומדה זו.</p>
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

/**
 * ערך טקסט בטוח: דאטה ישנה ממיגרציה/בקאפ יכולה להכיל אובייקט (לא מחרוזת) בשדה טקסט חופשי -
 * בלי ההגנה הזו זה גם מוצג "[object Object]" וגם מקריס את השמירה (emptyToNull קורא ל-.trim()).
 */
function safeText(v: unknown): string {
  return typeof v === "string" ? v : "";
}

type LomdaValues = {
  clientId: string;
  type: string;
  userCount: string;
  annualPrice: string;
  paymentFrequency: string;
  licenseStartDate: string;
  licenseEndDate: string;
  openTargetDate: string;
  dealClosedDate: string;
  lmsSystem: string;
  status: string;
  assignedTo: string;
  landingPageUrl: string;
  signatureFormUrl: string;
  googleSheetsUrl: string;
  paymentRequired: string;
  renewalMessageStatus: string;
  notes: string;
  formFieldsList: string;
  letterText: string;
};

/** טופס לומדה: יצירה (ללא lomda) או עדכון. */
function LomdaForm({
  lomda,
  clients,
  initialClientId,
  onSaved,
  onCancel,
}: {
  lomda?: Lomda;
  clients: Client[];
  initialClientId?: string;
  onSaved: (lomda: Lomda) => void;
  onCancel?: () => void;
}) {
  const [values, setValues] = useState<LomdaValues>({
    clientId: lomda?.clientId ?? initialClientId ?? "",
    type: safeText(lomda?.type),
    userCount: numberToInput(lomda?.userCount),
    annualPrice: numberToInput(lomda?.annualPrice),
    paymentFrequency: safeText(lomda?.paymentFrequency),
    licenseStartDate: isoToDateInput(lomda?.licenseStartDate),
    licenseEndDate: isoToDateInput(lomda?.licenseEndDate),
    openTargetDate: isoToDateInput(lomda?.openTargetDate),
    dealClosedDate: isoToDateInput(lomda?.dealClosedDate),
    lmsSystem: safeText(lomda?.lmsSystem),
    status: safeText(lomda?.status),
    assignedTo: safeText(lomda?.assignedTo),
    landingPageUrl: safeText(lomda?.landingPageUrl),
    signatureFormUrl: safeText(lomda?.signatureFormUrl),
    googleSheetsUrl: safeText(lomda?.googleSheetsUrl),
    paymentRequired: safeText(lomda?.paymentRequired),
    renewalMessageStatus: safeText(lomda?.renewalMessageStatus),
    notes: safeText(lomda?.notes),
    formFieldsList: safeText(lomda?.formFieldsList),
    letterText: safeText(lomda?.letterText),
  });
  const [createTasks, setCreateTasks] = useState(false);
  const [autoRenew, setAutoRenew] = useState(lomda?.autoRenew ?? false);
  const [remindersDisabled, setRemindersDisabled] = useState(lomda?.remindersDisabled ?? false);
  const save = useSubmit();

  // תיבת "חידוש רישיון" שמתחת לטופס מעדכנת את תאריכי הרישיון בשרת ישירות (לא
  // דרך הטופס עצמו) - לכן ה-state הפנימי כאן (שנקבע רק פעם אחת ב-useState
  // הראשוני) לא היה מתעדכן אחרי חידוש בלי רענון ידני של העמוד.
  useEffect(() => {
    setValues((v) => ({
      ...v,
      licenseStartDate: isoToDateInput(lomda?.licenseStartDate),
      licenseEndDate: isoToDateInput(lomda?.licenseEndDate),
    }));
  }, [lomda?.licenseStartDate, lomda?.licenseEndDate]);

  const set = (key: keyof LomdaValues) => (e: ChangeEvent<FormFieldElement>) => {
    const value = e.target.value;
    setValues((v) => ({ ...v, [key]: value }));
  };

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const payload = {
      clientId: emptyToNull(values.clientId),
      type: values.type.trim(),
      userCount: numberOrNull(values.userCount),
      annualPrice: numberOrNull(values.annualPrice),
      paymentFrequency: emptyToNull(values.paymentFrequency),
      licenseStartDate: dateInputToIso(values.licenseStartDate),
      licenseEndDate: dateInputToIso(values.licenseEndDate),
      openTargetDate: dateInputToIso(values.openTargetDate),
      dealClosedDate: dateInputToIso(values.dealClosedDate),
      lmsSystem: values.lmsSystem,
      status: values.status,
      autoRenew,
      assignedTo: emptyToNull(values.assignedTo),
      landingPageUrl: emptyToNull(values.landingPageUrl),
      signatureFormUrl: emptyToNull(values.signatureFormUrl),
      googleSheetsUrl: emptyToNull(values.googleSheetsUrl),
      paymentRequired: emptyToNull(values.paymentRequired),
      remindersDisabled,
      notes: emptyToNull(values.notes),
      renewalMessageStatus: emptyToNull(values.renewalMessageStatus),
      formFieldsList: emptyToNull(values.formFieldsList),
      letterText: emptyToNull(values.letterText),
    };
    save.submit(async () => {
      const saved = lomda
        ? await sendJson<Lomda>(`/lomdas/${lomda.id}`, "PATCH", payload)
        : await sendJson<Lomda>("/lomdas", "POST", { ...payload, createTasks });
      onSaved(saved);
    });
  }

  return (
    <section className="card">
      <h2>{lomda ? "פרטי לומדה" : "לומדה חדשה"}</h2>
      <form className="form-grid" onSubmit={onSubmit}>
        <label>
          לקוח
          <select value={values.clientId} onChange={set("clientId")}>
            <option value="">ללא לקוח (תבנית פנימית)</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          סוג לומדה *
          <input value={values.type} onChange={set("type")} required />
        </label>
        <label>
          מספר משתמשים
          <input type="number" min={0} value={values.userCount} onChange={set("userCount")} />
        </label>
        <label>
          מחיר שנתי
          <input type="number" min={0} value={values.annualPrice} onChange={set("annualPrice")} />
        </label>
        <label>
          תדירות תשלום
          <input value={values.paymentFrequency} onChange={set("paymentFrequency")} />
        </label>
        <label>
          מערכת LMS *
          <select value={values.lmsSystem} onChange={set("lmsSystem")} required>
            <option value="">בחירה...</option>
            {LMS_SYSTEMS.map((s) => (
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
            {LOMDA_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label>
          תחילת רישיון *
          <input type="date" value={values.licenseStartDate} onChange={set("licenseStartDate")} required />
        </label>
        <label>
          סיום רישיון *
          <input type="date" value={values.licenseEndDate} onChange={set("licenseEndDate")} required />
        </label>
        <label>
          תאריך יעד לפתיחה
          <input type="date" value={values.openTargetDate} onChange={set("openTargetDate")} />
        </label>
        <label>
          תאריך סגירת דיל
          <input type="date" value={values.dealClosedDate} onChange={set("dealClosedDate")} />
        </label>
        <label>
          אחראי
          <input value={values.assignedTo} onChange={set("assignedTo")} />
        </label>
        <label>
          לינק דף נחיתה
          <input dir="ltr" value={values.landingPageUrl} onChange={set("landingPageUrl")} />
        </label>
        <label>
          לינק טופס חתימה
          <input dir="ltr" value={values.signatureFormUrl} onChange={set("signatureFormUrl")} />
        </label>
        <label>
          לינק גוגל שייטס
          <input dir="ltr" value={values.googleSheetsUrl} onChange={set("googleSheetsUrl")} />
        </label>
        <label>
          נדרש תשלום
          <select value={values.paymentRequired} onChange={set("paymentRequired")}>
            <option value="">בחירה...</option>
            {PAYMENT_REQUIRED_OPTIONS.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        </label>
        <label>
          שליחת הודעות חידוש
          <select value={values.renewalMessageStatus} onChange={set("renewalMessageStatus")}>
            <option value="">בחירה...</option>
            {RENEWAL_MESSAGE_STATUSES.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        </label>
        <label className="wide">
          רשימת שדות שיהיו בטופס
          <textarea value={values.formFieldsList} onChange={set("formFieldsList")} rows={3} />
        </label>
        <label className="wide">
          מלל לאיגרת
          <textarea value={values.letterText} onChange={set("letterText")} rows={3} />
        </label>
        <label className="wide">
          הערות
          <textarea value={values.notes} onChange={set("notes")} rows={3} />
        </label>
        <label className="check wide">
          <input type="checkbox" checked={autoRenew} onChange={(e) => setAutoRenew(e.target.checked)} />
          מתחדש אוטומטית (לא יוצג כ"דורש תשומת לב"/"נדרש לחדש" לקראת סיום רישיון)
        </label>
        <label className="check wide">
          <input
            type="checkbox"
            checked={remindersDisabled}
            onChange={(e) => setRemindersDisabled(e.target.checked)}
          />
          ביטול שליחת תזכורות חידוש
        </label>
        {!lomda && (
          <label className="check wide">
            <input type="checkbox" checked={createTasks} onChange={(e) => setCreateTasks(e.target.checked)} />
            צור את 5 משימות הצ'קליסט הקבועות
          </label>
        )}
        <FormFooter busy={save.busy} error={save.error} saved={save.saved} onCancel={onCancel} />
      </form>
    </section>
  );
}

/** צ'קליסט המשימות של לומדה: שינוי סטטוס משימה נשמר מיד. */
const TASK_TONES: Record<TaskStatus, string> = {
  "בעבודה/דורש התייחסות": "orange",
  "בוצע": "green",
  "כרגע לא לשלוח": "blue",
  "רכישה אין צורך": "pink",
};

function LomdaTasks({ lomdaId }: { lomdaId: string }) {
  const tasks = useApi<LomdaTask[]>(`/lomdas/${lomdaId}/tasks`);
  const [error, setError] = useState<string | null>(null);

  async function changeStatus(task: LomdaTask, status: TaskStatus) {
    setError(null);
    try {
      const updated = await sendJson<LomdaTask>(`/lomdas/${lomdaId}/tasks/${task.id}`, "PATCH", { status });
      tasks.mutate((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <section className="card">
      <h2>צ'קליסט משימות</h2>
      {error && <p className="error" role="alert">שגיאה: {error}</p>}
      <Status state={tasks}>
        {(rows) =>
          rows.length === 0 ? (
            <p className="muted">אין משימות ללומדה זו.</p>
          ) : (
            <ul className="task-checklist">
              {rows.map((t) => (
                <li key={t.id} className={"task-item tone-" + TASK_TONES[t.status]}>
                  <span className="task-item-dot" />
                  <span className="task-item-type">{t.type}</span>
                  <select
                    className={"task-item-select tone-" + TASK_TONES[t.status]}
                    value={t.status}
                    onChange={(e) => changeStatus(t, e.target.value as TaskStatus)}
                  >
                    {TASK_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </li>
              ))}
            </ul>
          )
        }
      </Status>
    </section>
  );
}
