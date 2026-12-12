/**
 * Audit log use cases (spec 004, decision 029; S-12, A-4).
 * - `auditStatement`: what specs 008 and 014 call to record a catalog change. It returns the
 *   insert for the caller's batch and never runs on its own.
 * - `readAudit`: one page for the "Bitácora" screen.
 */
import {
  AUDIT_PAGE_SIZE,
  type AuditEntry,
  type AuditPage,
  type AuditQuery,
  AuditValue,
  NewAuditEntry,
} from '../../../shared/audit';
import {
  type AuditRow,
  insertAuditEntry,
  insertAuditEntryIfPartStamp,
  listAuditEntries,
  listAuditEntriesForPart,
  type NewAuditRow,
} from '../db/audit';
import type { Db } from '../db/client';
import type { Env } from '../env';

/** ISO 8601 in UTC with milliseconds, so stored times compare as text. */
const utc = (iso: string) => new Date(iso).toISOString();

function toRow(input: NewAuditEntry): NewAuditRow {
  const e = NewAuditEntry.parse(input);
  return {
    at: utc(e.at),
    admin_id: e.adminId,
    admin_email: e.adminEmail,
    kind: e.kind,
    part_id: e.partId,
    part_name: e.partName,
    old_value: e.oldValue === null ? null : JSON.stringify(e.oldValue),
    new_value: JSON.stringify(e.newValue),
    origin: e.origin,
    proposal_id: e.proposalId,
    origin_text: e.originText,
  };
}

/**
 * Validates an entry and returns its insert, to go in the same `db.batch([...])` as the change.
 * Throws on an invalid entry (a bug in the calling spec), before anything is built.
 */
/**
 * The validated row of an entry, for data access that writes entries in bulk (spec 014's
 * approvals). Throws on an invalid entry, like `auditStatement`.
 */
export function auditRow(input: NewAuditEntry): NewAuditRow {
  return toRow(input);
}

export function auditStatement(d: Db, input: NewAuditEntry) {
  return insertAuditEntry(d, toRow(input));
}

/**
 * Same, but the entry is only written if the part still has `expectedUpdatedAt` when the batch
 * runs (decision 032). Put it BEFORE the guarded update in the batch.
 */
export function auditStatementIfPartUnchanged(
  d: Db,
  input: NewAuditEntry,
  expectedUpdatedAt: string,
) {
  return insertAuditEntryIfPartStamp(d, toRow(input), input.partId, expectedUpdatedAt);
}

export function toEntry(row: AuditRow): AuditEntry {
  return {
    id: row.id,
    at: row.at,
    adminEmail: row.admin_email,
    kind: row.kind as AuditEntry['kind'],
    partId: row.part_id,
    partName: row.part_name,
    oldValue: row.old_value === null ? null : AuditValue.parse(JSON.parse(row.old_value)),
    newValue: AuditValue.parse(JSON.parse(row.new_value)),
    origin: row.origin as AuditEntry['origin'],
    proposalId: row.proposal_id,
    originText: row.origin_text,
  };
}

/** One page, newest first; one extra row is read to know whether there is a next page. */
export async function readAudit(env: Env, query: AuditQuery): Promise<AuditPage> {
  const rows = await listAuditEntries(
    env.DB,
    { ...query, since: query.since ? utc(query.since) : undefined },
    AUDIT_PAGE_SIZE + 1,
  );
  const page = rows.slice(0, AUDIT_PAGE_SIZE);
  const last = page.at(-1);
  return {
    entries: page.map(toEntry),
    nextBefore: rows.length > AUDIT_PAGE_SIZE && last ? last.id : null,
  };
}

/** The last `limit` entries of one part, newest first (spec 008, "Últimos cambios"). */
export async function readPartHistory(env: Env, partId: string, limit = 5): Promise<AuditEntry[]> {
  return (await listAuditEntriesForPart(env.DB, partId, limit)).map(toEntry);
}
