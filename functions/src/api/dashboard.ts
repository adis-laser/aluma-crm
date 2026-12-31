import { Router } from "express";
import * as admin from "firebase-admin";
import { requireRole } from "./auth";
import { ApiError, serializeTaskDocs } from "./utils";

/** אזור הזמן של העסק: גבולות החודש נקבעים לפי שעון ישראל, לא לפי UTC של השרת. */
const BUSINESS_TZ = "Asia/Jerusalem";

interface ZonedParts {
  year: number;
  month: number; // 0-11
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function zonedParts(date: Date, tz: string): ZonedParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return {
    year: get("year"),
    month: get("month") - 1,
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
    second: get("second"),
  };
}

/** תחילת חודש (חודש 0-11, חודש 12 נופל לינואר הבא) בשעון האזור, כ-Date של UTC. */
function startOfMonthInZone(year: number, month: number, tz: string): Date {
  const wall = Date.UTC(year, month, 1); // Date.UTC מטפל בגלישת חודשים
  const p = zonedParts(new Date(wall), tz);
  const zonedAsUtc = Date.UTC(p.year, p.month, p.day, p.hour, p.minute, p.second);
  return new Date(wall - (zonedAsUtc - wall));
}

/** טווח החודש הקלנדרי הנוכחי בשעון העסק: [from, to). */
function currentMonthRange(now: Date, tz = BUSINESS_TZ): { from: Date; to: Date } {
  const { year, month } = zonedParts(now, tz);
  return {
    from: startOfMonthInZone(year, month, tz),
    to: startOfMonthInZone(year, month + 1, tz),
  };
}

/** חלון ליד נכנס מ-query params (from/to ISO), ברירת מחדל = החודש הנוכחי. */
function leadsWindow(query: Record<string, unknown>): { from: Date; to: Date } {
  const { from, to } = query;
  if (!from || !to) return currentMonthRange(new Date());
  const f = new Date(String(from));
  const t = new Date(String(to));
  if (isNaN(f.getTime()) || isNaN(t.getTime())) throw new ApiError(400, "from/to לא תקינים");
  return { from: f, to: t };
}

async function countOf(query: admin.firestore.Query): Promise<number> {
  return (await query.count().get()).data().count;
}

/**
 * מדדי דשבורד:
 * - newLeads: לידים בסטטוס "ליד חדש" שנוצרו בחלון (ברירת מחדל: החודש).
 * - lomdasToOpenThisMonth: לומדות שתאריך היעד לפתיחה שלהן בחודש.
 * - activeLomdas: סך הלומדות בסטטוס "פעיל".
 * - licensesEndingThisMonth: לפי לומדה (לא לפי לקוח) - רישיון שמסתיים בחודש,
 *   לא כולל לומדות "לא פעיל" או עם חידוש אוטומטי - כמו הסינון "סיום רישיון"
 *   במסך הלומדות, כדי שהמספר בכרטיס יתאים למה שרואים אחרי לחיצה עליו.
 * - activeLomdasByClient: מפה clientId -> מספר לומדות פעילות.
 */
async function buildSummary(query: Record<string, unknown>) {
  const db = admin.firestore();
  const month = currentMonthRange(new Date());
  const leads = leadsWindow(query);
  const lomdas = db.collection("lomdas");

  const [newLeads, lomdasToOpen, licensesEndingSnap, activeSnap] = await Promise.all([
    countOf(
      db
        .collection("leads")
        .where("status", "==", "ליד חדש")
        .where("createdAt", ">=", leads.from)
        .where("createdAt", "<", leads.to)
    ),
    countOf(
      lomdas
        .where("openTargetDate", ">=", month.from)
        .where("openTargetDate", "<", month.to)
    ),
    lomdas
      .where("licenseEndDate", ">=", month.from)
      .where("licenseEndDate", "<", month.to)
      .select("status", "autoRenew")
      .get(),
    lomdas.where("status", "==", "פעיל").select("clientId").get(),
  ]);
  const licensesEnding = licensesEndingSnap.docs.filter(
    (d) => d.get("status") !== "לא פעיל" && d.get("autoRenew") !== true
  ).length;

  const activeByClient: Record<string, number> = {};
  for (const doc of activeSnap.docs) {
    const clientId = doc.get("clientId");
    if (typeof clientId === "string") {
      activeByClient[clientId] = (activeByClient[clientId] ?? 0) + 1;
    }
  }

  return {
    month: { from: month.from.toISOString(), to: month.to.toISOString() },
    newLeads: { count: newLeads, from: leads.from.toISOString(), to: leads.to.toISOString() },
    lomdasToOpenThisMonth: lomdasToOpen,
    activeLomdas: activeSnap.size,
    licensesEndingThisMonth: licensesEnding,
    activeLomdasByClient: activeByClient,
  };
}

/** GET /api/dashboard - מדדי הדשבורד המסכם. */
export const dashboardRouter = Router();
dashboardRouter.use(requireRole(["admin", "sales"]));
dashboardRouter.get("/", async (req, res) => {
  res.json(await buildSummary(req.query));
});

/** GET /api/dashboard/renewal-reminders-sent - תזכורות חידוש שנשלחו (ידני ואוטומטי), החדשות קודם. */
dashboardRouter.get("/renewal-reminders-sent", async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 20, 100);
  const snap = await admin
    .firestore()
    .collection("renewalReminderLog")
    .orderBy("sentAt", "desc")
    .limit(limit)
    .get();
  res.json(
    snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        lomdaId: data.lomdaId,
        clientId: data.clientId,
        clientName: data.clientName,
        lomdaType: data.lomdaType,
        window: data.window,
        sentAt: (data.sentAt as admin.firestore.Timestamp).toDate().toISOString(),
      };
    })
  );
});

/** GET /api/dashboard/lead-followups-sent - מיילי פולואפ אוטומטיים שנשלחו ללידים, החדשים קודם. */
dashboardRouter.get("/lead-followups-sent", async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 20, 100);
  const snap = await admin
    .firestore()
    .collection("leadFollowUpLog")
    .orderBy("sentAt", "desc")
    .limit(limit)
    .get();
  res.json(
    snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        leadId: data.leadId,
        companyName: data.companyName,
        contactName: data.contactName ?? null,
        step: data.step,
        sentAt: (data.sentAt as admin.firestore.Timestamp).toDate().toISOString(),
      };
    })
  );
});

/** GET /api/dashboard/open-tasks - משימות לומדה פתוחות (collectionGroup על פני כל הלומדות), הישנות ביותר קודם. */
dashboardRouter.get("/open-tasks", async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 10, 50);
  const snap = await admin
    .firestore()
    .collectionGroup("tasks")
    .where("status", "==", "בעבודה/דורש התייחסות")
    .orderBy("createdAt", "asc")
    .limit(limit)
    .get();
  res.json(serializeTaskDocs(snap.docs));
});
