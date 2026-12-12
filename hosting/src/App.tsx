import { useEffect, useState, type FormEvent } from "react";
import { onAuthStateChanged, signInWithEmailAndPassword, signOut, type User } from "firebase/auth";
import { auth } from "./firebase";
import { ClientsScreen } from "./screens/ClientsScreen";
import { DashboardScreen } from "./screens/DashboardScreen";
import { LeadsScreen } from "./screens/LeadsScreen";
import { LomdasScreen } from "./screens/LomdasScreen";

type View = "dashboard" | "leads" | "clients" | "lomdas";

const TABS: { view: View; label: string }[] = [
  { view: "dashboard", label: "דשבורד" },
  { view: "leads", label: "לידים" },
  { view: "clients", label: "לקוחות" },
  { view: "lomdas", label: "לומדות" },
];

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

function Shell() {
  const [view, setView] = useState<View>("dashboard");
  // לומדה שנפתחה מתוך מסך לקוח - נטענת בלשונית הלומדות
  const [lomdaId, setLomdaId] = useState<string | null>(null);

  function changeView(next: View) {
    setLomdaId(null);
    setView(next);
  }

  function openLomda(id: string) {
    setLomdaId(id);
    setView("lomdas");
  }

  return (
    <main className="dashboard">
      <header className="topbar">
        <div className="brand-nav">
          <h1>Aluma CRM</h1>
          <nav className="tabs">
            {TABS.map((t) => (
              <button
                key={t.view}
                type="button"
                className={"tab" + (view === t.view ? " active" : "")}
                aria-current={view === t.view ? "page" : undefined}
                onClick={() => changeView(t.view)}
              >
                {t.label}
              </button>
            ))}
          </nav>
        </div>
        <button type="button" className="secondary" onClick={() => signOut(auth)}>
          יציאה
        </button>
      </header>

      {view === "dashboard" && <DashboardScreen />}
      {view === "leads" && <LeadsScreen />}
      {view === "clients" && <ClientsScreen onOpenLomda={openLomda} />}
      {view === "lomdas" && <LomdasScreen selectedId={lomdaId} onSelect={setLomdaId} />}
    </main>
  );
}

export default function App() {
  // undefined = טרם נבדק מצב ההתחברות
  const [user, setUser] = useState<User | null | undefined>(undefined);

  useEffect(() => onAuthStateChanged(auth, setUser), []);

  if (user === undefined) return <div className="center"><p className="muted">טוען...</p></div>;
  return user ? <Shell /> : <SignIn />;
}
