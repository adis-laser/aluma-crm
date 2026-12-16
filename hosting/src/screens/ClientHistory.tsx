import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Status, useApi } from "./common";
import type { Client } from "../types";

/** היסטוריה מלאה של לקוח: עדכונים, מיילים, קבצים, לומדות, והערות/מיילים מהליד שממנו הלקוח נוצר. */
type HistoryKind = "update" | "email" | "file" | "lomda" | "leadNote" | "leadEmail";

interface HistoryItem {
  kind: HistoryKind;
  date: string;
  title: string;
  text: string | null;
  by: string | null;
}

const KIND_LABEL: Record<HistoryKind, string> = {
  update: "עדכון",
  email: "מייל",
  file: "קובץ",
  lomda: "לומדה",
  leadNote: "הערת ליד",
  leadEmail: "מייל מליד",
};

const ClientHistoryContext = createContext<((clientId: string) => void) | null>(null);

/** עוטף את האפליקציה: מאפשר לפתוח את ההיסטוריה של לקוח מכל מסך. */
export function ClientHistoryProvider({ children }: { children: ReactNode }) {
  const [clientId, setClientId] = useState<string | null>(null);
  return (
    <ClientHistoryContext.Provider value={setClientId}>
      {children}
      {clientId && <ClientHistoryPanel clientId={clientId} onClose={() => setClientId(null)} />}
    </ClientHistoryContext.Provider>
  );
}

/** כפתור שפותח את ההיסטוריה המלאה של לקוח, בכל מסך שבו הוא מוצג. */
export function OpenClientHistoryButton({ clientId, label = "היסטוריה מלאה" }: { clientId: string; label?: string }) {
  const open = useContext(ClientHistoryContext);
  return (
    <button type="button" className="secondary" onClick={() => open?.(clientId)}>
      {label}
    </button>
  );
}

function formatWhen(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleString("he-IL", { dateStyle: "short", timeStyle: "short" });
}

function ClientHistoryPanel({ clientId, onClose }: { clientId: string; onClose: () => void }) {
  const client = useApi<Client>(`/clients/${clientId}`);
  const history = useApi<HistoryItem[]>(`/clients/${clientId}/history`);
  const [filter, setFilter] = useState<HistoryKind | "all">("all");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="history-overlay" onClick={onClose}>
      <div className="history-panel" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="section-head">
          <h2>היסטוריית לקוח{client.data ? `: ${client.data.name}` : ""}</h2>
          <button type="button" className="secondary" onClick={onClose}>
            סגירה
          </button>
        </div>
        <div className="history-filters">
          <button type="button" className={filter === "all" ? "" : "secondary"} onClick={() => setFilter("all")}>
            הכול
          </button>
          {(Object.keys(KIND_LABEL) as HistoryKind[]).map((k) => (
            <button
              key={k}
              type="button"
              className={filter === k ? "" : "secondary"}
              onClick={() => setFilter(k)}
            >
              {KIND_LABEL[k]}
            </button>
          ))}
        </div>
        <Status state={history}>
          {(rows) => {
            const shown = filter === "all" ? rows : rows.filter((r) => r.kind === filter);
            return shown.length === 0 ? (
              <p className="muted">אין פריטים להצגה.</p>
            ) : (
              <ul className="history-list">
                {shown.map((r, i) => (
                  <li key={`${r.kind}-${i}`} className="history-item">
                    <div className="history-head">
                      <span className={`history-kind kind-${r.kind}`}>{KIND_LABEL[r.kind]}</span>
                      <span className="muted">{formatWhen(r.date)}</span>
                    </div>
                    <strong>{r.title}</strong>
                    {r.text && <p>{r.text}</p>}
                    {r.by && <div className="muted">{r.by}</div>}
                  </li>
                ))}
              </ul>
            );
          }}
        </Status>
      </div>
    </div>
  );
}
