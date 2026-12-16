import { useState, type ChangeEvent, type FormEvent } from "react";
import { apiFetch } from "../api";
import { FormFooter, sendJson, useApi, useSubmit, type Api, type FormFieldElement } from "./common";

/** שדות מותאמים: ההגדרות נשמרות בשרת (אוסף customFields), והערכים נשמרים במפה customFields של הלקוח/הליד. */
export type CustomEntity = "clients" | "leads";
export type CustomFieldType = "text" | "number" | "date" | "select";
export type CustomValues = Record<string, string>;

export interface CustomFieldDef {
  id: string;
  entity: CustomEntity;
  label: string;
  type: CustomFieldType;
  options?: string[] | null;
  createdAt?: string;
}

const TYPE_LABEL: Record<CustomFieldType, string> = {
  text: "טקסט",
  number: "מספר",
  date: "תאריך",
  select: "בחירה מרשימה",
};

/** טעינת ההגדרות של הישות (משותף לשדות בטופס ולניהול השדות). */
export function useCustomFieldDefs(entity: CustomEntity): Api<CustomFieldDef[]> {
  return useApi<CustomFieldDef[]>(`/custom-fields?entity=${entity}`);
}

/** ערכים ריקים לא נשלחים לשרת (שדה שנוקה נמחק מהמפה). */
export function customValuesToPayload(values: CustomValues): CustomValues {
  return Object.fromEntries(Object.entries(values).filter(([, v]) => v.trim() !== ""));
}

/** שדות הערכים בטופס: לכל הגדרה שדה קלט מתאים לסוגה. */
export function CustomFieldInputs({
  defs,
  values,
  onChange,
}: {
  defs: CustomFieldDef[];
  values: CustomValues;
  onChange: (next: CustomValues) => void;
}) {
  const set = (id: string) => (e: ChangeEvent<FormFieldElement>) => {
    onChange({ ...values, [id]: e.target.value });
  };

  return (
    <>
      {defs.map((d) => (
        <label key={d.id}>
          {d.label}
          {d.type === "select" ? (
            <select value={values[d.id] ?? ""} onChange={set(d.id)}>
              <option value="">—</option>
              {(d.options ?? []).map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          ) : (
            <input
              type={d.type === "number" ? "number" : d.type === "date" ? "date" : "text"}
              dir={d.type === "number" ? "ltr" : undefined}
              value={values[d.id] ?? ""}
              onChange={set(d.id)}
            />
          )}
        </label>
      ))}
    </>
  );
}

/** ניהול השדות: הוספת שדה חדש (שם, סוג, ורשימת אפשרויות לשדה בחירה) ומחיקת שדה קיים. */
export function CustomFieldsManager({
  entity,
  defs,
  onChanged,
}: {
  entity: CustomEntity;
  defs: CustomFieldDef[];
  onChanged: () => void;
}) {
  const [label, setLabel] = useState("");
  const [type, setType] = useState<CustomFieldType>("text");
  const [options, setOptions] = useState("");
  const add = useSubmit();
  const [removeError, setRemoveError] = useState<string | null>(null);

  function onAdd(e: FormEvent) {
    e.preventDefault();
    const list = options
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    add.submit(async () => {
      await sendJson("/custom-fields", "POST", { entity, label, type, options: type === "select" ? list : undefined });
      setLabel("");
      setType("text");
      setOptions("");
      onChanged();
    });
  }

  async function onRemove(d: CustomFieldDef) {
    if (!window.confirm(`למחוק את השדה "${d.label}"? ערכים שכבר נשמרו בכרטיסים לא יוצגו יותר.`)) return;
    setRemoveError(null);
    try {
      await apiFetch(`/custom-fields/${d.id}`, { method: "DELETE" });
      onChanged();
    } catch (err) {
      setRemoveError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <details className="custom-fields-manage">
      <summary>שדות מותאמים ({defs.length})</summary>
      {defs.length > 0 && (
        <ul className="custom-field-list">
          {defs.map((d) => (
            <li key={d.id}>
              <span>
                {d.label} <span className="muted">· {TYPE_LABEL[d.type]}{d.type === "select" && d.options?.length ? `: ${d.options.join(", ")}` : ""}</span>
              </span>
              <button type="button" className="secondary" onClick={() => onRemove(d)}>
                מחיקה
              </button>
            </li>
          ))}
        </ul>
      )}
      {removeError && (
        <p className="error" role="alert">
          שגיאה במחיקה: {removeError}
        </p>
      )}
      <form className="custom-field-add" onSubmit={onAdd}>
        <label>
          שם השדה *
          <input value={label} onChange={(e) => setLabel(e.target.value)} required />
        </label>
        <label>
          סוג
          <select value={type} onChange={(e) => setType(e.target.value as CustomFieldType)}>
            {(Object.keys(TYPE_LABEL) as CustomFieldType[]).map((t) => (
              <option key={t} value={t}>
                {TYPE_LABEL[t]}
              </option>
            ))}
          </select>
        </label>
        {type === "select" && (
          <label>
            אפשרויות (מופרדות בפסיק) *
            <input value={options} onChange={(e) => setOptions(e.target.value)} required />
          </label>
        )}
        <FormFooter busy={add.busy} error={add.error} saved={add.saved} submitLabel="הוספת שדה" busyLabel="מוסיף..." />
      </form>
    </details>
  );
}
