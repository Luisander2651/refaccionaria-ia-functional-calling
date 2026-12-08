-- Spec 004 (decision 029): the audit log is append-only in the database itself.
-- Custom migration (drizzle-kit generate --custom): Drizzle's schema can't express triggers.
-- Backward compatible: only adds triggers.
CREATE TRIGGER `audit_log_no_update` BEFORE UPDATE ON `audit_log`
BEGIN
  SELECT RAISE(ABORT, 'audit_log is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER `audit_log_no_delete` BEFORE DELETE ON `audit_log`
BEGIN
  SELECT RAISE(ABORT, 'audit_log is append-only');
END;
