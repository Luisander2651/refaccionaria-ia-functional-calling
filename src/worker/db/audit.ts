/**
 * Data access for the audit log (spec 004, decision 029), through Drizzle (decision 024).
 * Append-only: there is an insert builder and a read; nothing here updates or deletes, and the
 * database refuses it anyway (triggers).
 */
import { and, desc, eq, gte, lt, sql } from 'drizzle-orm';
import { type Db, db } from './client';
import { audit_log } from './schema';

export type AuditRow = typeof audit_log.$inferSelect;
export type NewAuditRow = typeof audit_log.$inferInsert;

/**
 * The insert of one entry, NOT executed: the caller puts it in its own `db.batch([...])`
 * together with the catalog change it records (A-4), so both are saved or neither.
 */
export function insertAuditEntry(d: Db, row: NewAuditRow) {
  return d.insert(audit_log).values(row);
}

export type AuditFilter = {
  kind?: string;
  origin?: string;
  /** ISO 8601 UTC; entries at or after it. */
  since?: string;
  /** Part name contains this text, case-insensitive; `%` and `_` match literally. */
  q?: string;
  /** Entries with an id lower than this (page cursor). */
  before?: number;
};

/** `LIKE` pattern for "contains", with the wildcards and the escape character escaped. */
export function containsPattern(text: string): string {
  return `%${text.toLowerCase().replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
}

/** Newest first, at most `limit` rows. */
export async function listAuditEntries(
  binding: D1Database,
  filter: AuditFilter,
  limit: number,
): Promise<AuditRow[]> {
  const conditions = [
    filter.kind ? eq(audit_log.kind, filter.kind) : undefined,
    filter.origin ? eq(audit_log.origin, filter.origin) : undefined,
    filter.since ? gte(audit_log.at, filter.since) : undefined,
    filter.before ? lt(audit_log.id, filter.before) : undefined,
    filter.q
      ? sql`lower(${audit_log.part_name}) LIKE ${containsPattern(filter.q)} ESCAPE '\\'`
      : undefined,
  ];
  return db(binding)
    .select()
    .from(audit_log)
    .where(and(...conditions))
    .orderBy(desc(audit_log.id))
    .limit(limit);
}
