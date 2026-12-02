/** Data access for the health check: one prepared statement with no input (A-1, S-06). */
export async function pingDatabase(db: D1Database): Promise<boolean> {
  const row = await db.prepare('SELECT 1 AS ok').first<{ ok: number }>();
  return row?.ok === 1;
}
