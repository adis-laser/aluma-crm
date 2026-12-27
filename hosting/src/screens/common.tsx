import { useEffect, useState, type ReactNode } from "react";
import { apiFetch } from "../api";

export interface ApiState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
}

export interface Api<T> extends ApiState<T> {
  reload: () => void;
  /** עדכון הנתונים המקומיים אחרי כתיבה מוצלחת, בלי קריאה נוספת לשרת. */
  mutate: (update: (prev: T) => T) => void;
}

export type FormFieldElement = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/** טעינת נתונים מה-API עם מצב טעינה ושגיאה. */
export function useApi<T>(path: string): Api<T> {
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState<ApiState<T>>({ data: null, error: null, loading: true });

  useEffect(() => {
    let cancelled = false;
    setState({ data: null, error: null, loading: true });
    apiFetch<T>(path)
      .then((data) => {
        if (!cancelled) setState({ data, error: null, loading: false });
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setState({ data: null, error: err instanceof Error ? err.message : String(err), loading: false });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [path, reloadKey]);

  return {
    ...state,
    reload: () => setReloadKey((k) => k + 1),
    mutate: (update) => setState((s) => (s.data === null ? s : { ...s, data: update(s.data) })),
  };
}

/** קריאת כתיבה (POST/PATCH) עם גוף JSON. */
export function sendJson<T>(path: string, method: "POST" | "PATCH", body: unknown): Promise<T> {
  return apiFetch<T>(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

/** שליחת טופס עם מצב שליחה, הודעת שגיאה והודעת הצלחה. */
export function useSubmit() {
  const [state, setState] = useState({ busy: false, error: null as string | null, saved: false });

  async function submit(action: () => Promise<void>) {
    setState({ busy: true, error: null, saved: false });
    try {
      await action();
      setState({ busy: false, error: null, saved: true });
    } catch (err) {
      setState({ busy: false, error: err instanceof Error ? err.message : String(err), saved: false });
    }
  }

  return { ...state, submit };
}

export function FormFooter({
  busy,
  error,
  saved,
  onCancel,
  submitLabel = "שמירה",
  busyLabel = "שומר...",
}: {
  busy: boolean;
  error: string | null;
  saved: boolean;
  onCancel?: () => void;
  submitLabel?: string;
  busyLabel?: string;
}) {
  return (
    <div className="form-actions">
      <button type="submit" disabled={busy}>
        {busy ? busyLabel : submitLabel}
      </button>
      {onCancel && (
        <button type="button" className="secondary" onClick={onCancel}>
          ביטול
        </button>
      )}
      {saved && !error && <span className="muted">נשמר.</span>}
      {error && <p className="error" role="alert">שגיאה: {error}</p>}
    </div>
  );
}

export type RenewMode = "year" | "calendarYear";

/**
 * כפתור חידוש רישיון עם בחירת מצב (שנה קדימה מתאריך הסיום הנוכחי, או עד סוף
 * השנה הקלנדרית), לשימוש גם ברמת לומדה בודדת וגם ברמת כל הלומדות של לקוח.
 * onRenewed מעדכן את המסך לפי התוצאה ומחזיר את טקסט ההצלחה שיוצג.
 */
export function RenewalCard<T>({
  title = "חידוש רישיון",
  endpoint,
  onRenewed,
  allowManual = false,
}: {
  title?: string;
  endpoint: string;
  onRenewed: (result: T) => string;
  /** מאפשר הזנת תאריכי תחילה וסיום ידנית (ללומדה בודדת בלבד). */
  allowManual?: boolean;
}) {
  const [mode, setMode] = useState<RenewMode | "manual">("year");
  const [manualStart, setManualStart] = useState("");
  const [manualEnd, setManualEnd] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function renew() {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const body =
        mode === "manual"
          ? { mode, licenseStartDate: dateInputToIso(manualStart), licenseEndDate: dateInputToIso(manualEnd) }
          : { mode };
      const result = await sendJson<T>(endpoint, "POST", body);
      setSuccess(onRenewed(result));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <h2>{title}</h2>
      <div className="toolbar">
        <label className="filter">
          מצב חידוש
          <select value={mode} onChange={(e) => setMode(e.target.value as RenewMode | "manual")}>
            <option value="year">שנה קדימה מתאריך הסיום הנוכחי</option>
            <option value="calendarYear">עד סוף השנה הקלנדרית</option>
            {allowManual && <option value="manual">הזנת תאריכים ידנית</option>}
          </select>
        </label>
        {mode === "manual" && (
          <>
            <label className="filter">
              תחילת רישיון
              <input type="date" value={manualStart} onChange={(e) => setManualStart(e.target.value)} />
            </label>
            <label className="filter">
              סיום רישיון
              <input type="date" value={manualEnd} onChange={(e) => setManualEnd(e.target.value)} />
            </label>
          </>
        )}
        <button
          type="button"
          className="secondary"
          onClick={renew}
          disabled={busy || (mode === "manual" && (!manualStart || !manualEnd))}
        >
          {busy ? "מחדש..." : mode === "manual" ? "שמירת תאריכים" : "חידוש רישיון"}
        </button>
      </div>
      {success && <p className="success">{success}</p>}
      {error && (
        <p className="error" role="alert">
          שגיאה בחידוש: {error}
        </p>
      )}
    </section>
  );
}

/** מצב טעינה/שגיאה אחיד לכל טבלה. */
export function Status<T>({ state, children }: { state: ApiState<T>; children: (data: T) => ReactNode }) {
  if (state.loading) return <p className="muted">טוען...</p>;
  if (state.error) return <p className="error" role="alert">שגיאה: {state.error}</p>;
  if (!state.data) return null;
  return <>{children(state.data)}</>;
}

export function formatCurrency(amount: number): string {
  return amount.toLocaleString("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 0 });
}

export function formatFileSize(bytes?: number): string {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDate(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return isNaN(d.getTime()) ? "—" : d.toLocaleDateString("he-IL");
}

/** ערך לשדה date של HTML לפי התאריך המקומי של תאריך ISO. */
export function isoToDateInput(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** שדה date ריק נשלח כ-null; ערך אחר נשלח כחצות מקומי בפורמט ISO. */
export function dateInputToIso(value: string): string | null {
  if (!value) return null;
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d).toISOString();
}

export function numberToInput(v?: number | null): string {
  return v == null ? "" : String(v);
}

export function numberOrNull(v: string): number | null {
  return v.trim() === "" ? null : Number(v);
}

export function emptyToNull(v: string): string | null {
  return v.trim() === "" ? null : v.trim();
}

/** ממיר מספר טלפון ישראלי מקומי (05X...) לפורמט בינלאומי ל-wa.me (ללא +). */
export function phoneToIntl(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits.startsWith("0") ? "972" + digits.slice(1) : digits;
}
