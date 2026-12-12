import { useState, type ChangeEvent, type FormEvent } from "react";
import type { Client, Contact, Lomda } from "../types";
import {
  FormFooter,
  Status,
  emptyToNull,
  formatDate,
  sendJson,
  useApi,
  useSubmit,
  type FormFieldElement,
} from "./common";

/** לקוחות: רשימה, יצירה, ומסך פרטי לקוח (אנשי קשר ולומדות). */
export function ClientsScreen({ onOpenLomda }: { onOpenLomda: (lomdaId: string) => void }) {
  const [selected, setSelected] = useState<Client | "new" | null>(null);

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
      />
    );
  }
  return <ClientList onCreate={() => setSelected("new")} onOpen={(c) => setSelected(c)} />;
}

function ClientList({ onCreate, onOpen }: { onCreate: () => void; onOpen: (client: Client) => void }) {
  const clients = useApi<Client[]>("/clients");
  const [search, setSearch] = useState("");

  return (
    <section className="card">
      <div className="section-head">
        <h2>לקוחות</h2>
        <div className="toolbar">
          <label className="filter">
            חיפוש
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="שם או ח.פ..."
            />
          </label>
          <button type="button" onClick={onCreate}>
            לקוח חדש
          </button>
        </div>
      </div>
      <Status state={clients}>
        {(allRows) => {
          const term = search.trim().toLowerCase();
          const rows = term
            ? allRows.filter(
                (c) => c.name.toLowerCase().includes(term) || c.taxId?.toLowerCase().includes(term)
              )
            : allRows;
          return rows.length === 0 ? (
            <p className="muted">{term ? "לא נמצאו לקוחות מתאימים." : "אין לקוחות להצגה."}</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>שם</th>
                  <th>ח.פ / עוסק</th>
                  <th>נוצר בתאריך</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id} className="row-link" onClick={() => onOpen(c)}>
                    <td>{c.name}</td>
                    <td dir="ltr">{c.taxId}</td>
                    <td>{formatDate(c.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          );
        }}
      </Status>
    </section>
  );
}

type ClientValues = { name: string; taxId: string };

/** טופס לקוח: יצירה (ללא client) או עדכון שם/ח.פ. */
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
  });
  const save = useSubmit();

  const set = (key: keyof ClientValues) => (e: ChangeEvent<FormFieldElement>) => {
    const value = e.target.value;
    setValues((v) => ({ ...v, [key]: value }));
  };

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const payload = { name: values.name.trim(), taxId: values.taxId.trim() };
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
        <FormFooter busy={save.busy} error={save.error} saved={save.saved} onCancel={onCancel} />
      </form>
    </section>
  );
}

/** מסך פרטי לקוח: עריכת הפרטים, אנשי קשר ולומדות הלקוח. */
function ClientDetail({
  client: initial,
  onBack,
  onOpenLomda,
}: {
  client: Client;
  onBack: () => void;
  onOpenLomda: (lomdaId: string) => void;
}) {
  const [client, setClient] = useState(initial);
  const [addingContact, setAddingContact] = useState(false);
  const contacts = useApi<Contact[]>(`/clients/${client.id}/contacts`);
  const lomdas = useApi<Lomda[]>(`/lomdas?clientId=${encodeURIComponent(client.id)}`);

  return (
    <>
      <div className="toolbar">
        <button type="button" className="secondary" onClick={onBack}>
          חזרה לרשימה
        </button>
      </div>

      <ClientForm client={client} onSaved={setClient} />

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
        <h2>לומדות הלקוח</h2>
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
