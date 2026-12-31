const LOGO_URL = "https://aluma-crm.web.app/email/aluma-logo.png";

/**
 * תוכן מייל תזכורת חידוש רישיון (נושא, HTML מעוצב כרטיס עם כפתור "תחזרו אליי", וטקסט חלופי) -
 * זהה בין שליחה ידנית (כפתור בכרטיס הלומדה) לאוטומטית (21/7 ימים לפני סיום הרישיון).
 */
export function buildRenewalReminderEmail(lomdaType: string): { subject: string; html: string; text: string } {
  const subject = `חידוש רישיון לומדה ${lomdaType}`;
  const replySubject = encodeURIComponent(subject);
  const html =
    `<div dir="rtl" style="font-family:Arial,sans-serif;background:#f4f6fb;padding:24px 0;">` +
    `<div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;` +
    `box-shadow:0 1px 4px rgba(0,0,0,0.08);">` +
    `<div style="background:#ffffff;padding:20px 24px;text-align:center;border-bottom:1px solid #eef2f7;">` +
    `<img src="${LOGO_URL}" alt="אלומה בטיחות ופיתוח הדרכות" width="140" style="display:inline-block;">` +
    `</div>` +
    `<div style="padding:28px 24px;">` +
    `<h2 style="margin:0 0 16px;color:#1e293b;font-size:18px;">תזכורת חידוש רישיון</h2>` +
    `<p style="margin:0 0 12px;color:#334155;font-size:15px;line-height:1.7;">שלום,</p>` +
    `<p style="margin:0 0 20px;color:#334155;font-size:15px;line-height:1.7;">` +
    `רישיון הלומדה "<b>${lomdaType}</b>" מסתיים בקרוב, ונשמח לחדש אותו עבורכם.</p>` +
    `<div style="text-align:center;margin:28px 0;">` +
    `<a href="mailto:service@hadrachot.co.il?subject=${replySubject}" ` +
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
    `</div></div></div>`;
  const text =
    `שלום,\nרישיון הלומדה "${lomdaType}" מסתיים בקרוב, ונשמח לחדש אותו עבורכם.\n` +
    `לתיאום, אפשר להשיב למייל זה.\n\nבברכה,\nצוות אלומה`;
  return { subject, html, text };
}
