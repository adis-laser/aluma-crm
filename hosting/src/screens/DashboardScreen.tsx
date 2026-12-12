import type { Client, DashboardSummary, Lead, Lomda } from "../types";
import { Status, formatDate, useApi } from "./common";

function Metric({ label, value }: { label: string; value: number | undefined }) {
  return (
    <div className="card metric">
      <span className="metric-label">{label}</span>
      <span className="metric-value">{value ?? "—"}</span>
    </div>
  );
}

export function DashboardScreen() {
  const summary = useApi<DashboardSummary>("/dashboard");
  const leads = useApi<Lead[]>("/leads");
  const clients = useApi<Client[]>("/clients");
  const lomdas = useApi<Lomda[]>("/lomdas");

  const clientName = (id: string) => clients.data?.find((c) => c.id === id)?.name ?? id;

  return (
    <>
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
    </>
  );
}
