import { useEffect, useRef, useState, type FormEvent, type ReactElement } from "react";
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import { auth } from "./firebase";
import type { Client, Lead, Role } from "./types";
import { ClientsScreen } from "./screens/ClientsScreen";
import { ClientHistoryProvider } from "./screens/ClientHistory";
import { GlobalSearch } from "./screens/GlobalSearch";
import { DashboardScreen, QuickAddButton, type MetricTarget } from "./screens/DashboardScreen";
import { LeadsScreen } from "./screens/LeadsScreen";
import { LomdasScreen, type LomdaPreset } from "./screens/LomdasScreen";
import { NotificationsBell } from "./screens/NotificationsBell";
import { SalesResourcesScreen } from "./screens/SalesResourcesScreen";
import { TasksScreen } from "./screens/TasksScreen";
import { UsersScreen } from "./screens/UsersScreen";

type View = "dashboard" | "leads" | "clients" | "lomdas" | "tasks" | "resources" | "users";

const INACTIVITY_LOGOUT_MS = 30 * 60 * 1000;
const ACTIVITY_EVENTS = ["mousedown", "mousemove", "keydown", "touchstart", "scroll"] as const;

function IconDashboard() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="3" y="3" width="7" height="9" rx="1.5" />
      <rect x="14" y="3" width="7" height="5" rx="1.5" />
      <rect x="14" y="12" width="7" height="9" rx="1.5" />
      <rect x="3" y="16" width="7" height="5" rx="1.5" />
    </svg>
  );
}

function IconLeads() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M12 3v12" />
      <path d="M6 9l6-6 6 6" />
      <path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
    </svg>
  );
}

function IconClients() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="9" cy="8" r="3" />
      <path d="M2 20c0-3.3 3.1-6 7-6s7 2.7 7 6" />
      <circle cx="17" cy="8" r="2.5" />
      <path d="M16.5 14.3c2.6.6 4.5 2.7 4.5 5.7" />
    </svg>
  );
}

function IconLomdas() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5v-15Z" />
      <path d="M8 3v15" />
    </svg>
  );
}

function IconTasks() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M9 11l2 2 4-4" />
      <rect x="3" y="4" width="18" height="17" rx="2" />
      <path d="M8 2v4" />
      <path d="M16 2v4" />
    </svg>
  );
}

function IconResources() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" />
      <path d="M8 8h8" />
      <path d="M8 12h8" />
      <path d="M8 16h5" />
    </svg>
  );
}

function IconUsers() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="9" cy="7" r="3.2" />
      <path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" />
      <circle cx="18" cy="8" r="2.2" />
      <path d="M15.5 14.5c2.4.5 4.5 2.4 4.5 5.5" />
    </svg>
  );
}

function IconLogout() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M15 17l5-5-5-5" />
      <path d="M20 12H9" />
      <path d="M12 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h6" />
    </svg>
  );
}

function IconMenu() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M4 6h16" />
      <path d="M4 12h16" />
      <path d="M4 18h16" />
    </svg>
  );
}

function IconRefresh() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M21 12a9 9 0 0 1-15.4 6.4L3 16" />
      <path d="M3 12a9 9 0 0 1 15.4-6.4L21 8" />
      <path d="M21 3v5h-5" />
      <path d="M3 21v-5h5" />
    </svg>
  );
}

const TABS: { view: View; label: string; icon: () => ReactElement }[] = [
  { view: "dashboard", label: "דשבורד", icon: IconDashboard },
  { view: "leads", label: "לידים", icon: IconLeads },
  { view: "clients", label: "לקוחות", icon: IconClients },
  { view: "lomdas", label: "לומדות", icon: IconLomdas },
  { view: "tasks", label: "משימות", icon: IconTasks },
  { view: "resources", label: "חומרי עזר", icon: IconResources },
];

/** הלשוניות שמופיעות בסרגל התחתון בסלולר (השאר בתפריט המגירה). */
const BOTTOM_NAV_VIEWS: View[] = ["dashboard", "leads", "clients", "lomdas"];

// לשונית ניהול משתמשים - מוצגת רק לאדמין
const USERS_TAB: { view: View; label: string; icon: () => ReactElement } = {
  view: "users",
  label: "משתמשים",
  icon: IconUsers,
};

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
        <img src="/branding/aluma-logo.png" alt="אלומה הדרכות" className="login-logo" />
        <h1>מערכת ניהול לקוחות</h1>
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

