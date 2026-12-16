import { Fragment, useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { getDownloadURL, ref as storageRef, uploadBytes } from "firebase/storage";
import { apiFetch } from "../api";
import { storage } from "../firebase";
import { EmailTagCard } from "./EmailTagCard";
import { OpenClientHistoryButton } from "./ClientHistory";
import {
  CustomFieldInputs,
  CustomFieldsManager,
  customValuesToPayload,
  useCustomFieldDefs,
  type CustomValues,
} from "./CustomFields";
import type {
  Client,
  ClientFile,
  ClientStatus,
  ClientSubscriptionStatus,
  ClientUpdate,
  Contact,
  Lomda,
} from "../types";
import {
  FormFooter,
  RenewalCard,
  Status,
  emptyToNull,
  formatDate,
  formatFileSize,
  sendJson,
  useApi,
  useSubmit,
  type FormFieldElement,
} from "./common";

const CLIENT_STATUSES: ClientStatus[] = ["אונבורדינג לקוח", "פעילים", "לא פעילים", "ארכיב"];
const SUBSCRIPTION_STATUSES: ClientSubscriptionStatus[] = ["בהמתנה", "פעיל", "לא פעיל", "נשלח טופס"];

/** לקוחות: רשימה, יצירה, ומסך פרטי לקוח (אנשי קשר ולומדות). */
export function ClientsScreen({
  onOpenLomda,
  onCreateLomda,
  startNew,
  onStartNewHandled,
  openClient,
  onClientOpened,
}: {
  onOpenLomda: (lomdaId: string) => void;
  onCreateLomda: (clientId: string) => void;
  startNew?: boolean;
  onStartNewHandled?: () => void;
  openClient?: Client | null;
  onClientOpened?: () => void;
}) {
  const [selected, setSelected] = useState<Client | "new" | null>(null);

  useEffect(() => {
    if (startNew) {
      setSelected("new");
      onStartNewHandled?.();
    }
  }, [startNew, onStartNewHandled]);

  // לקוח שנבחר מהחיפוש הכללי - נפתח ישר בפרטים שלו
  useEffect(() => {
    if (openClient) {
      setSelected(openClient);
      onClientOpened?.();
    }
  }, [openClient, onClientOpened]);

  if (selected === "new") {
    return <ClientForm onSaved={(c) => setSelected(c)} onCancel={() => setSelected(null)} />;
  }
  if (selected) {
    return (
      <ClientDetail
        key={selected.id}
        client={selected}
        onBack={() => setSelected(null)}
        onOpenLomda={onOpenLomda}
        onCreateLomda={onCreateLomda}
      />
    );
  }
  return <ClientList onCreate={() => setSelected("new")} onOpen={(c) => setSelected(c)} />;
}

type MorningField = "name" | "mainPhone" | "contactEmail";
type MorningRow = {
  clientId: string;
  name: string;
  taxId: string;
  status: "same" | "different" | "not_found" | "no_taxid";
  diffs: Array<{ field: MorningField; crm: string; morning: string }>;
};

const MORNING_FIELD_LABEL: Record<MorningField, string> = {
  name: "שם",
  mainPhone: "טלפון",
  contactEmail: "מייל",
};

/**
 * בדיקת התאמה מול מורנינג (לפי ח.פ בלבד). כלום לא מתעדכן אוטומטית:
 * רק לקוחות ששונים בפרטים מסומנים אוטומטית, ומעדכנים רק את הנבחרים.
 */
function MorningCheck({ onApplied }: { onApplied: () => void }) {
  const [rows, setRows] = useState<MorningRow[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function check() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const r = await apiFetch<{ rows: MorningRow[] }>("/clients/morning-check");
      setRows(r.rows);
      setPicked(new Set());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function applyPicked() {
    if (picked.size === 0) return;
    setBusy(true);
    setError(null);
    try {
      const r = await sendJson<{ applied: number; skipped: string[] }>("/clients/morning-apply", "POST", {
        clientIds: [...picked],
      });
      setMessage(`עודכנו ${r.applied} לקוחות.${r.skipped.length ? ` ${r.skipped.length} לא עודכנו (אין התאמה).` : ""}`);
      onApplied();
      await check();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function toggle(id: string) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const different = rows?.filter((r) => r.status === "different") ?? [];
  const notFound = rows?.filter((r) => r.status === "not_found") ?? [];
  const noTaxId = rows?.filter((r) => r.status === "no_taxid") ?? [];
  const same = rows?.filter((r) => r.status === "same") ?? [];

  return (
    <div style={{ margin: "0.75rem 0" }}>
      <div className="toolbar">
        <button type="button" className="secondary" onClick={check} disabled={busy}>
          {busy ? "בודק..." : "בדיקת התאמה מול מורנינג"}
        </button>
        {picked.size > 0 && (
          <button type="button" onClick={applyPicked} disabled={busy}>
            עדכון {picked.size} לקוחות שנבחרו
          </button>
        )}
      </div>
      {error && (
        <p className="error" role="alert">
          שגיאה: {error}
        </p>
      )}
      {message && <p className="success">{message}</p>}
      {rows && (
        <div style={{ fontSize: "0.92em" }}>
          <p>
            זהים: {same.length} · שונים (לבדיקה): {different.length} · לא נמצאו במורנינג: {notFound.length} · ללא ח.פ:{" "}
            {noTaxId.length}
          </p>

          {different.length > 0 && (
            <>
              <h3>שונים - סמן מה לעדכן</h3>
              {different.map((r) => (
                <label
                  key={r.clientId}
                  style={{ display: "block", border: "1px solid #e3e8e6", borderRadius: 10, padding: "8px 10px", marginBottom: 8 }}
                >
                  <input type="checkbox" checked={picked.has(r.clientId)} onChange={() => toggle(r.clientId)} /> {r.name}{" "}
                  <span dir="ltr" style={{ color: "#777" }}>
                    ({r.taxId})
                  </span>
                  {r.diffs.map((d) => (
                    <div key={d.field} style={{ marginTop: 4, color: "#555" }}>
                      {MORNING_FIELD_LABEL[d.field]}: במערכת <b dir="auto">{d.crm || "ריק"}</b> · במורנינג <b dir="auto">{d.morning}</b>
                    </div>
                  ))}
                </label>
              ))}
            </>
          )}

          {notFound.length > 0 && (
            <>
              <h3>לא נמצאו במורנינג לפי ח.פ - לבדיקה ידנית</h3>
              <ul>
                {notFound.map((r) => (
                  <li key={r.clientId}>
                    {r.name} <span dir="ltr">({r.taxId})</span>
                  </li>
                ))}
              </ul>
            </>
          )}

          {noTaxId.length > 0 && (
            <>
              <h3>ללא ח.פ - לא נבדקו</h3>
              <ul>
                {noTaxId.map((r) => (
                  <li key={r.clientId}>{r.name}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** צבעי הקבוצות ברשימת הלקוחות - לפי סטטוס */
const CLIENT_GROUP_COLORS: Record<string, string> = {
  "אונבורדינג לקוח": "#579bfc",
  פעילים: "#00a66b",
  "לא פעילים": "#e2445c",
  ארכיב: "#7c8a86",
};

function ClientList({ onCreate, onOpen }: { onCreate: () => void; onOpen: (client: Client) => void }) {
  const clients = useApi<Client[]>("/clients");
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  return (
    <section className="card">
      <div className="section-head">
        <h2>לקוחות</h2>
        <div className="toolbar">
          <button type="button" onClick={onCreate}>
            לקוח חדש
          </button>
        </div>
      </div>
      <MorningCheck onApplied={() => clients.reload()} />
      <Status state={clients}>
        {(allRows) => {
          const rows = [...allRows].sort((a, b) => a.name.localeCompare(b.name, "he"));
          // קבוצות לפי סטטוס, בסדר CLIENT_STATUSES; בסוף לקוחות בלי סטטוס
          const groupKeys: string[] = [...CLIENT_STATUSES, ""];
          const groups = groupKeys
            .map((key) => ({
              key,
              label: key || "ללא סטטוס",
              items: rows.filter((c) => (c.status || "") === key),
            }))
            .filter((g) => g.items.length > 0);
          return rows.length === 0 ? (
            <p className="muted">אין לקוחות להצגה.</p>
          ) : (
            <table className="clients-table">
              <thead>
                <tr>
                  <th>שם</th>
                  <th>סטטוס</th>
                  <th className="hide-on-mobile">ח.פ / עוסק</th>
                  <th className="hide-on-mobile">נוצר בתאריך</th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => {
                  const isOpen = !collapsed[g.key];
                  const color = CLIENT_GROUP_COLORS[g.key] ?? "#7c8a86";
                  return (
                    <Fragment key={g.key || "none"}>
                      <tr className="group-row" onClick={() => setCollapsed((p) => ({ ...p, [g.key]: !p[g.key] }))}>
                        <td colSpan={4} style={{ color, borderInlineStart: `4px solid ${color}` }}>
                          <span className="group-toggle">{isOpen ? "▾" : "▸"}</span>
                          <span className="group-title">{g.label}</span>
                          <span className="group-count">{g.items.length} לקוחות</span>
                        </td>
                      </tr>
                      {isOpen &&
                        g.items.map((c, i) => {
                          const letter = c.name.trim().charAt(0);
                          const prevLetter = i > 0 ? g.items[i - 1].name.trim().charAt(0) : null;
                          return (
                            <Fragment key={c.id}>
                              {letter !== prevLetter && (
                                <tr className="letter-row">
                                  <td colSpan={4}>{letter}</td>
                                </tr>
                              )}
                              <tr className="row-link" onClick={() => onOpen(c)}>
                                <td className="client-name-cell">
                                  {c.name}
                                  {c.taxId && <span className="task-name-sub" dir="ltr">{c.taxId}</span>}
                                </td>
                                <td className="client-status-cell">{c.status ? <span className="status-pill">{c.status}</span> : null}</td>
                                <td dir="ltr" className="hide-on-mobile">
                                  {c.taxId}
                                </td>
                                <td className="hide-on-mobile">{formatDate(c.createdAt)}</td>
                              </tr>
                            </Fragment>
                          );
                        })}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          );
        }}
      </Status>
    </section>
  );
}

type ClientValues = {
  name: string;
  taxId: string;
  status: ClientStatus | "";
  subscriptionStatus: ClientSubscriptionStatus | "";
  mainPhone: string;
  contactEmail: string;
};

/** טופס לקוח: יצירה (ללא client) או עדכון פרטי הלקוח. */
function ClientForm({
  client,
  onSaved,
  onCancel,
}: {
  client?: Client;
  onSaved: (client: Client) => void;
  onCancel?: () => void;
}) {
  const [values, setValues] = useState<ClientValues>({
    name: client?.name ?? "",
    taxId: client?.taxId ?? "",
    status: client?.status ?? "",
    subscriptionStatus: client?.subscriptionStatus ?? "",
    mainPhone: client?.mainPhone ?? "",
    contactEmail: client?.contactEmail ?? "",
  });
  const save = useSubmit();
  const defs = useCustomFieldDefs("clients");
  const [custom, setCustom] = useState<CustomValues>(() => ({ ...(client?.customFields ?? {}) }));

  const set = (key: keyof ClientValues) => (e: ChangeEvent<FormFieldElement>) => {
    const value = e.target.value;
    setValues((v) => ({ ...v, [key]: value }));
  };

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const payload = {
      name: values.name.trim(),
      taxId: values.taxId.trim(),
      status: values.status || null,
      subscriptionStatus: values.subscriptionStatus || null,
      mainPhone: emptyToNull(values.mainPhone),
      contactEmail: emptyToNull(values.contactEmail),
      customFields: customValuesToPayload(custom),
    };
    save.submit(async () => {
      const saved = client
        ? await sendJson<Client>(`/clients/${client.id}`, "PATCH", payload)
        : await sendJson<Client>("/clients", "POST", payload);
      onSaved(saved);
    });
  }

  return (
    <section className="card">
      <h2>{client ? "פרטי לקוח" : "לקוח חדש"}</h2>
      <form className="form-grid" onSubmit={onSubmit}>
        <label>
          שם *
          <input value={values.name} onChange={set("name")} required />
        </label>
        <label>
          ח.פ / מספר עוסק *
          <input dir="ltr" value={values.taxId} onChange={set("taxId")} required />
        </label>
        <label>
          סטטוס לקוח
          <select value={values.status} onChange={set("status")}>
            <option value="">—</option>
            {CLIENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label>
          סטטוס מינוי
          <select value={values.subscriptionStatus} onChange={set("subscriptionStatus")}>
            <option value="">—</option>
            {SUBSCRIPTION_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label>
          טלפון ראשי
          <input type="tel" dir="ltr" value={values.mainPhone} onChange={set("mainPhone")} />
        </label>
        <label>
          אימייל ליצירת קשר
          <input type="email" dir="ltr" value={values.contactEmail} onChange={set("contactEmail")} />
        </label>
        <CustomFieldInputs defs={defs.data ?? []} values={custom} onChange={setCustom} />
        <FormFooter busy={save.busy} error={save.error} saved={save.saved} onCancel={onCancel} />
      </form>
      <CustomFieldsManager entity="clients" defs={defs.data ?? []} onChanged={defs.reload} />
    </section>
  );
}

/** מסך פרטי לקוח: עריכת הפרטים, אנשי קשר ולומדות הלקוח. */
function ClientDetail({
  client: initial,
  onBack,
  onOpenLomda,
  onCreateLomda,
}: {
  client: Client;
  onBack: () => void;
  onOpenLomda: (lomdaId: string) => void;
  onCreateLomda: (clientId: string) => void;
}) {
  const [client, setClient] = useState(initial);
  const [addingContact, setAddingContact] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const contacts = useApi<Contact[]>(`/clients/${client.id}/contacts`);
  const lomdas = useApi<Lomda[]>(`/lomdas?clientId=${encodeURIComponent(client.id)}`);
  const updates = useApi<ClientUpdate[]>(`/clients/${client.id}/updates`);

  function onDelete() {
    if (!window.confirm(`למחוק לצמיתות את הלקוח "${client.name}"?`)) return;
    setDeleting(true);
    setDeleteError(null);
    apiFetch(`/clients/${client.id}`, { method: "DELETE" })
      .then(() => onBack())
      .catch((err: unknown) => {
        setDeleting(false);
        setDeleteError(err instanceof Error ? err.message : String(err));
      });
  }

  return (
    <>
      <div className="toolbar">
        <button type="button" className="secondary" onClick={onBack}>
          חזרה לרשימה
        </button>
        <button type="button" className="danger" onClick={onDelete} disabled={deleting}>
          {deleting ? "מוחק..." : "מחיקת לקוח"}
        </button>
      </div>
      {deleteError && (
        <p className="error" role="alert">
          שגיאה במחיקה: {deleteError}
        </p>
      )}

      <div className="toolbar">
        <OpenClientHistoryButton clientId={client.id} label="היסטוריה מלאה של הלקוח" />
      </div>

      <ClientForm client={client} onSaved={setClient} />

      <SendEmailCard client={client} onSent={() => updates.reload()} />

      <EmailTagCard kind="clients" id={client.id} />

      <ClientEmailsSection clientId={client.id} />

      <section className="card">
        <h2>לומדות הלקוח</h2>
        <button type="button" className="btn-cta-green" onClick={() => onCreateLomda(client.id)}>
          ✓ פתח לומדה
        </button>
        <Status state={lomdas}>
          {(rows) =>
            rows.length === 0 ? (
              <p className="muted">אין לומדות ללקוח זה.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>סוג לומדה</th>
                    <th>סטטוס</th>
                    <th>תחילת רישיון</th>
                    <th>סיום רישיון</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((l) => (
                    <tr key={l.id} className="row-link" onClick={() => onOpenLomda(l.id)}>
                      <td>{l.type}</td>
                      <td>{l.status}</td>
                      <td>{formatDate(l.licenseStartDate)}</td>
                      <td>{formatDate(l.licenseEndDate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          }
        </Status>
      </section>

      {(lomdas.data?.length ?? 0) > 0 && (
        <RenewalCard<{ renewed: number }>
          title="חידוש כל הלומדות של הלקוח"
          endpoint={`/clients/${client.id}/renew-lomdas`}
          onRenewed={(result) => {
            lomdas.reload();
            return `${result.renewed} לומדות חודשו.`;
          }}
        />
      )}

      <ClientFiles clientId={client.id} />

      <section className="card">
        <div className="section-head">
          <h2>אנשי קשר</h2>
          <button type="button" onClick={() => setAddingContact((v) => !v)}>
            {addingContact ? "סגירה" : "הוספת איש קשר"}
          </button>
        </div>
        {addingContact && (
          <ContactForm
            clientId={client.id}
            onSaved={() => {
              setAddingContact(false);
              contacts.reload();
            }}
            onCancel={() => setAddingContact(false)}
          />
        )}
        <Status state={contacts}>
          {(rows) =>
            rows.length === 0 ? (
              <p className="muted">אין אנשי קשר ללקוח זה.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>שם</th>
                    <th>תפקיד</th>
                    <th>טלפון</th>
                    <th>אימייל</th>
                    <th>איש קשר ראשי</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((c) => (
                    <tr key={c.id}>
                      <td>{c.name}</td>
                      <td>{c.role ?? "—"}</td>
                      <td dir="ltr">{c.phone ?? "—"}</td>
                      <td dir="ltr">{c.email ?? "—"}</td>
                      <td>{c.isPrimary ? "כן" : "לא"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          }
        </Status>
      </section>

      <section className="card">
        <h2>עדכונים</h2>
        <ClientUpdateForm clientId={client.id} onSaved={() => updates.reload()} />
        <Status state={updates}>{(rows) => <ClientUpdateLog rows={rows} />}</Status>
      </section>
    </>
  );
}

type ClientEmail = {
  id: string;
  subject: string;
  from: string;
  to: string;
  date: string | null;
  snippet: string;
  direction: "sent" | "received";
};

/** היסטוריית מיילים של הלקוח - מיילים שסונכרנו מ-Gmail לפי תג הלקוח (לקריאה בלבד). */
function ClientEmailsSection({ clientId }: { clientId: string }) {
  const emails = useApi<ClientEmail[]>(`/clients/${clientId}/emails`);
  const [replyingId, setReplyingId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [replyBusy, setReplyBusy] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);

  function startReply(m: ClientEmail) {
    setReplyingId(m.id);
    setReplyText("");
    setReplyError(null);
  }

  async function sendReply(m: ClientEmail) {
    if (!replyText.trim()) return;
    setReplyBusy(true);
    setReplyError(null);
    try {
      await sendJson("/gmail/reply", "POST", { clientId, emailId: m.id, body: replyText.trim() });
      setReplyingId(null);
      setReplyText("");
      emails.reload();
    } catch (err) {
      setReplyError(err instanceof Error ? err.message : String(err));
    } finally {
      setReplyBusy(false);
    }
  }

  return (
    <section className="card">
      <h2>היסטוריית מיילים</h2>
      <Status state={emails}>
        {(rows) =>
          rows.length === 0 ? (
            <p className="muted">אין מיילים שמורים ללקוח. מיילים שנשלחים או מגיעים לכתובת התג של הלקוח יופיעו כאן אחרי הסנכרון.</p>
          ) : (
            <ul className="client-email-list">
              {rows.map((m) => (
                <li key={m.id}>
                  <div className="client-email-head">
                    <span className="status-pill">{m.direction === "sent" ? "נשלח" : "התקבל"}</span>
                    <span className="muted">{formatDate(m.date)}</span>
                  </div>
                  <strong>{m.subject || "(ללא נושא)"}</strong>
                  <div className="muted" dir="ltr">
                    {m.direction === "sent" ? `אל: ${m.to}` : `מאת: ${m.from}`}
                  </div>
                  {m.snippet && <p>{m.snippet}</p>}
                  {replyingId === m.id ? (
                    <div className="client-email-reply">
                      <textarea
                        rows={4}
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder="כתוב את התשובה..."
                      />
                      {replyError && (
                        <p className="error" role="alert">
                          {replyError}
                        </p>
                      )}
                      <div className="form-actions">
                        <button type="button" onClick={() => sendReply(m)} disabled={replyBusy || !replyText.trim()}>
                          {replyBusy ? "שולח..." : "שליחת תשובה"}
                        </button>
                        <button type="button" className="secondary" onClick={() => setReplyingId(null)} disabled={replyBusy}>
                          ביטול
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button type="button" className="secondary" onClick={() => startReply(m)}>
                      השב
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )
        }
      </Status>
    </section>
  );
}

type SendEmailValues = { subject: string; text: string };

/** שליחת מייל ללקוח מתוך האפליקציה, עם תיעוד אוטומטי ביומן העדכונים. */
function SendEmailCard({ client, onSent }: { client: Client; onSent: () => void }) {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<SendEmailValues>({ subject: "", text: "" });
  const save = useSubmit();

  const set = (key: keyof SendEmailValues) => (e: ChangeEvent<FormFieldElement>) => {
    const value = e.target.value;
    setValues((v) => ({ ...v, [key]: value }));
  };

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    save.submit(async () => {
      await sendJson(`/clients/${client.id}/send-email`, "POST", {
        subject: values.subject.trim(),
        text: values.text.trim(),
      });
      setValues({ subject: "", text: "" });
      setOpen(false);
      onSent();
    });
  }

  if (!client.contactEmail) {
    return (
      <section className="card">
        <h2>שליחת מייל</h2>
        <p className="muted">אין כתובת מייל ליצירת קשר ללקוח. ניתן להוסיף אותה למעלה בטופס הלקוח.</p>
      </section>
    );
  }

  return (
    <section className="card">
      <h2>שליחת מייל</h2>
      <button type="button" className="email-link" onClick={() => setOpen((v) => !v)}>
        ✉ {client.contactEmail}
      </button>
      {open && (
        <form className="form-grid subform" onSubmit={onSubmit}>
          <label className="wide">
            נושא *
            <input value={values.subject} onChange={set("subject")} required />
          </label>
          <label className="wide">
            תוכן *
            <textarea value={values.text} onChange={set("text")} required rows={5} />
          </label>
          <FormFooter busy={save.busy} error={save.error} saved={save.saved} submitLabel="שליחה" busyLabel="שולח..." onCancel={() => setOpen(false)} />
        </form>
      )}
    </section>
  );
}

/** קבצי הלקוח (למשל הצעת מחיר), מועלים ישירות ל-Firebase Storage ומתועדים ב-API. */
function ClientFiles({ clientId }: { clientId: string }) {
  const files = useApi<ClientFile[]>(`/clients/${clientId}/files`);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const path = `clients/${clientId}/files/${crypto.randomUUID()}-${file.name}`;
      await uploadBytes(storageRef(storage, path), file, { contentType: file.type || undefined });
      await sendJson<ClientFile>(`/clients/${clientId}/files`, "POST", {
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

  async function onDownload(f: ClientFile) {
    setError(null);
    try {
      const url = await getDownloadURL(storageRef(storage, f.storagePath));
      window.open(url, "_blank");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function onDelete(f: ClientFile) {
    if (!window.confirm(`למחוק את הקובץ "${f.name}"?`)) return;
    setError(null);
    try {
      await apiFetch(`/clients/${clientId}/files/${f.id}`, { method: "DELETE" });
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
            <p className="muted">אין קבצים ללקוח זה.</p>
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

/** יומן עדכונים: מציג רק את העדכון האחרון, עם אפשרות הרחבה לראות את כל ההיסטוריה. */
function ClientUpdateLog({ rows }: { rows: ClientUpdate[] }) {
  const [expanded, setExpanded] = useState(false);

  if (rows.length === 0) {
    return <p className="muted">אין עדכונים עדיין.</p>;
  }

  const visible = expanded ? rows : rows.slice(0, 1);

  return (
    <>
      <ul className="update-log">
        {visible.map((u) => (
          <li key={u.id}>
            <span className="update-log-date">
              {formatDate(u.date)}
              {u.authorName ? ` · ${u.authorName}` : ""}
            </span>
            <span className="update-log-text">{u.text}</span>
          </li>
        ))}
      </ul>
      {rows.length > 1 && (
        <button type="button" className="secondary" onClick={() => setExpanded((v) => !v)}>
          {expanded ? "הצגת העדכון האחרון בלבד" : `הצגת כל ההיסטוריה (${rows.length})`}
        </button>
      )}
    </>
  );
}

type ContactValues = { name: string; role: string; phone: string; email: string };

/** הוספת איש קשר ללקוח. */
function ContactForm({
  clientId,
  onSaved,
  onCancel,
}: {
  clientId: string;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [values, setValues] = useState<ContactValues>({ name: "", role: "", phone: "", email: "" });
  const [isPrimary, setIsPrimary] = useState(false);
  const save = useSubmit();

  const set = (key: keyof ContactValues) => (e: ChangeEvent<FormFieldElement>) => {
    const value = e.target.value;
    setValues((v) => ({ ...v, [key]: value }));
  };

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const payload = {
      name: values.name.trim(),
      role: emptyToNull(values.role),
      phone: emptyToNull(values.phone),
      email: emptyToNull(values.email),
      isPrimary,
    };
    save.submit(async () => {
      await sendJson<Contact>(`/clients/${clientId}/contacts`, "POST", payload);
      onSaved();
    });
  }

  return (
    <form className="form-grid subform" onSubmit={onSubmit}>
      <label>
        שם *
        <input value={values.name} onChange={set("name")} required />
      </label>
      <label>
        תפקיד
        <input value={values.role} onChange={set("role")} />
      </label>
      <label>
        טלפון
        <input type="tel" dir="ltr" value={values.phone} onChange={set("phone")} />
      </label>
      <label>
        אימייל
        <input type="email" dir="ltr" value={values.email} onChange={set("email")} />
      </label>
      <label className="check">
        <input type="checkbox" checked={isPrimary} onChange={(e) => setIsPrimary(e.target.checked)} />
        איש קשר ראשי (מקבל התראות חידוש)
      </label>
      <FormFooter busy={save.busy} error={save.error} saved={false} onCancel={onCancel} />
    </form>
  );
}

type ClientUpdateValues = { date: string; text: string };

/** הוספת עדכון חופשי עם תאריך ליומן המעקב של הלקוח. */
function ClientUpdateForm({ clientId, onSaved }: { clientId: string; onSaved: () => void }) {
  const today = new Date().toISOString().slice(0, 10);
  const [values, setValues] = useState<ClientUpdateValues>({ date: today, text: "" });
  const save = useSubmit();

  const set = (key: keyof ClientUpdateValues) => (e: ChangeEvent<FormFieldElement>) => {
    const value = e.target.value;
    setValues((v) => ({ ...v, [key]: value }));
  };

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const payload = { date: values.date, text: values.text.trim() };
    save.submit(async () => {
      await sendJson(`/clients/${clientId}/updates`, "POST", payload);
      setValues({ date: today, text: "" });
      onSaved();
    });
  }

  return (
    <form className="form-grid subform" onSubmit={onSubmit}>
      <label>
        תאריך *
        <input type="date" value={values.date} onChange={set("date")} required />
      </label>
      <label className="wide">
        עדכון *
        <textarea value={values.text} onChange={set("text")} required rows={2} />
      </label>
      <FormFooter busy={save.busy} error={save.error} saved={save.saved} />
    </form>
  );
}
