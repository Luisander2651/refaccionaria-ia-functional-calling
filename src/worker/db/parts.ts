/**
 * Data access for parts (spec 008; decisions 019, 031 and 032), through Drizzle (decision 024).
 * There is no delete: parts are never deleted (decision 019).
 */
import { and, asc, count, desc, eq, type SQL, sql } from 'drizzle-orm';
import { searchKey } from '../../../shared/catalog';
import { containsPattern } from './audit';
import { type Db, db } from './client';
import { brands, parts } from './schema';

const columns = {
  id: parts.id,
  name: parts.name,
  brand_id: parts.brand_id,
  brand_name: brands.name,
  buy_cents: parts.buy_cents,
  margin_bp: parts.margin_bp,
  sell_cents: parts.sell_cents,
  active: parts.active,
  updated_at: parts.updated_at,
};

/** A part with its brand name, as the panel reads it (inferred from the query). */
export type PartRow = NonNullable<Awaited<ReturnType<typeof findPartRow>>>;

export type PartFilter = {
  q?: string;
  brandId?: string;
  status: 'active' | 'inactive' | 'all';
  sort: 'recent' | 'name';
};

function where(f: PartFilter): SQL | undefined {
  return and(
    f.status === 'active' ? eq(parts.active, true) : undefined,
    f.status === 'inactive' ? eq(parts.active, false) : undefined,
    f.brandId ? eq(parts.brand_id, f.brandId) : undefined,
    f.q ? sql`lower(${parts.name}) LIKE ${containsPattern(f.q)} ESCAPE '\\'` : undefined,
  );
}

export async function listPartRows(
  binding: D1Database,
  f: PartFilter,
  limit: number,
  offset: number,
) {
  const order =
    f.sort === 'name'
      ? [asc(sql`lower(${parts.name})`), asc(parts.id)]
      : [desc(parts.updated_at), asc(parts.id)];
  return db(binding)
    .select(columns)
    .from(parts)
    .innerJoin(brands, eq(brands.id, parts.brand_id))
    .where(where(f))
    .orderBy(...order)
    .limit(limit)
    .offset(offset);
}

export async function countPartRows(binding: D1Database, f: PartFilter): Promise<number> {
  const row = await db(binding).select({ n: count() }).from(parts).where(where(f)).get();
  return row?.n ?? 0;
}

/**
 * Every part, active or not, with its brand and search key: the MCP search reads them all
 * (spec 018, ≤ 1,000 rows).
 */
export async function allPartRows(
  binding: D1Database,
): Promise<(PartRow & { search_key: string })[]> {
  return db(binding)
    .select({ ...columns, search_key: parts.search_key })
    .from(parts)
    .innerJoin(brands, eq(brands.id, parts.brand_id))
    .orderBy(asc(parts.id));
}

export async function findPartRow(binding: D1Database, id: string) {
  return (
    (await db(binding)
      .select(columns)
      .from(parts)
      .innerJoin(brands, eq(brands.id, parts.brand_id))
      .where(eq(parts.id, id))
      .get()) ?? null
  );
}

export function insertPartStatement(
  d: Db,
  row: {
    id: string;
    name: string;
    brandId: string;
    buyCents: number;
    marginBp: number;
    sellCents: number;
    now: string;
  },
) {
  return d.insert(parts).values({
    id: row.id,
    name: row.name,
    brand_id: row.brandId,
    buy_cents: row.buyCents,
    margin_bp: row.marginBp,
    sell_cents: row.sellCents,
    search_key: searchKey(row.name),
    active: true,
    created_at: row.now,
    updated_at: row.now,
  });
}

/**
 * The update of a part, only if it still has the stamp the admin saw (decision 032). Not
 * executed: it goes in the caller's batch, after the guarded audit inserts.
 */
export function updatePartStatement(
  d: Db,
  id: string,
  expectedUpdatedAt: string,
  set: Partial<{
    name: string;
    brand_id: string;
    buy_cents: number;
    margin_bp: number;
    sell_cents: number;
    active: boolean;
  }> & { updated_at: string },
) {
  return (
    d
      .update(parts)
      // The search key always follows the name (spec 009, R-6).
      .set(set.name === undefined ? set : { ...set, search_key: searchKey(set.name) })
      .where(and(eq(parts.id, id), eq(parts.updated_at, expectedUpdatedAt)))
  );
}
