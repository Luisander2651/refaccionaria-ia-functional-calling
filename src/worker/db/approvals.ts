/**
 * Data access for approving and rejecting price proposals (spec 014; decisions 032, 051). The
 * only proposal code that writes the catalog and the audit log; called only by the approval
 * service behind admin routes, never by the MCP tools (A-3, checked by `architecture.test.ts`).
 * Like spec 019, a batch of any size travels as one bound JSON value (`json_each`).
 */
import { and, type Column, eq, type SQL, sql } from 'drizzle-orm';
import { db } from './client';
import {
  audit_log,
  brands,
  deactivation_proposals,
  new_product_proposals,
  parts,
  price_proposals,
} from './schema';

function inJson(column: Column, ids: string[]): SQL {
  return sql`${column} IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`;
}

/** One approval that changes the catalog: the part's new prices and its audit entry. */
export type Approval = {
  proposalId: string;
  partId: string;
  oldStamp: string;
  newStamp: string;
  buy: number;
  margin: number;
  sell: number;
  audit: {
    at: string;
    admin_id: string;
    admin_email: string;
    part_name: string;
    old_value: string;
    new_value: string;
    origin_text: string | null;
  };
};

/** An approval with no catalog change (the recalculated price equals the current one). */
export type NoChangeApproval = { proposalId: string };

/**
 * Applies approvals in ONE D1 batch with a fixed number of statements (decisions 032, 051):
 * 1. the audit entries, only for parts that still have `oldStamp`, are active, and whose
 *    proposal is still pending;
 * 2. the parts' prices and stamps, with the same guard;
 * 3. the proposals → approved, only where the part now has `newStamp` (so a row skipped by the
 *    guard stays pending), plus the no-change ones still pending.
 * Rows skipped by a guard are found by the caller reading the states back.
 */
export async function writeApprovals(
  binding: D1Database,
  changes: Approval[],
  noChange: NoChangeApproval[],
  decidedBy: string,
  decidedAt: string,
  more: {
    products?: ProductApproval[];
    brands?: NewBrandEntry[];
    deactivations?: DeactivationApproval[];
  } = {},
): Promise<void> {
  const d = db(binding);
  const json = JSON.stringify(changes);
  const v = (path: string) => sql`json_extract(j.value, ${path})`;
  const guard = sql`p.id = ${v('$.partId')} AND p.updated_at = ${v('$.oldStamp')} AND p.active = 1
    AND EXISTS (SELECT 1 FROM price_proposals pp WHERE pp.id = ${v('$.proposalId')} AND pp.state = 'pending')`;
  const pick = (path: string) =>
    sql`(SELECT ${v(path)} FROM json_each(${json}) j WHERE ${v('$.partId')} = ${parts.id})`;
  const statements = [];
  if (changes.length > 0) {
    statements.push(
      d.insert(audit_log).select(
        d
          .select({
            // NULL id: SQLite assigns the next autoincrement value.
            id: sql<number>`NULL`.as('id'),
            at: sql`${v('$.audit.at')}`.as('at'),
            admin_id: sql`${v('$.audit.admin_id')}`.as('admin_id'),
            admin_email: sql`${v('$.audit.admin_email')}`.as('admin_email'),
            kind: sql`'price'`.as('kind'),
            part_id: sql`p.id`.as('part_id'),
            part_name: sql`${v('$.audit.part_name')}`.as('part_name'),
            old_value: sql`${v('$.audit.old_value')}`.as('old_value'),
            new_value: sql`${v('$.audit.new_value')}`.as('new_value'),
            origin: sql`'proposal'`.as('origin'),
            proposal_id: sql`${v('$.proposalId')}`.as('proposal_id'),
            origin_text: sql`${v('$.audit.origin_text')}`.as('origin_text'),
          })
          .from(sql`json_each(${json}) j JOIN parts p ON ${guard}`),
      ),
      d
        .update(parts)
        .set({
          buy_cents: sql`${pick('$.buy')}`,
          margin_bp: sql`${pick('$.margin')}`,
          sell_cents: sql`${pick('$.sell')}`,
          updated_at: sql`${pick('$.newStamp')}`,
        })
        .where(
          sql`${parts.id} IN (SELECT p.id FROM json_each(${json}) j JOIN parts p ON ${guard})`,
        ),
      d
        .update(price_proposals)
        .set({ state: 'approved', decided_by: decidedBy, decided_at: decidedAt })
        .where(
          and(
            eq(price_proposals.state, 'pending'),
            sql`EXISTS (SELECT 1 FROM json_each(${json}) j JOIN parts p ON p.id = ${v('$.partId')}
              WHERE ${v('$.proposalId')} = ${price_proposals.id} AND p.updated_at = ${v('$.newStamp')})`,
          ),
        ),
    );
  }
  if (noChange.length > 0) {
    statements.push(
      d
        .update(price_proposals)
        .set({ state: 'approved', decided_by: decidedBy, decided_at: decidedAt })
        .where(
          and(
            eq(price_proposals.state, 'pending'),
            inJson(
              price_proposals.id,
              noChange.map((n) => n.proposalId),
            ),
          ),
        ),
    );
  }
  statements.push(
    ...productStatements(d, more.brands ?? [], more.products ?? [], decidedBy, decidedAt),
    ...deactivationStatements(d, more.deactivations ?? [], decidedBy, decidedAt),
  );
  if (statements.length === 0) return;
  await d.batch(statements as unknown as Parameters<typeof d.batch>[0]);
}

