import { auth } from "./firebase";

/** קריאה ל-API של ה-backend (/api/...) עם ID token של המשתמש המחובר. */
export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error("לא מחובר. יש להתחבר מחדש.");
  const token = await user.getIdToken();

  const res = await fetch("/api" + path, {
    ...init,
    headers: {
      ...(init?.headers as Record<string, string> | undefined),
      Authorization: "Bearer " + token,
    },
  });

  if (!res.ok) {
    let message = `שגיאה בטעינת הנתונים (קוד ${res.status})`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      // גוף התגובה אינו JSON - נשארים עם ההודעה הכללית
    }
    throw new Error(message);
  }

  return (await res.json()) as T;
}
