/** Data access for admins (spec 002). Every query is prepared and bound (A-1, S-06). */
export type AdminRow = {
  id: string;
  email: string;
  password_hash: string;
  password_salt: string;
  password_iterations: number;
};

export function findAdminByEmail(db: D1Database, email: string): Promise<AdminRow | null> {
  return db
    .prepare(
      'SELECT id, email, password_hash, password_salt, password_iterations FROM admins WHERE email = ?',
    )
    .bind(email)
    .first<AdminRow>();
}

export function findAdminEmailById(db: D1Database, id: string): Promise<{ email: string } | null> {
  return db.prepare('SELECT email FROM admins WHERE id = ?').bind(id).first<{ email: string }>();
}
