import { useMemo, useState, type ReactElement } from "react";
import type { Client, DashboardSummary, Lead, Lomda } from "../types";
import { Status, formatCurrency, formatDate, useApi } from "./common";

const MONTH_NAMES = [
  "ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני",
  "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר",
];

/** הכנסה: סכום annualPrice של לומדות שתחילת הרישיון שלהן נופלת בשנה/חודש הנבחרים. */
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

  const matches = useMemo(
    () =>
      lomdas.filter((l) => {
        const d = new Date(l.licenseStartDate);
        if (isNaN(d.getTime()) || d.getFullYear() !== year) return false;
        return month === "all" || d.getMonth() === month;
      }),
    [lomdas, year, month]
  );

  const total = matches.reduce((sum, l) => sum + (l.annualPrice ?? 0), 0);

  return (
    <div className="card">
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
          <select
            value={month}
            onChange={(e) => setMonth(e.target.value === "all" ? "all" : Number(e.target.value))}
          >
            <option value="all">כל השנה</option>
            {MONTH_NAMES.map((name, i) => (
              <option key={i} value={i}>
                {name}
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
      <p className="muted">{matches.length} לומדות בתקופה זו.</p>
    </div>
  );
}

type Tone = "orange" | "pink" | "green" | "blue" | "purple" | "teal";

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

function Metric({ label, value, tone }: { label: string; value: number | undefined; tone: Tone }) {
  return (
    <div className={"card metric tone-" + tone}>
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

export function DashboardScreen() {
  const summary = useApi<DashboardSummary>("/dashboard");
  const leads = useApi<Lead[]>("/leads");
  const clients = useApi<Client[]>("/clients");
  const lomdas = useApi<Lomda[]>("/lomdas");
  const [clientSearch, setClientSearch] = useState("");

  const clientName = (id: string) => clients.data?.find((c) => c.id === id)?.name ?? id;

  return (
    <>
      <section className="metrics">
        <Status state={summary}>
          {(s) => (
            <>
              <Metric label="לידים חדשים החודש" tone="blue" value={s.newLeads.count} />
              <Metric label="לומדות לפתוח החודש" tone="orange" value={s.lomdasToOpenThisMonth} />
              <Metric label="לומדות פעילות" tone="green" value={s.activeLomdas} />
              <Metric label="רישיונות מסתיימים החודש" tone="pink" value={s.licensesEndingThisMonth} />
            </>
          )}
        </Status>
      </section>

      <Status state={lomdas}>{(rows) => <RevenueCard lomdas={rows} />}</Status>

      <section className="card">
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
                    <tr key={l.id}>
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

      <section className="card">
        <div className="section-head">
          <h2>לקוחות</h2>
          <div className="toolbar">
            <label className="filter">
              חיפוש
              <input
                type="text"
                value={clientSearch}
                onChange={(e) => setClientSearch(e.target.value)}
                placeholder="שם לקוח..."
              />
            </label>
          </div>
        </div>
        <Status state={clients}>
          {(rows) => {
            const term = clientSearch.trim();
            if (!term) return <p className="muted">הקלידי שם לקוח כדי לחפש.</p>;
            const matches = rows.filter((c) => c.name.includes(term));
            return matches.length === 0 ? (
              <p className="muted">לא נמצאו לקוחות מתאימים.</p>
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
                  {matches.map((c) => (
                    <tr key={c.id}>
                      <td>{c.name}</td>
                      <td dir="ltr">{c.taxId}</td>
                      <td>{summary.data?.activeLomdasByClient[c.id] ?? 0}</td>
                      <td>{formatDate(c.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            );
          }}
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
    </>
  );
}
