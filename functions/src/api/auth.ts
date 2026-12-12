import * as admin from "firebase-admin";
import { NextFunction, Request, Response } from "express";
import type { Role } from "../types";

/** שגיאת הרשאה עם סטטוס HTTP, לשימוש גם בפונקציות שאינן Express (למשל הדשבורד). */
export class AuthError extends Error {
  constructor(public status: 401 | 403, message: string) {
    super(message);
  }
}

/** המשתמש המחובר, כפי שנגזר מה-ID token המאומת (לרישום "מי עשה את זה" בלוגים/הערות). */
export interface AuthedUser {
  uid: string;
  name?: string;
  email?: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      authedUser?: AuthedUser;
    }
  }
}

/**
 * מאמת Firebase ID token מה-header ובודק את custom claim "role".
 * Admin SDK עוקף את firestore.rules, לכן ההרשאה נאכפת כאן מחדש בכל route.
 * מחזיר את המשתמש המפוענח, לשימוש ברישום מי ביצע פעולה.
 */
export async function authorize(
  authHeader: string | undefined,
  roles: Role[]
): Promise<AuthedUser> {
  const header = authHeader ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) throw new AuthError(401, "חסר token");

  let decoded: admin.auth.DecodedIdToken;
  try {
    decoded = await admin.auth().verifyIdToken(token);
  } catch {
    throw new AuthError(401, "token לא תקין");
  }
  if (!decoded.role || !roles.includes(decoded.role)) {
    throw new AuthError(403, "אין הרשאה");
  }
  return { uid: decoded.uid, name: decoded.name, email: decoded.email };
}

/** middleware ל-Express: admin/sales בלבד (לידים, לקוחות, לומדות, משימות). */
export function requireRole(roles: Role[]) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      req.authedUser = await authorize(req.headers.authorization, roles);
      next();
    } catch (err) {
      if (err instanceof AuthError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      next(err);
    }
  };
}
