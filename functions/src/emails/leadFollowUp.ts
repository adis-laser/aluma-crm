const LOGO_URL = "https://aluma-crm.web.app/email/aluma-logo.png";

const STEP_SUBJECT: Record<1 | 2 | 3, string> = {
  1: "בואו נסגור את זה ביחד",
  2: "לא רוצים שתפספסו את זה",
  3: "הזמן הנכון להתקדם",
};

const STEP_CTA: Record<1 | 2 | 3, string> = {
  1: "קבעו שיחה עכשיו ←",
  2: "דברו איתנו ←",
  3: "בואו נתקדם ←",
};

function stepBody(step: 1 | 2 | 3, lomdaType: string | undefined): string {
  const about = lomdaType ? `ב<b>"${lomdaType}"</b> ` : "";
  if (step === 1)
    return `ראינו שהתעניינתם ${about}- ואנחנו כאן כדי לעזור לכם להתקדם מהר ופשוט. שיחה קצרה של כמה דקות, וסוגרים ביחד את כל הפרטים.`;
  if (step === 2)
    return `ארגונים רבים כבר סוגרים איתנו את זה ${about}החודש - לא רוצים שתישארו מאחור. השאירו לנו הודעה ונחזור אליכם עוד היום.`;
  return `רצינו לחזור אליכם פעם נוספת ${about}. אם זה עדיין רלוונטי עבורכם - נשמח להתקדם ביחד, ואם לא - אין צורך לעשות דבר.`;
}

function stepDots(step: 1 | 2 | 3): string {
  return [1, 2, 3]
    .map(
      (n) =>
        `<span style="display:inline-block;width:7px;height:7px;border-radius:50%;margin:0 3px;` +
        `background:${n === step ? "#2563eb" : "#dbe3ee"};"></span>`
    )
    .join("");
}

/**
 * תוכן מייל פולואפ אוטומטי ללידים (3 הודעות ברצף, כל יומיים) - נושא וגוף משתנים לפי השלב
 * ולפי סוג הלומדה שהליד ביקש (אם ידוע), עם קישור "הפסקת שליחה" חובה בתחתית (ר' leadsWebhook.ts).
 */
export function buildLeadFollowUpEmail(
  lead: { companyName: string; contactName?: string; interestedLomdaType?: string },
  step: 1 | 2 | 3,
  unsubscribeUrl: string
): { subject: string; html: string; text: string } {
  const name = lead.contactName || lead.companyName;
  const greeting = `שלום ${name},`;
  const subject = STEP_SUBJECT[step];
  const body = stepBody(step, lead.interestedLomdaType);
  const interestBadge = lead.interestedLomdaType
    ? `<div style="text-align:center;margin:0 0 20px;">` +
      `<span style="display:inline-block;background:#eff6ff;color:#1e3a8a;border:1px solid #bfdbfe;` +
      `border-radius:999px;padding:6px 16px;font-size:13px;font-weight:bold;">` +
      `🎓 ${lead.interestedLomdaType}</span></div>`
    : "";
  const html =
    `<div dir="rtl" style="font-family:Arial,sans-serif;background:#f4f6fb;padding:24px 0;">` +
    `<div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;` +
    `box-shadow:0 2px 10px rgba(30,58,138,0.1);">` +
    `<div style="height:5px;background:linear-gradient(90deg,#2563eb,#60a5fa);"></div>` +
    `<div style="background:#ffffff;padding:22px 24px 18px;text-align:center;border-bottom:1px solid #eef2f7;">` +
    `<img src="${LOGO_URL}" alt="אלומה בטיחות ופיתוח הדרכות" width="140" style="display:inline-block;">` +
    `<div style="margin-top:10px;">${stepDots(step)}` +
    `<span style="color:#94a3b8;font-size:11px;margin-right:8px;vertical-align:middle;">פנייה ${step} מתוך 3</span></div>` +
    `</div>` +
    `<div style="padding:30px 26px 24px;">` +
    `${interestBadge}` +
    `<p style="margin:0 0 14px;color:#1e293b;font-size:16px;font-weight:bold;">${greeting}</p>` +
    `<p style="margin:0 0 22px;color:#334155;font-size:15px;line-height:1.75;">${body}</p>` +
    `<div style="text-align:center;margin:28px 0 20px;">` +
    `<a href="mailto:service@hadrachot.co.il?subject=${encodeURIComponent(subject)}" ` +
    `style="display:inline-block;padding:14px 36px;background-color:#2563eb;color:#ffffff;` +
    `text-decoration:none;border-radius:999px;font-weight:bold;font-size:15px;font-family:Arial,sans-serif;` +
    `box-shadow:0 2px 6px rgba(37,99,235,0.35);">${STEP_CTA[step]}</a></div>` +
    `<p style="margin:0;color:#94a3b8;font-size:13px;line-height:1.6;text-align:center;">אפשר גם פשוט להשיב למייל הזה.</p>` +
    `</div>` +
    `<div style="background:#f8fafc;padding:18px 24px;text-align:center;border-top:1px solid #e2e8f0;">` +
    `<p style="margin:0;color:#475569;font-size:13px;">בברכה, <b>צוות אלומה</b></p>` +
    `<p style="margin:4px 0 0;font-size:12px;">` +
    `<a href="mailto:adis@hadrachot.co.il" style="color:#2563eb;text-decoration:none;">adis@hadrachot.co.il</a> · ` +
    `<a href="https://www.hadrachot.co.il" style="color:#2563eb;text-decoration:none;">www.hadrachot.co.il</a></p>` +
    `<p style="margin:10px 0 0;font-size:11px;">` +
    `<a href="${unsubscribeUrl}" style="color:#94a3b8;text-decoration:underline;">הפסקת קבלת הודעות מעקב אוטומטיות</a></p>` +
    `</div></div></div>`;
  const plainBody = body.replace(/<\/?b>/g, "").replace("  ", " ");
  const text = `${greeting}\n${plainBody}\n\nלתיאום, אפשר להשיב למייל זה.\n\nבברכה,\nצוות אלומה\n\nלהפסקת קבלת הודעות מעקב: ${unsubscribeUrl}`;
  return { subject, html, text };
}
