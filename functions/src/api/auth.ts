import * as admin from "firebase-admin";
import { NextFunction, Request, Response } from "express";
import type { Role } from "../types";

/** שגיאת הרשאה עם סטטוס HTTP, לשימוש גם בפונקציות שאינן Express (למשל הדשבורד). */
export class AuthError extends Error {
  constructor(public status: 401 | 403, message: string) {
    super(message);
  }
}

/**
 * מאמת Firebase ID token מה-header ובודק את custom claim "role".
 * Admin SDK עוקף את firestore.rules, לכן ההרשאה נאכפת כאן מחדש בכל route.
 */
export async function authorize(authHeader: string | undefined, roles: Role[]): Promise<void> {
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
}

/** middleware ל-Express: admin/sales בלבד (לידים, לקוחות, לומדות, משימות). */
export function requireRole(roles: Role[]) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      await authorize(req.headers.authorization, roles);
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
