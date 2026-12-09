/**
 * Data access for the audit log (spec 004, decision 029), through Drizzle (decision 024).
 * Append-only: there is an insert builder and a read; nothing here updates or deletes, and the
 * database refuses it anyway (triggers).
 */
import { and, desc, eq, gte, lt, sql } from 'drizzle-orm';
import { type Db, db } from './client';
import { audit_log, parts } from './schema';

export type AuditRow = typeof audit_log.$inferSelect;
export type NewAuditRow = typeof audit_log.$inferInsert;

/**
 * The insert of one entry, NOT executed: the caller puts it in its own `db.batch([...])`
 * together with the catalog change it records (A-4), so both are saved or neither.
 */
export function insertAuditEntry(d: Db, row: NewAuditRow) {
  return d.insert(audit_log).values(row);
}

/**
 * The insert of one entry only if the part still has `stamp` when it runs (decision 032):
 * `INSERT INTO audit_log SELECT <the entry's values> FROM parts WHERE id = ? AND updated_at = ?`.
 * No matching row, no entry. Not executed: it goes in the caller's batch BEFORE the update.
 */
export function insertAuditEntryIfPartStamp(
  d: Db,
  row: NewAuditRow,
  partId: string,
  stamp: string,
) {
  const v = (value: string | null | undefined) => sql`${value ?? null}`;
  return d.insert(audit_log).select(
    d
      .select({
        // NULL id: SQLite assigns the next autoincrement value.
        id: sql<number>`NULL`.as('id'),
        at: v(row.at).as('at'),
        admin_id: v(row.admin_id).as('admin_id'),
        admin_email: v(row.admin_email).as('admin_email'),
        kind: v(row.kind).as('kind'),
        part_id: v(row.part_id).as('part_id'),
        part_name: v(row.part_name).as('part_name'),
        old_value: v(row.old_value).as('old_value'),
        new_value: v(row.new_value).as('new_value'),
        origin: v(row.origin).as('origin'),
        proposal_id: v(row.proposal_id).as('proposal_id'),
        origin_text: v(row.origin_text).as('origin_text'),
      })
      .from(parts)
      .where(and(eq(parts.id, partId), eq(parts.updated_at, stamp))),
  );
}

/** The last entries of one part, newest first (spec 008, "Últimos cambios"). */
export async function listAuditEntriesForPart(
  binding: D1Database,
  partId: string,
  limit: number,
): Promise<AuditRow[]> {
  return db(binding)
    .select()
    .from(audit_log)
    .where(eq(audit_log.part_id, partId))
    .orderBy(desc(audit_log.id))
    .limit(limit);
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