// ---- Spec 029: new products and deactivations (decisions 006, 019, 049, 054) ----

type AuditText = {
  at: string;
  admin_id: string;
  admin_email: string;
  part_name: string;
  old_value: string | null;
  new_value: string;
  origin_text: string | null;
};

/** A brand created when approving a new product (decision 049). */
export type NewBrandEntry = { id: string; name: string; nameKey: string; stamp: string };

/** A new product to create: name and buy price from the proposal, the rest decided by the admin. */
export type ProductApproval = {
  proposalId: string;
  partId: string;
  name: string;
  searchKey: string;
  brandId: string;
  buy: number;
  margin: number;
  sell: number;
  stamp: string;
  audit: AuditText;
};

export type DeactivationApproval = {
  proposalId: string;
  partId: string;
  stamp: string;
  audit: AuditText;
};

const auditColumns = (v: (path: string) => SQL, kind: string) => ({
  id: sql<number>`NULL`.as('id'),
  at: sql`${v('$.audit.at')}`.as('at'),
  admin_id: sql`${v('$.audit.admin_id')}`.as('admin_id'),
  admin_email: sql`${v('$.audit.admin_email')}`.as('admin_email'),
  kind: sql`${kind}`.as('kind'),
  part_id: sql`${v('$.partId')}`.as('part_id'),
  part_name: sql`${v('$.audit.part_name')}`.as('part_name'),
  old_value: sql`${v('$.audit.old_value')}`.as('old_value'),
  new_value: sql`${v('$.audit.new_value')}`.as('new_value'),
  origin: sql`'proposal'`.as('origin'),
  proposal_id: sql`${v('$.proposalId')}`.as('proposal_id'),
  origin_text: sql`${v('$.audit.origin_text')}`.as('origin_text'),
});

/**
 * New brands, parts, their `create` audit entries and the proposals → approved, each guarded by
 * the proposal still being pending (4 statements whatever the number of rows).
 */
function productStatements(
  d: ReturnType<typeof db>,
  newBrands: NewBrandEntry[],
  rows: ProductApproval[],
  decidedBy: string,
  decidedAt: string,
) {
  if (rows.length === 0) return [];
  const json = JSON.stringify(rows);
  const brandJson = JSON.stringify(newBrands);
  const v = (path: string) => sql`json_extract(j.value, ${path})`;
  const pending = sql`EXISTS (SELECT 1 FROM new_product_proposals np WHERE np.id = ${v('$.proposalId')} AND np.state = 'pending')`;
  const out = [];
  if (newBrands.length > 0) {
    out.push(
      d.insert(brands).select(
        d
          .select({
            id: sql`${v('$.id')}`.as('id'),
            name: sql`${v('$.name')}`.as('name'),
            name_key: sql`${v('$.nameKey')}`.as('name_key'),
            created_at: sql`${v('$.stamp')}`.as('created_at'),
            updated_at: sql`${v('$.stamp')}`.as('updated_at'),
          })
          .from(sql`json_each(${brandJson}) j`)
          .where(sql`NOT EXISTS (SELECT 1 FROM brands b WHERE b.name_key = ${v('$.nameKey')})`),
      ),
    );
  }
  out.push(
    d.insert(parts).select(
      d
        .select({
          id: sql`${v('$.partId')}`.as('id'),
          name: sql`${v('$.name')}`.as('name'),
          brand_id: sql`${v('$.brandId')}`.as('brand_id'),
          buy_cents: sql`${v('$.buy')}`.as('buy_cents'),
          margin_bp: sql`${v('$.margin')}`.as('margin_bp'),
          sell_cents: sql`${v('$.sell')}`.as('sell_cents'),
          active: sql`1`.as('active'),
          created_at: sql`${v('$.stamp')}`.as('created_at'),
          updated_at: sql`${v('$.stamp')}`.as('updated_at'),
          search_key: sql`${v('$.searchKey')}`.as('search_key'),
        })
        .from(sql`json_each(${json}) j`)
        .where(pending),
    ),
    d
      .insert(audit_log)
      .select(d.select(auditColumns(v, 'create')).from(sql`json_each(${json}) j`).where(pending)),
    d
      .update(new_product_proposals)
      .set({
        state: 'approved',
        decided_by: decidedBy,
        decided_at: decidedAt,
        created_part_id: sql`(SELECT ${v('$.partId')} FROM json_each(${json}) j WHERE ${v('$.proposalId')} = ${new_product_proposals.id})`,
      })
      .where(
        and(
          eq(new_product_proposals.state, 'pending'),
          inJson(
            new_product_proposals.id,
            rows.map((r) => r.proposalId),
          ),
        ),
      ),
  );
  return out;
}

