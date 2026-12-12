import { useEffect, useState, type FormEvent } from "react";
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import { auth } from "./firebase";
import type { Role } from "./types";
import { ClientsScreen } from "./screens/ClientsScreen";
import { DashboardScreen } from "./screens/DashboardScreen";
import { LeadsScreen } from "./screens/LeadsScreen";
import { LomdasScreen } from "./screens/LomdasScreen";
import { UsersScreen } from "./screens/UsersScreen";

type View = "dashboard" | "leads" | "clients" | "lomdas" | "users";

const TABS: { view: View; label: string }[] = [
  { view: "dashboard", label: "דשבורד" },
  { view: "leads", label: "לידים" },
  { view: "clients", label: "לקוחות" },
  { view: "lomdas", label: "לומדות" },
];

// לשונית ניהול משתמשים - מוצגת רק לאדמין
const USERS_TAB: { view: View; label: string } = { view: "users", label: "משתמשים" };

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

  async function onGoogleSignIn() {
    setError(null);
    setBusy(true);
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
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
        <div className="divider">או</div>
        <button type="button" className="secondary" onClick={onGoogleSignIn} disabled={busy}>
          התחברות עם Google
        </button>
        {error && <p className="error" role="alert">{error}</p>}
      </form>
    </div>
  );
}

function Shell({ role }: { role: Role | null }) {
  const [view, setView] = useState<View>("dashboard");
  // לומדה שנפתחה מתוך מסך לקוח - נטענת בלשונית הלומדות
  const [lomdaId, setLomdaId] = useState<string | null>(null);
  const tabs = role === "admin" ? [...TABS, USERS_TAB] : TABS;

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
            {tabs.map((t) => (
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
      {view === "users" && role === "admin" && <UsersScreen />}
    </main>
  );
}

export default function App() {
  // undefined = טרם נבדק מצב ההתחברות
  const [user, setUser] = useState<User | null | undefined>(undefined);
  // null = תפקיד לא ידוע או חסר ב-claim (מתייחסים כלא-אדמין)
  const [role, setRole] = useState<Role | null>(null);

  useEffect(() => onAuthStateChanged(auth, setUser), []);

  useEffect(() => {
    if (!user) {
      setRole(null);
      return;
    }
    let cancelled = false;
    user
      .getIdTokenResult()
      .then((result) => {
        const claim: unknown = result.claims.role;
        if (!cancelled) setRole(claim === "admin" || claim === "sales" ? claim : null);
      })
      .catch(() => {
        if (!cancelled) setRole(null);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  if (user === undefined) return <div className="center"><p className="muted">טוען...</p></div>;
  return user ? <Shell role={role} /> : <SignIn />;
}
