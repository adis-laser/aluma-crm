export type Role = "admin" | "sales";

/**
 * עדי (admin): גישה מלאה. מורן (sales): לידים + מעקב מכירות, צפייה/עדכון
 * לקוחות קיימים, מחירים/כספים של לומדות ורישיונות, הצעות מחיר/חשבוניות.
 * ההרשאה בפועל ננעלת ב-custom claim (role) על חשבון ה-Firebase Auth,
 * ונאכפת ב-firestore.rules.
 */
export interface AppUser {
  uid: string;
  name: string;
  email: string;
  role: Role;
}
