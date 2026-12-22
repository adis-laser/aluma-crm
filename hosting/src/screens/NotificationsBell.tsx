import { useEffect, useRef, useState } from "react";
import { apiFetch } from "../api";
import { setPendingEmailFocus } from "../emailFocus";
import type { Lead } from "../types";

interface NotificationItem {
  id: string;
  kind: "email" | "lead" | "followup";
  leadId: string;
  leadName: string;
  emailId?: string;
  subject: string;
  from: string;
  date: string | null;
  createdAt: string;
}

interface NotificationsResponse {
  unread: number;
  items: NotificationItem[];
}

const POLL_MS = 60_000;

/** פעמון התראות בראש המסך: מייל נכנס חדש לליד. נבדק כל דקה, והמספר מתאפס כשפותחים את הרשימה. */
export function NotificationsBell({ onOpenLead }: { onOpenLead: (lead: Lead) => void }) {
  const [data, setData] = useState<NotificationsResponse | null>(null);
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  async function load() {
    try {
      setData(await apiFetch<NotificationsResponse>("/notifications"));
    } catch {
      // שגיאת רשת בבדיקה תקופתית לא צריכה להציג הודעה
    }
  }

  useEffect(() => {
    load();
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, []);

  // סגירת הרשימה לא מסמנת כלום כנקרא: כל התראה נסגרת רק כשלוחצים עליה
  function closePanel() {
    setOpen(false);
  }

  // סוגרים את הרשימה בלחיצה מחוץ לה או במקש Esc
  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) closePanel();
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") closePanel();
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function toggle() {
    if (open) {
      closePanel();
    } else {
      setOpen(true);
      load();
    }
  }

  async function openItem(item: NotificationItem) {
    setOpen(false);
    // מסמנים רק את ההתראה שנלחצה; האחרות נשארות ברשימה
    setData((d) =>
      d ? { ...d, unread: Math.max(0, d.unread - 1), items: d.items.filter((i) => i.id !== item.id) } : d
    );
    apiFetch(`/notifications/read/${encodeURIComponent(item.id)}`, { method: "POST" }).catch(() => undefined);
    try {
      const lead = await apiFetch<Lead>(`/leads/${item.leadId}`);
      setPendingEmailFocus(item.emailId ?? null);
      onOpenLead(lead);
    } catch {
      // ליד שנמחק או שגיאת רשת - נשארים במסך הנוכחי
    }
  }

  const unread = data?.unread ?? 0;

  return (
    <div ref={wrapRef} style={{ position: "relative" }}>
      <button
        type="button"
        className="secondary"
        onClick={toggle}
        aria-label="התראות"
        title="התראות"
        style={{ position: "relative" }}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.7 21a2 2 0 0 1-3.4 0" />
        </svg>
        {unread > 0 && (
          <span
            style={{
              position: "absolute",
              top: -4,
              left: -4,
              minWidth: 18,
              height: 18,
              padding: "0 5px",
              borderRadius: 9,
              background: "#c0392b",
              color: "#fff",
              fontSize: 11,
              lineHeight: "18px",
              textAlign: "center",
            }}
          >
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div
          className="notif-panel"
          style={{
            maxHeight: "60vh",
            overflowY: "auto",
            background: "#fff",
            border: "1px solid #e3e8e6",
            borderRadius: 10,
            boxShadow: "0 8px 24px rgba(0,0,0,0.12)",
            zIndex: 50,
          }}
        >
          <div style={{ padding: "8px 12px", fontWeight: 600, borderBottom: "1px solid #eef2f0" }}>
            התראות: לידים, מיילים ותזכורות
          </div>
          {data && data.items.length === 0 && <p style={{ padding: 12, margin: 0 }}>אין התראות חדשות.</p>}
          {data?.items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => openItem(item)}
              title="פתיחת הליד והמייל"
              style={{
                display: "block",
                width: "100%",
                textAlign: "right",
                padding: "10px 12px",
                border: "none",
                borderBottom: "1px solid #eef2f0",
                background: "transparent",
                cursor: "pointer",
                overflowWrap: "anywhere",
              }}
            >
              <div style={{ fontSize: "0.85em", color: "#555" }}>
                {item.kind === "lead" ? "ליד חדש: " : item.kind === "followup" ? "תזכורת: " : "מייל חדש לליד: "}
                <span style={{ fontWeight: 600, color: "#222" }}>{item.leadName || "ליד ללא שם"}</span>
              </div>
              <div style={{ fontWeight: 600, marginTop: 2 }}>{item.subject || "(ללא נושא)"}</div>
              {item.from && (
                <div dir="ltr" style={{ fontSize: "0.8em", color: "#777", textAlign: "right" }}>
                  {item.kind === "email" ? "מאת: " : ""}
                  {item.from}
                </div>
              )}
              <div style={{ fontSize: "0.75em", color: "#999" }}>{new Date(item.createdAt).toLocaleString("he-IL")}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
