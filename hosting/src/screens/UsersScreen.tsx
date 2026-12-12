import { useState, type ChangeEvent, type FormEvent } from "react";
import { ROLES, type AppUser, type Role } from "../types";
import { FormFooter, Status, sendJson, useApi, useSubmit, type FormFieldElement } from "./common";

const ROLE_LABELS: Record<Role, string> = { admin: "אדמין", sales: "מכירות" };

/** משתמשים (אדמין בלבד): רשימה, יצירת משתמש חדש ועריכת שם ותפקיד. */
export function UsersScreen() {
  const users = useApi<AppUser[]>("/users");
  const [editing, setEditing] = useState<AppUser | "new" | null>(null);
  const [search, setSearch] = useState("");

  if (editing) {
    return (
      <UserForm
        user={editing === "new" ? undefined : editing}
        onSaved={() => {
          setEditing(null);
          users.reload();
        }}
        onCancel={() => setEditing(null)}
      />
    );
  }

  return (
    <section className="card">
      <div className="section-head">
        <h2>משתמשים</h2>
        <div className="toolbar">
          <label className="filter">
            חיפוש
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="שם או אימייל..."
            />
          </label>
          <button type="button" onClick={() => setEditing("new")}>
            משתמש חדש
          </button>
        </div>
      </div>
      <Status state={users}>
        {(allRows) => {
          const term = search.trim().toLowerCase();
          const rows = term
            ? allRows.filter(
                (u) => u.name.toLowerCase().includes(term) || u.email.toLowerCase().includes(term)
              )
            : allRows;
          return rows.length === 0 ? (
            <p className="muted">{term ? "לא נמצאו משתמשים מתאימים." : "אין משתמשים להצגה."}</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>שם</th>
                  <th>אימייל</th>
                  <th>תפקיד</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((u) => (
                  <tr key={u.uid} className="row-link" onClick={() => setEditing(u)}>
                    <td>{u.name}</td>
                    <td dir="ltr">{u.email}</td>
                    <td>{ROLE_LABELS[u.role]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          );
        }}
      </Status>
    </section>
  );
}

type UserValues = {
  name: string;
  email: string;
  password: string;
  role: string;
};

/** טופס משתמש: יצירה (ללא user) או עריכת שם ותפקיד בלבד - אימייל וסיסמה נקבעים ביצירה. */
function UserForm({ user, onSaved, onCancel }: { user?: AppUser; onSaved: () => void; onCancel: () => void }) {
  const [values, setValues] = useState<UserValues>({
    name: user?.name ?? "",
    email: user?.email ?? "",
    password: "",
    role: user?.role ?? "",
  });
  const save = useSubmit();

  const set = (key: keyof UserValues) => (e: ChangeEvent<FormFieldElement>) => {
    const value = e.target.value;
    setValues((v) => ({ ...v, [key]: value }));
  };

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    // select עם required - התפקיד תמיד נבחר לפני השליחה
    const role = values.role as Role;
    const name = values.name.trim();
    save.submit(async () => {
      if (user) {
        await sendJson<AppUser>(`/users/${user.uid}`, "PATCH", { name, role });
      } else {
        await sendJson<AppUser>("/users", "POST", {
          name,
          email: values.email.trim(),
          password: values.password,
          role,
        });
      }
      onSaved();
    });
  }

  return (
    <section className="card">
      <h2>{user ? "עריכת משתמש" : "משתמש חדש"}</h2>
      <form className="form-grid" onSubmit={onSubmit}>
        <label>
          שם *
          <input value={values.name} onChange={set("name")} required />
        </label>
        {user ? (
          <label>
            אימייל
            <input dir="ltr" value={user.email} disabled />
          </label>
        ) : (
          <>
            <label>
              אימייל *
              <input type="email" dir="ltr" value={values.email} onChange={set("email")} required />
            </label>
            <label>
              סיסמה *
              <input
                type="password"
                dir="ltr"
                value={values.password}
                onChange={set("password")}
                required
                autoComplete="new-password"
              />
              <span className="muted">לפחות 6 תווים</span>
            </label>
          </>
        )}
        <label>
          תפקיד *
          <select value={values.role} onChange={set("role")} required>
            <option value="">בחירה...</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </label>
        <FormFooter busy={save.busy} error={save.error} saved={save.saved} onCancel={onCancel} />
      </form>
    </section>
  );
}
