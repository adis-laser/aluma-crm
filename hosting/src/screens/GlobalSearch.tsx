import { useEffect, useState } from "react";
import { apiFetch } from "../api";
import type { Client, Lead } from "../types";

type Hit = { kind: "lead" | "client" | "lomda"; id: string; title: string; subtitle: string };

const KIND_LABEL: Record<Hit["kind"], string> = {
  lead: "ליד",
  client: "לקוח",
  lomda: "לומדה",
};

/**
 * חיפוש כללי בכותרת: לידים, לקוחות ולומדות. בבחירת תוצאה פותחים את הרשומה במסך המתאים.
 */
export function GlobalSearch({
  onOpenLead,
  onOpenClient,
  onOpenLomda,
}: {
  onOpenLead: (lead: Lead) => void;
  onOpenClient: (client: Client) => void;
  onOpenLomda: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Hit[]>([]);
  const [busy, setBusy] = useState(false);
  const [focused, setFocused] = useState(false);

  const term = query.trim();

  // חיפוש עם השהיה קצרה, כדי לא לשלוח בקשה על כל הקשה.
  useEffect(() => {
    if (term.length < 2) {
      setResults([]);
      return;
    }
    let cancelled = false;
    setBusy(true);
    const timer = setTimeout(async () => {
      try {
        const r = await apiFetch<{ results: Hit[] }>(`/search?q=${encodeURIComponent(term)}`);
        if (!cancelled) setResults(r.results);
      } catch {
        if (!cancelled) setResults([]);
      } finally {
        if (!cancelled) setBusy(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [term]);

  async function open(hit: Hit) {
    setQuery("");
    setResults([]);
    try {
      if (hit.kind === "lead") onOpenLead(await apiFetch<Lead>(`/leads/${hit.id}`));
      else if (hit.kind === "client") onOpenClient(await apiFetch<Client>(`/clients/${hit.id}`));
      else onOpenLomda(hit.id);
    } catch {
      // רשומה שנמחקה או שגיאת רשת - נשארים במסך הנוכחי
    }
  }

  const showResults = focused && term.length >= 2;

  return (
    <div className="global-search">
      <span className="global-search-icon" aria-hidden="true">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-3.5-3.5" />
        </svg>
      </span>
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder="חיפוש לידים, לקוחות, לומדות..."
        aria-label="חיפוש"
        autoComplete="off"
      />
      {showResults && (
        <div className="global-search-results" role="listbox">
          {busy && results.length === 0 && <div className="global-search-empty">מחפש...</div>}
          {!busy && results.length === 0 && <div className="global-search-empty">לא נמצאו תוצאות.</div>}
          {results.map((hit) => (
            <button
              key={`${hit.kind}-${hit.id}`}
              type="button"
              className="global-search-hit"
              // mouseDown לפני blur, כדי שהבחירה לא תיסגר לפני הלחיצה
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => open(hit)}
            >
              <span className={`global-search-kind kind-${hit.kind}`}>{KIND_LABEL[hit.kind]}</span>
              <span className="global-search-text">
                <strong>{hit.title || "(ללא שם)"}</strong>
                {hit.subtitle && <small>{hit.subtitle}</small>}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
