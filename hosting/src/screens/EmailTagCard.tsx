import { useEffect, useState } from "react";
import { apiFetch } from "../api";
import type { GmailStatus, LeadEmail } from "../types";
import { useApi } from "./common";

/**
 * כרטיס מיילים ליעד (לקוח או לומדה): כתובת תג להעתקה ל-CC/BCC, ורשימת המיילים שנשמרו.
 * המיילים נשמרים בסנכרון Gmail, ולכן צריך חיבור Gmail אישי.
 */
export function EmailTagCard({ kind, id }: { kind: "clients" | "lomdas"; id: string }) {
  const gmail = useApi<GmailStatus>("/gmail/status");
  const emails = useApi<LeadEmail[]>(`/email-tags/${kind}/${id}/emails`);
  const [tag, setTag] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ tag: string }>(`/email-tags/${kind}/${id}/tag`, { method: "POST" })
      .then((r) => setTag(r.tag))
      .catch(() => setTag(null));
  }, [kind, id]);

  async function connect() {
    setError(null);
    try {
      const r = await apiFetch<{ url: string }>("/gmail/connect");
      window.location.href = r.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  const status = gmail.data;
  const tagAddress =
    status?.connected && status.email && tag
      ? `${status.email.split("@")[0]}+${tag}@${status.email.split("@")[1]}`
      : null;

  async function copyAddress() {
    if (!tagAddress) return;
    await navigator.clipboard.writeText(tagAddress).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <section className="card">
      <h2>מיילים</h2>
      {status && !status.connected && (
        <div className="toolbar">
          <p>כדי לקבל מיילים לכאן צריך לחבר את חשבון Gmail שלך.</p>
          <button type="button" onClick={connect}>
            חיבור חשבון Gmail
          </button>
        </div>
      )}
      {tagAddress && (
        <div style={{ margin: "0.5rem 0", padding: "0.75rem", background: "#f5f9f7", borderRadius: 10 }}>
          <p style={{ margin: "0 0 0.4rem", fontSize: "0.9em" }}>
            מייל שתוסיף אליו את הכתובת הבאה ב-BCC או CC יישמר אוטומטית כאן:
          </p>
          <div dir="ltr" style={{ fontFamily: "monospace", fontSize: "0.85em", overflowWrap: "anywhere" }}>
            {tagAddress}
          </div>
          <button type="button" className="secondary" onClick={copyAddress} style={{ marginTop: "0.5rem" }}>
            {copied ? "הועתק" : "העתקת הכתובת"}
          </button>
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          שגיאה: {error}
        </p>
      )}
      {emails.data && emails.data.length === 0 && <p className="muted">אין מיילים שמורים.</p>}
      {emails.data && emails.data.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {emails.data.map((m) => (
            <div
              key={m.id}
              style={{ border: "1px solid #e3e8e6", borderRadius: 10, padding: "10px 12px", overflowWrap: "anywhere" }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: "0.85em", color: "#666" }}>
                <span>{m.date ? new Date(m.date).toLocaleString("he-IL") : ""}</span>
                <span>{m.direction === "sent" ? "נשלח" : "התקבל"}</span>
              </div>
              <div style={{ fontWeight: 600, marginTop: 4 }}>{m.subject || "(ללא נושא)"}</div>
              {m.snippet && <div style={{ fontSize: "0.9em", color: "#555", marginTop: 2 }}>{m.snippet}</div>}
              <div dir="ltr" style={{ fontSize: "0.8em", color: "#777", marginTop: 6 }}>
                מאת: {m.from}
                <br />
                אל: {m.to}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