/**
 * Deactivations (decision 054): only parts still active, only proposals still pending; the
 * proposal is approved where the part got the new stamp (3 statements).
 */
function deactivationStatements(
  d: ReturnType<typeof db>,
  rows: DeactivationApproval[],
  decidedBy: string,
  decidedAt: string,
) {
  if (rows.length === 0) return [];
  const json = JSON.stringify(rows);
  const v = (path: string) => sql`json_extract(j.value, ${path})`;
  const guard = sql`p.id = ${v('$.partId')} AND p.active = 1
    AND EXISTS (SELECT 1 FROM deactivation_proposals dp WHERE dp.id = ${v('$.proposalId')} AND dp.state = 'pending')`;
  return [
    d
      .insert(audit_log)
      .select(
        d
          .select(auditColumns(v, 'deactivate'))
          .from(sql`json_each(${json}) j JOIN parts p ON ${guard}`),
      ),
    d
      .update(parts)
      .set({
        active: false,
        updated_at: sql`(SELECT ${v('$.stamp')} FROM json_each(${json}) j WHERE ${v('$.partId')} = ${parts.id})`,
      })
      .where(sql`${parts.id} IN (SELECT p.id FROM json_each(${json}) j JOIN parts p ON ${guard})`),
    d
      .update(deactivation_proposals)
      .set({ state: 'approved', decided_by: decidedBy, decided_at: decidedAt })
      .where(
        and(
          eq(deactivation_proposals.state, 'pending'),
          sql`EXISTS (SELECT 1 FROM json_each(${json}) j JOIN parts p ON p.id = ${v('$.partId')}
            WHERE ${v('$.proposalId')} = ${deactivation_proposals.id} AND p.active = 0 AND p.updated_at = ${v('$.stamp')})`,
        ),
      ),
  ];
}

/** Pending → rejected for these new-product or deactivation proposals (spec 029). */
export async function writeOtherRejections(
  binding: D1Database,
  kind: 'new' | 'deactivation',
  ids: string[],
  decidedBy: string,
  decidedAt: string,
): Promise<void> {
  const table = kind === 'new' ? new_product_proposals : deactivation_proposals;
  await db(binding)
    .update(table)
    .set({ state: 'rejected', decided_by: decidedBy, decided_at: decidedAt })
    .where(and(eq(table.state, 'pending'), inJson(table.id, ids)));
}

/** States of new-product and deactivation proposals (read back after a write). */
export async function otherStates(binding: D1Database, ids: string[]) {
  const d = db(binding);
  const [a, b] = await Promise.all([
    d
      .select({ id: new_product_proposals.id, state: new_product_proposals.state })
      .from(new_product_proposals)
      .where(inJson(new_product_proposals.id, ids)),
    d
      .select({ id: deactivation_proposals.id, state: deactivation_proposals.state })
      .from(deactivation_proposals)
      .where(inJson(deactivation_proposals.id, ids)),
  ]);
  return [...a, ...b];
}

/** Pending → rejected for these proposals; others are untouched. */
export async function writeRejections(
  binding: D1Database,
  ids: string[],
  decidedBy: string,
  decidedAt: string,
): Promise<void> {
  await db(binding)
    .update(price_proposals)
    .set({ state: 'rejected', decided_by: decidedBy, decided_at: decidedAt })
    .where(and(eq(price_proposals.state, 'pending'), inJson(price_proposals.id, ids)));
}
