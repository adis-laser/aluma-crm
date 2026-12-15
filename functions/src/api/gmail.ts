import { Router } from "express";
import * as admin from "firebase-admin";
import {
  appUrl,
  buildAuthUrl,
  exchangeCode,
  profileEmail,
  syncAccount,
} from "../integrations/gmail/gmail";
import { requireRole } from "./auth";

/** חיבור Gmail אישי לכל משתמש: /api/gmail/connect, /callback, /status, /sync, /disconnect. */
export const gmailRouter = Router();

const STATE_TTL_MS = 15 * 60 * 1000;

/**
 * חזרה מ-Google. אין כאן אימות Firebase (הדפדפן מגיע מ-Google), לכן הזיהוי נעשה דרך state:
 * מזהה אקראי שנשמר ב-Firestore יחד עם ה-uid של המשתמש שהתחיל את החיבור.
 */
gmailRouter.get("/callback", async (req, res) => {
  const back = (status: string) => res.redirect(`${appUrl()}?gmail=${status}`);
  try {
    const code = typeof req.query.code === "string" ? req.query.code : "";
    const state = typeof req.query.state === "string" ? req.query.state : "";
    if (!code || !state) return back("error");

    const stateRef = admin.firestore().collection("gmailOAuthStates").doc(state);
    const stateSnap = await stateRef.get();
    if (!stateSnap.exists) return back("error");
    const { uid, createdAt } = stateSnap.data() as { uid: string; createdAt: admin.firestore.Timestamp };
    await stateRef.delete();
    if (Date.now() - createdAt.toMillis() > STATE_TTL_MS) return back("expired");

    const tokens = await exchangeCode(code);
    const email = await profileEmail(tokens.accessToken);
    const accountRef = admin.firestore().collection("gmailAccounts").doc(uid);
    const existing = await accountRef.get();
    const refreshToken = tokens.refreshToken ?? (existing.data()?.refreshToken as string | undefined);
    if (!refreshToken) return back("error");

    await accountRef.set(
      {
        uid,
        email,
        refreshToken,
        connectedAt: admin.firestore.Timestamp.now(),
        lastError: null,
      },
      { merge: true }
    );
    return back("connected");
  } catch (err) {
    console.error("חיבור Gmail נכשל", err);
    return back("error");
  }
});

gmailRouter.use(requireRole(["admin", "sales"]));

/** GET /api/gmail/connect - מחזיר כתובת להרשאה ב-Google, עם state שקשור למשתמש המחובר. */
gmailRouter.get("/connect", async (req, res) => {
  const uid = req.authedUser!.uid;
  const state = admin.firestore().collection("gmailOAuthStates").doc().id;
  await admin.firestore().collection("gmailOAuthStates").doc(state).set({
    uid,
    createdAt: admin.firestore.Timestamp.now(),
  });
  res.json({ url: buildAuthUrl(state) });
});

/** GET /api/gmail/status - האם החשבון של המשתמש המחובר מחובר, ומתי הסנכרון האחרון. */
gmailRouter.get("/status", async (req, res) => {
  const snap = await admin.firestore().collection("gmailAccounts").doc(req.authedUser!.uid).get();
  if (!snap.exists) {
    res.json({ connected: false });
    return;
  }
  const data = snap.data() as {
    email: string;
    lastSyncAt?: admin.firestore.Timestamp | null;
    lastError?: string | null;
  };
  res.json({
    connected: true,
    email: data.email,
    lastSyncAt: data.lastSyncAt ? data.lastSyncAt.toDate().toISOString() : null,
    lastError: data.lastError ?? null,
  });
});

/** POST /api/gmail/sync - סנכרון ידני של החשבון של המשתמש המחובר. */
gmailRouter.post("/sync", async (req, res) => {
  const result = await syncAccount(req.authedUser!.uid);
  res.json({ ok: true, ...result });
});

/** DELETE /api/gmail/disconnect - מנתק את חשבון ה-Gmail של המשתמש (מוחק את ה-refresh token אצלנו). */
gmailRouter.delete("/disconnect", async (req, res) => {
  await admin.firestore().collection("gmailAccounts").doc(req.authedUser!.uid).delete();
  res.json({ ok: true });
});
