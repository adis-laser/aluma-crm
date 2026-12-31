import cors from "cors";
import express, { ErrorRequestHandler } from "express";
import { onRequest } from "firebase-functions/v2/https";
import { clientsRouter } from "./clients";
import { customFieldsRouter } from "./customFields";
import { dashboardRouter } from "./dashboard";
import { debugBackfillLeadInterestRouter } from "./debugBackfillLeadInterest";
import { gmailRouter } from "./gmail";
import { notificationsRouter, publicNotificationCount } from "./notifications";
import { searchRouter } from "./search";
import { emailTagsRouter } from "./emailTags";
import { leadsRouter } from "./leads";
import { leadsWebhookRouter } from "./leadsWebhook";
import { lomdasRouter } from "./lomdas";
import { morningRouter } from "./morning";
import { priceListRouter } from "./priceList";
import { quotesRouter } from "./quotes";
import { tasksRouter } from "./tasks";
import { usersRouter } from "./users";
import { ApiError } from "./utils";

const app = express();
app.use(cors());
app.use(express.json());

/** ציבורי, קריאה בלבד, בלי כניסה: מספר ההתראות הפתוחות של הבעלים (לווידג'ט). */
app.get("/api/public/notification-count", publicNotificationCount);

app.use("/api/debug-backfill-lead-interest", debugBackfillLeadInterestRouter);
app.use("/api/dashboard", dashboardRouter);
app.use("/api/gmail", gmailRouter);
app.use("/api/notifications", notificationsRouter);
app.use("/api/search", searchRouter);
app.use("/api/email-tags", emailTagsRouter);
app.use("/api/leads-webhook", leadsWebhookRouter);
app.use("/api/leads", leadsRouter);
app.use("/api/clients", clientsRouter);
app.use("/api/lomdas/:lomdaId/morning", morningRouter);
app.use("/api/lomdas", lomdasRouter);
app.use("/api/price-list", priceListRouter);
app.use("/api/quotes", quotesRouter);
app.use("/api/tasks", tasksRouter);
app.use("/api/users", usersRouter);
app.use("/api/custom-fields", customFieldsRouter);

const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ApiError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  console.error(err);
  res.status(500).json({ error: "שגיאת שרת" });
};
app.use(errorHandler);

/** כל ה-REST של המערכת (לידים, לקוחות, לומדות ומשימות) תחת /api/*. */
export const api = onRequest({ invoker: "public" }, app);
