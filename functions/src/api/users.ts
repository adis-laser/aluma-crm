import { Router } from "express";
import * as admin from "firebase-admin";
import type { AppUser, Role } from "../types";
import { requireRole } from "./auth";
import { ApiError, requireFields } from "./utils";

const ROLES: Role[] = ["admin", "sales"];

export const usersRouter = Router();
// ניהול משתמשים והרשאות - אדמין בלבד.
usersRouter.use(requireRole(["admin"]));

function validateRole(role: unknown): Role {
  if (typeof role !== "string" || !ROLES.includes(role as Role)) {
    throw new ApiError(400, `תפקיד לא תקין: ${String(role)}`);
  }
  return role as Role;
}

usersRouter.get("/", async (_req, res) => {
  const snap = await admin.firestore().collection("users").get();
  res.json(snap.docs.map((d) => d.data() as AppUser));
});

/**
 * יצירת משתמש: חשבון Firebase Auth + custom claim role + מסמך users/{uid}.
 * שינוי ה-claim נכנס לתוקף רק בהתחברות הבאה/רענון token של המשתמש.
 */
usersRouter.post("/", async (req, res) => {
  const body = req.body ?? {};
  requireFields(body, ["name", "email", "password", "role"]);
  const role = validateRole(body.role);

  let userRecord: admin.auth.UserRecord;
  try {
    userRecord = await admin.auth().createUser({
      email: String(body.email),
      password: String(body.password),
      displayName: String(body.name),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new ApiError(400, `יצירת המשתמש נכשלה: ${message}`);
  }

  await admin.auth().setCustomUserClaims(userRecord.uid, { role });
  const appUser: AppUser = { uid: userRecord.uid, name: String(body.name), email: String(body.email), role };
  await admin.firestore().collection("users").doc(userRecord.uid).set(appUser);
  res.status(201).json(appUser);
});

/** עדכון שם ו/או תפקיד של משתמש קיים. */
usersRouter.patch("/:uid", async (req, res) => {
  const { uid } = req.params;
  const snap = await admin.firestore().collection("users").doc(uid).get();
  if (!snap.exists) throw new ApiError(404, "לא נמצא");

  const body = req.body ?? {};
  const updates: Partial<AppUser> = {};
  if (body.name !== undefined) updates.name = String(body.name);
  if (body.role !== undefined) {
    const role = validateRole(body.role);
    updates.role = role;
    await admin.auth().setCustomUserClaims(uid, { role });
  }

  await snap.ref.update(updates);
  res.json({ ...(snap.data() as AppUser), ...updates });
});
