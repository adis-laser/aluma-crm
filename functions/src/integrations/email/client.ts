import nodemailer, { type Transporter } from "nodemailer";

let cachedTransport: Transporter | null = null;

function getTransport(): Transporter {
  if (cachedTransport) return cachedTransport;
  const user = process.env.GMAIL_SENDER_EMAIL;
  const pass = process.env.GMAIL_APP_PASSWORD;
  if (!user || !pass) {
    throw new Error("שליחת מייל לא מוגדרת: חסרים GMAIL_SENDER_EMAIL / GMAIL_APP_PASSWORD.");
  }
  cachedTransport = nodemailer.createTransport({
    service: "gmail",
    auth: { user, pass },
  });
  return cachedTransport;
}

/** שליחת מייל יוצא דרך חשבון ה-Gmail של העסק (App Password). */
export async function sendEmail(opts: { to: string; subject: string; text: string }): Promise<void> {
  const transport = getTransport();
  await transport.sendMail({
    from: process.env.GMAIL_SENDER_EMAIL,
    to: opts.to,
    subject: opts.subject,
    text: opts.text,
  });
}
