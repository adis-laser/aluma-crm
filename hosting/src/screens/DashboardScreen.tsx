import { useMemo, useState, type ReactElement } from "react";
import type {
  Client,
  DashboardSummary,
  Lead,
  LeadFollowUpLogEntry,
  Lomda,
  LomdaTask,
  RenewalReminderLogEntry,
} from "../types";
import { Status, formatCurrency, formatDate, useApi } from "./common";

const REMINDER_WINDOW_LABEL: Record<RenewalReminderLogEntry["window"], string> = {
  manual: "נשלח ידנית",
  "21": "3 שבועות לפני",
  "7": "שבוע לפני",
};

/** תזכורות חידוש שנשלחו ללקוחות (ידני ואוטומטי), החדשות קודם - "למי נשלחה אתראה". */
function RenewalRemindersSentCard({ onOpenLomda }: { onOpenLomda?: (lomdaId: string) => void }) {
  const entries = useApi<RenewalReminderLogEntry[]>("/dashboard/renewal-reminders-sent?limit=20");

  return (
    <div className="card accent accent-blue">
      <h2>תזכורות חידוש שנשלחו</h2>
      <Status state={entries}>
        {(rows) =>
          rows.length === 0 ? (
            <p className="muted">עדיין לא נשלחו תזכורות חידוש.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>לקוח</th>
                  <th>לומדה</th>
                  <th>סוג</th>
                  <th>נשלח בתאריך</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr
                    key={r.id}
                    className={onOpenLomda ? "row-link" : undefined}
                    onClick={onOpenLomda ? () => onOpenLomda(r.lomdaId) : undefined}
                  >
                    <td>{r.clientName || "—"}</td>
                    <td>{r.lomdaType}</td>
                    <td>{REMINDER_WINDOW_LABEL[r.window]}</td>
                    <td>{formatDate(r.sentAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        }
      </Status>
    </div>
  );
}

/** מיילי פולואפ אוטומטיים שנשלחו ללידים, החדשים קודם - "מי קיבל פולואפ". */
function LeadFollowUpsSentCard() {
  const entries = useApi<LeadFollowUpLogEntry[]>("/dashboard/lead-followups-sent?limit=20");

  return (
    <div className="card accent accent-blue">
      <h2>פולואפ לידים שנשלח</h2>
      <Status state={entries}>
        {(rows) =>
          rows.length === 0 ? (
            <p className="muted">עדיין לא נשלחו מיילי פולואפ.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>חברה</th>
                  <th>איש קשר</th>
                  <th>פנייה</th>
                  <th>נשלח בתאריך</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>{r.companyName || "—"}</td>
                    <td>{r.contactName ?? "—"}</td>
                    <td>{r.step} מתוך 3</td>
                    <td>{formatDate(r.sentAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        }
      </Status>
    </div>
  );
}

const MONTH_NAMES = [
  "ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני",
  "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר",
];

type Tone = "orange" | "pink" | "green" | "blue" | "purple" | "teal";

const STATUS_TONES: Record<string, Tone> = {
  "יצירת לומדה וביצוע התאמות": "blue",
  "בדיקת מערכות": "teal",
  "פעיל": "green",
  "לא פעיל": "pink",
  "בשירות": "purple",
  "יצירה ללא אוטומציה": "orange",
  "נדרש לחדש": "pink",
  "חידוש לומדה": "orange",
  "נשלח מייל עם הצעה לחידוש": "purple",
};

const RENEWAL_STATUSES = new Set<string>(["נדרש לחדש", "חידוש לומדה", "נשלח מייל עם הצעה לחידוש"]);

function daysUntil(iso: string): number {
  return Math.round((new Date(iso).getTime() - Date.now()) / 86400000);
}

/** הכנסה: סכום annualPrice של לומדות שתחילת הרישיון שלהן נופלת בשנה/חודש הנבחרים, עם גרף חודשי. */
function RevenueCard({ lomdas }: { lomdas: Lomda[] }) {
  const years = useMemo(() => {
    const set = new Set<number>([new Date().getFullYear()]);
    for (const l of lomdas) {
      const d = new Date(l.licenseStartDate);
      if (!isNaN(d.getTime())) set.add(d.getFullYear());
    }
    return Array.from(set).sort((a, b) => b - a);
  }, [lomdas]);

  const [year, setYear] = useState(() => new Date().getFullYear());
  const [month, setMonth] = useState<number | "all">("all"); // 0-11, או "all" לכל השנה

  const byMonth = useMemo(() => {
    const totals = Array(12).fill(0) as number[];
    for (const l of lomdas) {
      const d = new Date(l.licenseStartDate);
      if (!isNaN(d.getTime()) && d.getFullYear() === year) {
        totals[d.getMonth()] += l.annualPrice ?? 0;
      }
    }
    return totals;
  }, [lomdas, year]);

  const matchCount = useMemo(
    () =>
      lomdas.filter((l) => {
        const d = new Date(l.licenseStartDate);
        if (isNaN(d.getTime()) || d.getFullYear() !== year) return false;
        return month === "all" || d.getMonth() === month;
      }).length,
    [lomdas, year, month]
  );

  const total = month === "all" ? byMonth.reduce((a, b) => a + b, 0) : byMonth[month];
  const maxMonth = Math.max(1, ...byMonth);

  return (
    <div className="card accent accent-purple">
      <div className="section-head">
        <h2>הכנסה</h2>
        <div className="filter">
          <select value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="card metric tone-purple">
        <span className="metric-icon">
          <MetricIcon tone="purple" />
        </span>
        <span className="metric-body">
          <span className="metric-label">
            הכנסה לפי תחילת רישיון {month === "all" ? `- ${year}` : `- ${MONTH_NAMES[month]} ${year}`}
          </span>
          <span className="metric-value">{formatCurrency(total)}</span>
        </span>
      </div>
      <p className="muted">{matchCount} לומדות בתקופה זו. לחצו על חודש לסינון.</p>
      <div className="revenue-chart">
        {MONTH_NAMES.map((name, i) => (
          <button
            key={i}
            type="button"
            className={"revenue-bar" + (month === i ? " active" : "")}
            onClick={() => setMonth(month === i ? "all" : i)}
            title={`${name} ${year}: ${formatCurrency(byMonth[i])}`}
          >
            <span className="revenue-bar-track">
              <span
                className="revenue-bar-fill"
                style={{ height: `${(byMonth[i] / maxMonth) * 100}%` }}
              />
            </span>
            <span className="revenue-bar-label">{name.slice(0, 3)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** צבעי הפלטה הצבעונית (כמו בכרטיסי הדשבורד) לפרוסות הגרף העגול. */
const PIE_COLORS = [
  "#4360e1", "#158ea5", "#63dca2", "#ff527a", "#c9962e",
  "#8c97ff", "#8ee466", "#2fa58a", "#a2eaeb",
];

/** פילוח לומדות לפי סטטוס, כגרף עיגול עם מקרא. */
function StatusBreakdown({ lomdas }: { lomdas: Lomda[] }) {
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of lomdas) map.set(l.status, (map.get(l.status) ?? 0) + 1);
    return Array.from(map.entries())
      .map(([status, count]) => ({ status, count }))
      .sort((a, b) => b.count - a.count);
  }, [lomdas]);
  const total = counts.reduce((sum, c) => sum + c.count, 0);

  // חישוב הפרוסות: מתחילים מלמעלה (-90°) ועוברים עם כיוון השעון
  let angle = -Math.PI / 2;
  const slices = counts.map((c, i) => {
    const sweep = total > 0 ? (c.count / total) * Math.PI * 2 : 0;
    const start = angle;
    const end = angle + sweep;
    angle = end;
    const r = 50;
    const cx = 50;
    const cy = 50;
    const x0 = cx + r * Math.cos(start);
    const y0 = cy + r * Math.sin(start);
    const x1 = cx + r * Math.cos(end);
    const y1 = cy + r * Math.sin(end);
    const large = sweep > Math.PI ? 1 : 0;
    // פרוסה אחת שמכסה את כל העיגול - מציירים עיגול מלא
    const d =
      counts.length === 1
        ? `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx} ${cy + r} A ${r} ${r} 0 1 1 ${cx} ${cy - r} Z`
        : `M ${cx} ${cy} L ${x0} ${y0} A ${r} ${r} 0 ${large} 1 ${x1} ${y1} Z`;
    return { ...c, d, color: PIE_COLORS[i % PIE_COLORS.length] };
  });

  return (
    <div className="card accent accent-teal">
      <h2>לומדות לפי סטטוס</h2>
      {counts.length === 0 ? (
        <p className="muted">אין לומדות להצגה.</p>
      ) : (
        <div className="pie-wrap">
          <svg viewBox="0 0 100 100" className="pie-chart" role="img" aria-label="פילוח לומדות לפי סטטוס">
            {slices.map((s) => (
              <path key={s.status} d={s.d} fill={s.color} stroke="#fff" strokeWidth="0.8">
                <title>{`${s.status}: ${s.count}`}</title>
              </path>
            ))}
          </svg>
          <ul className="pie-legend">
            {slices.map((s) => (
              <li key={s.status}>
                <span className="pie-dot" style={{ background: s.color }} />
                <span className="pie-label">{s.status}</span>
                <span className="pie-count">
                  {s.count} ({Math.round((s.count / total) * 100)}%)
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** לומדות הדורשות תשומת לב: סטטוסי חידוש, או רישיון פעיל שמסתיים/פג בקרוב. */
function AttentionList({
  lomdas,
  clientName,
  onOpenLomda,
}: {
  lomdas: Lomda[];
  clientName: (id?: string | null) => string;
  onOpenLomda?: (lomdaId: string) => void;
}) {
  const items = useMemo(
    () =>
      lomdas
        .filter((l) => !l.autoRenew)
        .filter((l) => RENEWAL_STATUSES.has(l.status) || (l.status === "פעיל" && daysUntil(l.licenseEndDate) <= 30))
        .sort((a, b) => daysUntil(a.licenseEndDate) - daysUntil(b.licenseEndDate))
        .slice(0, 8),
    [lomdas]
  );

  return (
    <div className="card accent accent-pink">
      <h2>דורש תשומת לב</h2>
      {items.length === 0 ? (
        <p className="muted">אין לומדות שדורשות תשומת לב כרגע.</p>
      ) : (
        <ul className="attention-list">
          {items.map((l) => {
            const days = daysUntil(l.licenseEndDate);
            const badgeClass = days < 0 ? "badge-danger" : days <= 14 ? "badge-warning" : "badge-neutral";
            const badgeText =
              days < 0 ? `פג לפני ${-days} ימים` : days === 0 ? "מסתיים היום" : `${days} ימים לסיום`;
            return (
              <li
                key={l.id}
                className={"attention-item" + (onOpenLomda ? " row-link" : "")}
                onClick={onOpenLomda ? () => onOpenLomda(l.id) : undefined}
              >
                <span className="attention-main">
                  <strong>{clientName(l.clientId)}</strong> · {l.type}
                </span>
                <span className={"badge " + badgeClass}>{badgeText}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** משימות פתוחות על פני כל הלומדות (collectionGroup בשרת), הישנות ביותר קודם. */
function OpenTasksCard({ lomdas, clientName }: { lomdas: Lomda[]; clientName: (id?: string | null) => string }) {
  const tasks = useApi<LomdaTask[]>("/dashboard/open-tasks?limit=50");
  const lomdaById = useMemo(() => new Map(lomdas.map((l) => [l.id, l])), [lomdas]);

  return (
    <div className="card accent accent-orange">
      <h2>משימות פתוחות</h2>
      <Status state={tasks}>
        {(rows) => {
          if (rows.length === 0) {
            return <p className="muted">אין משימות פתוחות כרגע.</p>;
          }
          const byClient = new Map<string, LomdaTask[]>();
          for (const t of rows) {
            const clientId = lomdaById.get(t.lomdaId)?.clientId ?? "—";
            (byClient.get(clientId) ?? byClient.set(clientId, []).get(clientId)!).push(t);
          }
          const groups = Array.from(byClient.entries()).sort((a, b) =>
            clientName(a[0]).localeCompare(clientName(b[0]), "he")
          );
          return (
            <div className="lead-groups">
              {groups.map(([clientId, clientTasks]) => (
                <details key={clientId} className="lead-group">
                  <summary>
                    <span className="lead-group-title">
                      <span>{clientName(clientId)}</span>
                      <span className="lead-group-count">{clientTasks.length}</span>
                    </span>
                  </summary>
                  <ul className="task-checklist">
                    {clientTasks.map((t) => (
                      <li key={t.id} className="task-item tone-orange">
                        <span className="task-item-dot" />
                        <span className="task-item-type">{t.type}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              ))}
            </div>
          );
        }}
      </Status>
    </div>
  );
}

function MetricIcon({ tone }: { tone: Tone }) {
  const paths: Record<Tone, ReactElement> = {
    blue: (
      <>
        <path d="M12 5v14" />
        <path d="M5 12h14" />
      </>
    ),
    orange: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 3" />
      </>
    ),
    green: (
      <>
        <path d="M20 6L9 17l-5-5" />
      </>
    ),
    pink: (
      <>
        <path d="M12 21s-7-4.6-9.5-9A5.5 5.5 0 0 1 12 6a5.5 5.5 0 0 1 9.5 6c-2.5 4.4-9.5 9-9.5 9Z" />
      </>
    ),
    purple: (
      <>
        <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5v-15Z" />
        <path d="M8 3v15" />
      </>
    ),
    teal: (
      <>
        <circle cx="9" cy="8" r="3" />
        <path d="M2 20c0-3.3 3.1-6 7-6s7 2.7 7 6" />
        <circle cx="17" cy="8" r="2.5" />
      </>
    ),
  };
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {paths[tone]}
    </svg>
  );
}

/** כפתור הוספה מהירה: בחירה בין ליד חדש ללקוח חדש. */
/** כפתור "+" הירוק להוספה מהירה - מוצג בכל המסכים (מורכב ב-App). */
export function QuickAddButton({ onAdd }: { onAdd: (kind: "lead" | "client" | "lomda") => void }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="quick-add">
      <button
        type="button"
        className="quick-add-toggle"
        onClick={() => setOpen((v) => !v)}
        aria-label="הוספה מהירה"
        aria-expanded={open}
      >
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
          <path d="M12 5v14" />
          <path d="M5 12h14" />
        </svg>
      </button>
      {open && (
        <div className="quick-add-menu">
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onAdd("lead");
            }}
          >
            ליד חדש
          </button>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onAdd("client");
            }}
          >
            לקוח חדש
          </button>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onAdd("lomda");
            }}
          >
            לומדה חדשה
          </button>
        </div>
      )}
    </div>
  );
}

/** לאן פותחים מכרטיס מדד: לידים חדשים, או סינון בלשונית הלומדות. */
export type MetricTarget = "newLeads" | "openThisMonth" | "active" | "endingThisMonth";

function Metric({
  label,
  value,
  tone,
  onOpen,
}: {
  label: string;
  value: number | undefined;
  tone: Tone;
  onOpen?: () => void;
}) {
  return (
    <div
      className={"card metric tone-" + tone + (onOpen ? " metric-link" : "")}
      role={onOpen ? "button" : undefined}
      tabIndex={onOpen ? 0 : undefined}
      onClick={onOpen}
      onKeyDown={onOpen ? (e) => (e.key === "Enter" || e.key === " ") && onOpen() : undefined}
      aria-label={onOpen ? `${label}: ${value ?? "—"} - לחיצה לפירוט` : undefined}
    >
      <span className="metric-icon">
        <MetricIcon tone={tone} />
      </span>
      <span className="metric-body">
        <span className="metric-label">{label}</span>
        <span className="metric-value">{value ?? "—"}</span>
      </span>
    </div>
  );
}

export function DashboardScreen({
  onOpenLead,
  onOpenLomda,
  onMetricOpen,
}: {
  onOpenLead?: (lead: Lead) => void;
  onMetricOpen?: (target: MetricTarget) => void;
  onOpenLomda?: (lomdaId: string) => void;
} = {}) {
  const summary = useApi<DashboardSummary>("/dashboard");
  const leads = useApi<Lead[]>("/leads");
  const clients = useApi<Client[]>("/clients");
  const lomdas = useApi<Lomda[]>("/lomdas");

  const clientName = (id?: string | null) =>
    id ? clients.data?.find((c) => c.id === id)?.name ?? id : "תבנית (ללא לקוח)";

  return (
    <div className="dash-screen">
      <section className="metrics">
        <Status state={summary}>
          {(s) => (
            <>
              <Metric
                label="לידים חדשים החודש"
                tone="blue"
                value={s.newLeads.count}
                onOpen={onMetricOpen ? () => onMetricOpen("newLeads") : undefined}
              />
              <Metric
                label="לומדות לפתוח החודש"
                tone="orange"
                value={s.lomdasToOpenThisMonth}
                onOpen={onMetricOpen ? () => onMetricOpen("openThisMonth") : undefined}
              />
              <Metric
                label="לומדות פעילות"
                tone="green"
                value={s.activeLomdas}
                onOpen={onMetricOpen ? () => onMetricOpen("active") : undefined}
              />
              <Metric
                label="רישיונות מסתיימים החודש"
                tone="pink"
                value={s.licensesEndingThisMonth}
                onOpen={onMetricOpen ? () => onMetricOpen("endingThisMonth") : undefined}
              />
            </>
          )}
        </Status>
      </section>

      <Status state={lomdas}>
        {(rows) => (
          <div className="dashboard-grid">
            <RevenueCard lomdas={rows} />
            <StatusBreakdown lomdas={rows} />
          </div>
        )}
      </Status>

      <Status state={lomdas}>
        {(rows) => (
          <div className="dashboard-grid">
            <AttentionList lomdas={rows} clientName={clientName} onOpenLomda={onOpenLomda} />
            <OpenTasksCard lomdas={rows} clientName={clientName} />
          </div>
        )}
      </Status>

      <RenewalRemindersSentCard onOpenLomda={onOpenLomda} />

      <LeadFollowUpsSentCard />

      <section className="card accent accent-blue">
        <h2>לידים חדשים</h2>
        <Status state={leads}>
          {(allRows) => {
            const rows = allRows.filter((l) => l.status === "ליד חדש");
            return rows.length === 0 ? (
              <p className="muted">אין לידים חדשים להצגה.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>שם החברה</th>
                    <th>איש קשר</th>
                    <th>טלפון</th>
                    <th>מקור</th>
                    <th>נוצר בתאריך</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((l) => (
                    <tr
                      key={l.id}
                      className={onOpenLead ? "row-link" : undefined}
                      onClick={onOpenLead ? () => onOpenLead(l) : undefined}
                    >
                      <td>{l.companyName}</td>
                      <td>{l.contactName ?? "—"}</td>
                      <td dir="ltr">{l.phone ?? "—"}</td>
                      <td>{l.source}</td>
                      <td>{formatDate(l.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            );
          }}
        </Status>
      </section>
    </div>
  );
}
