/** מייל שצריך להציג ולהדגיש כשנפתח ליד מהתראה. נשמר בזיכרון עד שמסך הליד מציג אותו. */
let pendingEmailId: string | null = null;

export function setPendingEmailFocus(emailId: string | null) {
  pendingEmailId = emailId;
}

export function peekPendingEmailFocus(): string | null {
  return pendingEmailId;
}

export function clearPendingEmailFocus() {
  pendingEmailId = null;
}
