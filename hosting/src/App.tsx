import { useEffect, useState, type FormEvent } from "react";
import { onAuthStateChanged, signInWithEmailAndPassword, signOut, type User } from "firebase/auth";
import { auth } from "./firebase";
import { apiFetch } from "./api";
import type { Client, DashboardSummary, Lead, Lomda } from "./types";

interface ApiState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
}

/** טעינת נתונים מה-API עם מצב טעינה ושגיאה. */
function useApi<T>(path: string): ApiState<T> {
  const [state, setState] = useState<ApiState<T>>({ data: null, error: null, loading: true });

  useEffect(() => {
    let cancelled = false;
    setState({ data: null, error: null, loading: true });
    apiFetch<T>(path)
      .then((data) => {
        if (!cancelled) setState({ data, error: null, loading: false });
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setState({ data: null, error: err instanceof Error ? err.message : String(err), loading: false });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [path]);

  return state;
}

function formatDate(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return isNaN(d.getTime()) ? "—" : d.toLocaleDateString("he-IL");
}

function SignIn() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (err) {
      setError("ההתחברות נכשלה: " + (err instanceof Error ? err.message : String(err)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="center">
      <form className="card login" onSubmit={onSubmit}>
        <h1>Aluma CRM</h1>
        <label>
          אימייל
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" />
        </label>
        <label>
          סיסמה
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="current-password"
          />
        </label>
        <button type="submit" disabled={busy}>
          {busy ? "מתחבר..." : "התחברות"}
        </button>
        {error && <p className="error" role="alert">{error}</p>}
      </form>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: number | undefined }) {
  return (
    <div className="card metric">
      <span className="metric-label">{label}</span>
      <span className="metric-value">{value ?? "—"}</span>
    </div>
  );
}

/** מצב טעינה/שגיאה אחיד לכל טבלה. */
function Status<T>({ state, children }: { state: ApiState<T>; children: (data: T) => React.ReactNode }) {
  if (state.loading) return <p className="muted">טוען...</p>;
  if (state.error) return <p className="error" role="alert">שגיאה: {state.error}</p>;
  if (!state.data) return null;
  return <>{children(state.data)}</>;
}

function Dashboard() {
  const summary = useApi<DashboardSummary>("/dashboard");
  const leads = useApi<Lead[]>("/leads");
  const clients = useApi<Client[]>("/clients");
  const lomdas = useApi<Lomda[]>("/lomdas");

  const clientName = (id: string) => clients.data?.find((c) => c.id === id)?.name ?? id;

  return (
    <main className="dashboard">
      <header className="topbar">
        <h1>Aluma CRM</h1>
        <button type="button" className="secondary" onClick={() => signOut(auth)}>
          יציאה
        </button>
      </header>

      <section className="metrics">
        <Status state={summary}>
          {(s) => (
            <>
              <Metric label="לידים חדשים החודש" value={s.newLeads.count} />
              <Metric label="לומדות לפתוח החודש" value={s.lomdasToOpenThisMonth} />
              <Metric label="לומדות פעילות" value={s.activeLomdas} />
              <Metric label="רישיונות מסתיימים החודש" value={s.licensesEndingThisMonth} />
            </>
          )}
        </Status>
      </section>

      <section className="card">
        <h2>לידים</h2>
        <Status state={leads}>
          {(rows) =>
            rows.length === 0 ? (
              <p className="muted">אין לידים להצגה.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>שם החברה</th>
                    <th>איש קשר</th>
                    <th>טלפון</th>
                    <th>מקור</th>
                    <th>סטטוס</th>
                    <th>נוצר בתאריך</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((l) => (
                    <tr key={l.id}>
                      <td>{l.companyName}</td>
                      <td>{l.contactName ?? "—"}</td>
                      <td dir="ltr">{l.phone ?? "—"}</td>
                      <td>{l.source}</td>
                      <td>{l.status}</td>
                      <td>{formatDate(l.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          }
        </Status>
      </section>

      <section className="card">
        <h2>לקוחות</h2>
        <Status state={clients}>
          {(rows) =>
            rows.length === 0 ? (
              <p className="muted">אין לקוחות להצגה.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>שם</th>
                    <th>ח.פ / עוסק</th>
                    <th>לומדות פעילות</th>
                    <th>נוצר בתאריך</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((c) => (
                    <tr key={c.id}>
                      <td>{c.name}</td>
                      <td dir="ltr">{c.taxId}</td>
                      <td>{summary.data?.activeLomdasByClient[c.id] ?? 0}</td>
                      <td>{formatDate(c.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          }
        </Status>
      </section>

      <section className="card">
        <h2>לומדות</h2>
        <Status state={lomdas}>
          {(rows) =>
            rows.length === 0 ? (
              <p className="muted">אין לומדות להצגה.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>לקוח</th>
                    <th>סוג לומדה</th>
                    <th>מערכת LMS</th>
                    <th>משתמשים</th>
                    <th>סטטוס</th>
                    <th>תחילת רישיון</th>
                    <th>סיום רישיון</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((l) => (
                    <tr key={l.id}>
                      <td>{clientName(l.clientId)}</td>
                      <td>{l.type}</td>
                      <td>{l.lmsSystem}</td>
                      <td>{l.userCount ?? "—"}</td>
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
    </main>
  );
}

export default function App() {
  // undefined = טרם נבדק מצב ההתחברות
  const [user, setUser] = useState<User | null | undefined>(undefined);

  useEffect(() => onAuthStateChanged(auth, setUser), []);

  if (user === undefined) return <div className="center"><p className="muted">טוען...</p></div>;
  return user ? <Dashboard /> : <SignIn />;
}
