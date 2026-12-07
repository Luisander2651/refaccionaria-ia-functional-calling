import { type DrizzleD1Database, drizzle } from 'drizzle-orm/d1';
import { schema } from './schema';

/** Drizzle over the D1 binding (decision 024). Cheap to create; one per call is fine. */
export type Db = DrizzleD1Database<typeof schema>;

export function db(binding: D1Database): Db {
  return drizzle(binding, { schema });
}
