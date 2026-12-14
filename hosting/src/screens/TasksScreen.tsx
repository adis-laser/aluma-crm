import { useState } from "react";
import { TASK_STATUSES, TASK_TYPES, type Client, type Lomda, type LomdaTask, type TaskStatus } from "../types";
import { Status, formatDate, sendJson, useApi } from "./common";

const TASK_TONES: Record<TaskStatus, string> = {
  "בעבודה/דורש התייחסות": "orange",
  "בוצע": "green",
  "כרגע לא לשלוח": "blue",
  "רכישה אין צורך": "pink",
};

/** ניהול משימות מרוכז: כל משימות הלומדות (הצ'קליסט הקבוע), עם סינון ועדכון סטטוס בלי לפתוח כל לומדה בנפרד. */
export function TasksScreen({ onOpenLomda }: { onOpenLomda: (lomdaId: string) => void }) {
  const tasks = useApi<LomdaTask[]>("/tasks");
  const lomdas = useApi<Lomda[]>("/lomdas");
  const clients = useApi<Client[]>("/clients");
  const [statusFilter, setStatusFilter] = useState<string>("בעבודה/דורש התייחסות");
  const [typeFilter, setTypeFilter] = useState("");
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function changeStatus(task: LomdaTask, status: TaskStatus) {
    setError(null);
    try {
      await sendJson(`/lomdas/${task.lomdaId}/tasks/${task.id}`, "PATCH", { status });
      tasks.mutate((rows) => rows.map((t) => (t.id === task.id ? { ...t, status } : t)));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <Status state={lomdas}>
      {(lomdaRows) => (
        <Status state={clients}>
          {(clientRows) => {
            const lomdaById = new Map(lomdaRows.map((l) => [l.id, l]));
            const clientName = (id?: string | null) =>
              id ? clientRows.find((c) => c.id === id)?.name ?? "—" : "תבנית (ללא לקוח)";

            return (
              <section className="card">
                <div className="section-head">
                  <h2>משימות</h2>
                  <div className="toolbar">
                    <label className="filter">
                      חיפוש
                      <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="לקוח או סוג לומדה..."
                      />
                    </label>
                    <label className="filter">
                      משימה
                      <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
                        <option value="">הכול</option>
                        {TASK_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="filter">
                      סטטוס
                      <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                        <option value="">הכול</option>
                        {TASK_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>
                {error && (
                  <p className="error" role="alert">
                    שגיאה: {error}
                  </p>
                )}
                <Status state={tasks}>
                  {(allRows) => {
                    const term = search.trim().toLowerCase();
                    let rows = allRows;
                    if (statusFilter) rows = rows.filter((t) => t.status === statusFilter);
                    if (typeFilter) rows = rows.filter((t) => t.type === typeFilter);
                    if (term) {
                      rows = rows.filter((t) => {
                        const lomda = lomdaById.get(t.lomdaId);
                        const cName = lomda ? clientName(lomda.clientId) : "";
                        return (
                          cName.toLowerCase().includes(term) ||
                          (lomda?.type ?? "").toLowerCase().includes(term)
                        );
                      });
                    }
                    rows = [...rows].sort(
                      (a, b) =>
                        new Date(a.createdAt ?? 0).getTime() - new Date(b.createdAt ?? 0).getTime()
                    );
                    return rows.length === 0 ? (
                      <p className="muted">אין משימות מתאימות לסינון.</p>
                    ) : (
                      <table className="tasks-table">
                        <thead>
                          <tr>
                            <th>לקוח</th>
                            <th className="hide-on-mobile">לומדה</th>
                            <th className="hide-on-mobile">משימה</th>
                            <th className="hide-on-mobile">סטטוס</th>
                            <th className="hide-on-mobile">נוצרה בתאריך</th>
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((t) => {
                            const lomda = lomdaById.get(t.lomdaId);
                            return (
                              <tr key={t.id} className="row-link" onClick={() => onOpenLomda(t.lomdaId)}>
                                <td className="task-name-cell">
                                  {lomda ? clientName(lomda.clientId) : "—"}
                                  <span className="task-name-sub">
                                    {(lomda?.type ?? "—") + " · " + t.type}
                                    <span className={"badge tone-" + TASK_TONES[t.status]}>{t.status}</span>
                                  </span>
                                </td>
                                <td className="hide-on-mobile">{lomda?.type ?? "—"}</td>
                                <td className="hide-on-mobile">{t.type}</td>
                                <td className="hide-on-mobile" onClick={(e) => e.stopPropagation()}>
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
                                </td>
                                <td className="hide-on-mobile">{formatDate(t.createdAt)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    );
                  }}
                </Status>
              </section>
            );
          }}
        </Status>
      )}
    </Status>
  );
}
