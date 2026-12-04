-- Migration 0002: admins, sessions and login attempts (spec 002, decision 022).
-- Backward compatible: only adds tables. Dates are ISO 8601 UTC text.

CREATE TABLE admins (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  password_iterations INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Named unique index (not an inline UNIQUE), so it matches the Drizzle schema (spec 020).
CREATE UNIQUE INDEX admins_email_unique ON admins (email);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL REFERENCES admins (id),
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT
);

CREATE INDEX sessions_admin ON sessions (admin_id);

CREATE TABLE login_attempts (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL,
  ip TEXT NOT NULL,
  attempted_at TEXT NOT NULL,
  succeeded INTEGER NOT NULL
);

CREATE INDEX login_attempts_pair ON login_attempts (email, ip, attempted_at);
