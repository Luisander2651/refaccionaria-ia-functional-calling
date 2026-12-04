import { sql } from 'drizzle-orm';
import { db } from './client';

/** Data access for the health check: a constant query with no input (A-1, S-06). */
export async function pingDatabase(binding: D1Database): Promise<boolean> {
  const row = await db(binding).get<{ ok: number }>(sql`SELECT 1 AS ok`);
  return row?.ok === 1;
}
