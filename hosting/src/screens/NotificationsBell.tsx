import { useEffect, useState } from "react";
import { apiFetch } from "../api";
import type { Lead } from "../types";

interface NotificationItem {
  id: string;
  kind: "email";
  leadId: string;
  leadName: string;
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

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (next && data && data.unread > 0) {
      setData({ ...data, unread: 0 });
      await apiFetch("/notifications/read", { method: "POST" }).catch(() => undefined);
    }
  }

  async function openItem(item: NotificationItem) {
    setOpen(false);
    try {
      const lead = await apiFetch<Lead>(`/leads/${item.leadId}`);
      onOpenLead(lead);
    } catch {
      // ליד שנמחק או שגיאת רשת - נשארים במסך הנוכחי
    }
  }

  const unread = data?.unread ?? 0;

  return (
    <div style={{ position: "relative" }}>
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
          style={{
            position: "absolute",
            top: "calc(100% + 6px)",
            right: 0,
            width: "min(340px, 90vw)",
            maxHeight: "60vh",
            overflowY: "auto",
            background: "#fff",
            border: "1px solid #e3e8e6",
            borderRadius: 10,
            boxShadow: "0 8px 24px rgba(0,0,0,0.12)",
            zIndex: 50,
          }}
        >
          {data && data.items.length === 0 && <p style={{ padding: 12, margin: 0 }}>אין התראות עדיין.</p>}
          {data?.items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => openItem(item)}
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
              <div style={{ fontWeight: 600 }}>{item.leadName || "ליד"}</div>
              <div style={{ fontSize: "0.9em" }}>{item.subject || "(ללא נושא)"}</div>
              <div dir="ltr" style={{ fontSize: "0.8em", color: "#777", textAlign: "right" }}>
                {item.from}
              </div>
              <div style={{ fontSize: "0.75em", color: "#999" }}>{new Date(item.createdAt).toLocaleString("he-IL")}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
