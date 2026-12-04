/**
 * D1 schema in TypeScript (decision 024): the single source for drizzle-kit, which generates
 * the migrations in migrations/ (applied by wrangler). Property names are the column names,
 * snake_case, so row types read the same as the SQL. Dates are ISO 8601 UTC text.
 */
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** Spec 002: panel admins. Email stored trimmed and lowercase. */
export const admins = sqliteTable('admins', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  password_hash: text('password_hash').notNull(),
  password_salt: text('password_salt').notNull(),
  password_iterations: integer('password_iterations').notNull(),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
});

/** Spec 002: sessions; only the SHA-256 of the token is stored. */
export const sessions = sqliteTable(
  'sessions',
  {
    token_hash: text('token_hash').primaryKey(),
    admin_id: text('admin_id')
      .notNull()
      .references(() => admins.id),
    created_at: text('created_at').notNull(),
    last_seen_at: text('last_seen_at').notNull(),
    expires_at: text('expires_at').notNull(),
    revoked_at: text('revoked_at'),
  },
  (t) => [index('sessions_admin').on(t.admin_id)],
);

/** Spec 002: login attempts for the email + IP lockout (decision 022). */
export const login_attempts = sqliteTable(
  'login_attempts',
  {
    id: integer('id').primaryKey(),
    email: text('email').notNull(),
    ip: text('ip').notNull(),
    attempted_at: text('attempted_at').notNull(),
    succeeded: integer('succeeded').notNull(),
  },
  (t) => [index('login_attempts_pair').on(t.email, t.ip, t.attempted_at)],
);

export const schema = { admins, sessions, login_attempts };