function Shell({ role, user }: { role: Role | null; user: User }) {
  const [view, setView] = useState<View>("dashboard");
  // לומדה שנפתחה מתוך מסך לקוח - נטענת בלשונית הלומדות
  const [lomdaId, setLomdaId] = useState<string | null>(null);
  // ליד שנפתח מתוך הדשבורד - נטען בלשונית הלידים
  const [openLead, setOpenLead] = useState<Lead | null>(null);
  // לקוח שנפתח מתוך החיפוש הכללי - נטען בלשונית הלקוחות
  const [openClient, setOpenClient] = useState<Client | null>(null);
  // סינון ראשוני שמגיע מכרטיסי המדדים בדשבורד
  const [leadPreset, setLeadPreset] = useState<string | null>(null);
  const [lomdaPreset, setLomdaPreset] = useState<LomdaPreset | null>(null);
  // לקוח שעבורו נפתח טופס "לומדה חדשה" מתוך מסך הלקוח
  const [createLomdaForClientId, setCreateLomdaForClientId] = useState<string | null>(null);
  // יצירה מהירה מהדשבורד: "ליד חדש" או "לקוח חדש"
  const [quickAdd, setQuickAdd] = useState<"lead" | "client" | "lomda" | null>(null);
  // תפריט הניווט בצד - פתוח כברירת מחדל רק במסכים רחבים (נסגר אוטומטית במובייל)
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // היסטוריית המסכים לכפתור "חזרה": כל מעבר בין מסכים דוחף את המסך שממנו יצאנו
  const [navStack, setNavStack] = useState<View[]>([]);
  const prevView = useRef<View>("dashboard");
  const skipPush = useRef(false);
  const tabs = role === "admin" ? [...TABS, USERS_TAB] : TABS;

  useEffect(() => {
    if (prevView.current !== view && !skipPush.current) {
      const from = prevView.current;
      setNavStack((s) => [...s, from]);
    }
    skipPush.current = false;
    prevView.current = view;
  }, [view]);

  // חזרה: קודם סוגרים פריט שנפתח (לומדה/ליד/לקוח/טופס), ואחר כך חוזרים למסך הקודם
  function goBack() {
    if (lomdaId || openLead || openClient || createLomdaForClientId || quickAdd) {
      setLomdaId(null);
      setOpenLead(null);
      setOpenClient(null);
      setCreateLomdaForClientId(null);
      setQuickAdd(null);
      return;
    }
    const prev = navStack[navStack.length - 1] ?? "dashboard";
    setNavStack((s) => s.slice(0, -1));
    if (prev !== view) skipPush.current = true;
    setLeadPreset(null);
    setLomdaPreset(null);
    setView(prev);
    setSidebarOpen(false);
  }

  // כרטיס מדד בדשבורד: "לידים חדשים" פותח לידים בסטטוס ליד חדש, והשאר פותחים לומדות מסוננות
  function openFromMetric(target: MetricTarget) {
    setLomdaId(null);
    setOpenLead(null);
    setOpenClient(null);
    setCreateLomdaForClientId(null);
    setQuickAdd(null);
    setSidebarOpen(false);
    if (target === "newLeads") {
      setLeadPreset("ליד חדש");
      setView("leads");
    } else {
      setLomdaPreset(target);
      setView("lomdas");
    }
  }

  function openClientFromSearch(client: Client) {
    setLomdaId(null);
    setOpenLead(null);
    setOpenClient(client);
    setView("clients");
    setSidebarOpen(false);
  }

  function changeView(next: View) {
    setLomdaId(null);
    setOpenLead(null);
    setOpenClient(null);
    setLeadPreset(null);
    setLomdaPreset(null);
    setCreateLomdaForClientId(null);
    setQuickAdd(null);
    setView(next);
    setSidebarOpen(false);
  }

  function openLomda(id: string) {
    setLomdaId(id);
    setView("lomdas");
    setSidebarOpen(false);
  }

  function openLeadFromDashboard(lead: Lead) {
    setOpenLead(lead);
    setView("leads");
    setSidebarOpen(false);
  }

  function createLomdaForClient(clientId: string) {
    setLomdaId(null);
    setCreateLomdaForClientId(clientId);
    setView("lomdas");
  }

  function quickAddFromDashboard(kind: "lead" | "client" | "lomda") {
    setQuickAdd(kind);
    setLomdaId(null);
    setView(kind === "lead" ? "leads" : kind === "client" ? "clients" : "lomdas");
  }

  return (
    <div className="app-shell">
      {sidebarOpen && <div className="sidebar-backdrop" onClick={() => setSidebarOpen(false)} />}

      <aside className={"sidebar" + (sidebarOpen ? " open" : "")}>
        <div className="drawer-head">
          <button type="button" className="drawer-close" onClick={() => setSidebarOpen(false)} aria-label="סגירת תפריט">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12h14" />
              <path d="M12 5l7 7-7 7" />
            </svg>
          </button>
          <h2 className="drawer-title">תפריט</h2>
        </div>
        <div className="sidebar-brand">
          <img src="/branding/aluma-logo.png" alt="אלומה הדרכות" className="sidebar-logo" />
        </div>
        <nav className="sidebar-nav">
          {tabs.map((t) => (
            <button
              key={t.view}
              type="button"
              className={"nav-item" + (view === t.view ? " active" : "")}
              aria-current={view === t.view ? "page" : undefined}
              onClick={() => changeView(t.view)}
            >
              <t.icon />
              {t.label}
            </button>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="sidebar-user">
            <span className="sidebar-avatar">{(user.displayName ?? user.email ?? "?").trim().charAt(0).toUpperCase()}</span>
            <span>
              שלום,
              <strong>{user.displayName ?? user.email}</strong>
            </span>
          </div>
          <button type="button" onClick={() => signOut(auth)}>
            <IconLogout />
            יציאה
          </button>
        </div>
      </aside>

      {/* סרגל ניווט תחתון בסלולר - ארבע הלשוניות המרכזיות. שאר המסכים בתפריט המגירה. */}
      <nav className="bottom-nav" aria-label="ניווט ראשי">
        {TABS.filter((t) => BOTTOM_NAV_VIEWS.includes(t.view)).map((t) => (
          <button
            key={t.view}
            type="button"
            className={"bottom-nav-item" + (view === t.view ? " active" : "")}
            aria-current={view === t.view ? "page" : undefined}
            onClick={() => changeView(t.view)}
          >
            <t.icon />
            <span>{t.label}</span>
          </button>
        ))}
      </nav>

      <main className="main">
        <div className="topbar">
          {/* כפתור התפריט ראשון - בצד ימין (RTL) */}
          <button type="button" className="menu-toggle secondary" onClick={() => setSidebarOpen(true)} aria-label="פתיחת תפריט">
            <IconMenu />
          </button>
          <GlobalSearch
            onOpenLead={openLeadFromDashboard}
            onOpenClient={openClientFromSearch}
            onOpenLomda={openLomda}
          />
          <NotificationsBell onOpenLead={openLeadFromDashboard} />
          <button
            type="button"
            className="refresh-toggle secondary"
            onClick={() => window.location.reload()}
            aria-label="רענון"
            title="רענון"
          >
            <IconRefresh />
          </button>
        </div>
        {/* כפתור "+" להוספה מהירה - זמין בכל המסכים */}
        <QuickAddButton onAdd={quickAddFromDashboard} />
        {(view !== "dashboard" || navStack.length > 0 || lomdaId || openLead || openClient) && (
          <button type="button" className="back-button secondary" onClick={goBack}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M5 12h14" />
              <path d="M12 5l7 7-7 7" />
            </svg>
            חזרה
          </button>
        )}
        {view === "dashboard" && (
          <DashboardScreen
            onOpenLead={openLeadFromDashboard}
            onOpenLomda={openLomda}
            onMetricOpen={openFromMetric}
          />
        )}
        {view === "leads" && (
          <LeadsScreen
            openLead={openLead}
            onLeadOpened={() => setOpenLead(null)}
            startNew={quickAdd === "lead"}
            onStartNewHandled={() => setQuickAdd(null)}
            presetStatus={leadPreset}
          />
        )}
        {view === "clients" && (
          <ClientsScreen
            onOpenLomda={openLomda}
            onCreateLomda={createLomdaForClient}
            startNew={quickAdd === "client"}
            onStartNewHandled={() => setQuickAdd(null)}
            openClient={openClient}
            onClientOpened={() => setOpenClient(null)}
          />
        )}
        {view === "lomdas" && (
          <LomdasScreen
            selectedId={lomdaId}
            onSelect={setLomdaId}
            createForClientId={createLomdaForClientId}
            onCreateHandled={() => setCreateLomdaForClientId(null)}
            preset={lomdaPreset}
            startNew={quickAdd === "lomda"}
            onStartNewHandled={() => setQuickAdd(null)}
            onOpenClient={openClientFromSearch}
          />
        )}
        {view === "tasks" && <TasksScreen onOpenLomda={openLomda} />}
        {view === "resources" && <SalesResourcesScreen />}
        {view === "users" && role === "admin" && <UsersScreen />}
      </main>
    </div>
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

  /** logout אוטומטי אחרי 30 דקות ללא פעילות (עכבר/מקלדת/מגע/גלילה). */
  useEffect(() => {
    if (!user) return;
    let timer: ReturnType<typeof setTimeout>;
    function resetTimer() {
      clearTimeout(timer);
      timer = setTimeout(() => signOut(auth), INACTIVITY_LOGOUT_MS);
    }
    ACTIVITY_EVENTS.forEach((e) => window.addEventListener(e, resetTimer));
    resetTimer();
    return () => {
      clearTimeout(timer);
      ACTIVITY_EVENTS.forEach((e) => window.removeEventListener(e, resetTimer));
    };
  }, [user]);

  if (user === undefined) return <div className="center"><p className="muted">טוען...</p></div>;
  return user ? (
    <ClientHistoryProvider>
      <Shell role={role} user={user} />
    </ClientHistoryProvider>
  ) : (
    <SignIn />
  );
}
