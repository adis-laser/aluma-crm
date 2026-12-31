const LOGO_URL = "https://aluma-crm.web.app/email/aluma-logo.png";

const STEP_SUBJECT: Record<1 | 2 | 3, string> = {
  1: "המשך לפנייה שלכם",
  2: "עדיין כאן בשבילכם",
  3: "פנייה אחרונה במעקב",
};

const STEP_BODY: Record<1 | 2 | 3, string> = {
  1: "פניתם אלינו לאחרונה, ורצינו לוודא שקיבלתם את כל המידע שצריך. נשמח לענות על כל שאלה ולהמשיך מכאן.",
  2: "עדיין כאן בשבילכם - אם יש שאלות נוספות, או שתרצו שנתאם שיחה קצרה, אנחנו זמינים.",
  3: "זו הפנייה האחרונה שלנו במעקב האוטומטי. אם זה עדיין רלוונטי עבורכם נשמח לשמוע מכם, ואם לא - אין צורך לעשות דבר.",
};

/**
 * תוכן מייל פולואפ אוטומטי ללידים (3 הודעות ברצף, כל יומיים) - נושא וגוף משתנים לפי השלב,
 * עיצוב כרטיס זהה לתזכורת החידוש, עם קישור "הפסקת שליחה" חובה בתחתית (ר' leadsWebhook.ts).
 */
export function buildLeadFollowUpEmail(
  lead: { companyName: string; contactName?: string },
  step: 1 | 2 | 3,
  unsubscribeUrl: string
): { subject: string; html: string; text: string } {
  const name = lead.contactName || lead.companyName;
  const greeting = `שלום ${name},`;
  const subject = STEP_SUBJECT[step];
  const body = STEP_BODY[step];
  const html =
    `<div dir="rtl" style="font-family:Arial,sans-serif;background:#f4f6fb;padding:24px 0;">` +
    `<div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;` +
    `box-shadow:0 1px 4px rgba(0,0,0,0.08);">` +
    `<div style="background:#1e3a8a;padding:20px 24px;text-align:center;">` +
    `<img src="${LOGO_URL}" alt="אלומה בטיחות ופיתוח הדרכות" width="140" style="display:inline-block;">` +
    `</div>` +
    `<div style="padding:28px 24px;">` +
    `<p style="margin:0 0 12px;color:#334155;font-size:15px;line-height:1.7;">${greeting}</p>` +
    `<p style="margin:0 0 20px;color:#334155;font-size:15px;line-height:1.7;">${body}</p>` +
    `<div style="text-align:center;margin:28px 0;">` +
    `<a href="mailto:service@hadrachot.co.il?subject=${encodeURIComponent(subject)}" ` +
    `style="display:inline-block;padding:14px 32px;background-color:#2563eb;color:#ffffff;` +
    `text-decoration:none;border-radius:8px;font-weight:bold;font-size:15px;font-family:Arial,sans-serif;">` +
    `תחזרו אליי</a></div>` +
    `<p style="margin:0;color:#64748b;font-size:13px;line-height:1.6;">אפשר גם פשוט להשיב למייל הזה.</p>` +
    `</div>` +
    `<div style="background:#f8fafc;padding:18px 24px;text-align:center;border-top:1px solid #e2e8f0;">` +
    `<p style="margin:0;color:#475569;font-size:13px;">בברכה, <b>צוות אלומה</b></p>` +
    `<p style="margin:4px 0 0;font-size:12px;">` +
    `<a href="mailto:adis@hadrachot.co.il" style="color:#2563eb;text-decoration:none;">adis@hadrachot.co.il</a> · ` +
    `<a href="https://www.hadrachot.co.il" style="color:#2563eb;text-decoration:none;">www.hadrachot.co.il</a></p>` +
    `<p style="margin:10px 0 0;font-size:11px;">` +
    `<a href="${unsubscribeUrl}" style="color:#94a3b8;text-decoration:underline;">הפסקת קבלת הודעות מעקב אוטומטיות</a></p>` +
    `</div></div></div>`;
  const text = `${greeting}\n${body}\n\nלתיאום, אפשר להשיב למייל זה.\n\nבברכה,\nצוות אלומה\n\nלהפסקת קבלת הודעות מעקב: ${unsubscribeUrl}`;
  return { subject, html, text };
}
