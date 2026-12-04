import { afterAll, beforeAll, expect, test } from 'bun:test';
import { getTableConfig, type SQLiteTable } from 'drizzle-orm/sqlite-core';
import { schema } from '../src/worker/db/schema';
import type { Env } from '../src/worker/env';
import { createLocalEnv } from '../src/worker/testing/localEnv';

/**
 * CA-3 (spec 020): the database that migrations/ builds is the one db/schema.ts describes:
 * same tables, columns (type, NOT NULL, PK), foreign keys and named indexes.
 */
let env: Env;
let dispose: () => Promise<void>;
beforeAll(async () => {
  ({ env, dispose } = await createLocalEnv());
});
afterAll(() => dispose());

async function rows<T>(sql: string): Promise<T[]> {
  return (await env.DB.prepare(sql).all<T>()).results;
}

const tables = Object.values(schema) as SQLiteTable[];

test('the tables are the same', async () => {
  const actual = (
    await rows<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name <> 'd1_migrations'",
    )
  )
    .map((r) => r.name)
    .sort();
  expect(actual).toEqual(tables.map((t) => getTableConfig(t).name).sort());
});

for (const table of tables) {
  const cfg = getTableConfig(table);

  test(`${cfg.name}: columns match (name, type, NOT NULL, primary key)`, async () => {
    const actual = (
      await rows<{ name: string; type: string; notnull: number; pk: number }>(
        `PRAGMA table_info(${cfg.name})`,
      )
    )
      .map((c) => ({
        name: c.name,
        type: c.type.toLowerCase(),
        notNull: c.notnull === 1 || c.pk === 1,
        primaryKey: c.pk === 1,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
    const expected = cfg.columns
      .map((c) => ({
        name: c.name,
        type: c.getSQLType().toLowerCase(),
        notNull: c.notNull || c.primary,
        primaryKey: c.primary,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
    expect(actual).toEqual(expected);
  });

  test(`${cfg.name}: foreign keys match`, async () => {
    const actual = (
      await rows<{ table: string; from: string; to: string }>(
        `PRAGMA foreign_key_list(${cfg.name})`,
      )
    ).map((f) => `${f.from}->${f.table}.${f.to}`);
    const expected = cfg.foreignKeys.map((fk) => {
      const r = fk.reference();
      return `${r.columns.map((c) => c.name).join(',')}->${getTableConfig(r.foreignTable).name}.${r.foreignColumns.map((c) => c.name).join(',')}`;
    });
    expect(actual.sort()).toEqual(expected.sort());
  });

  test(`${cfg.name}: named indexes match (columns and uniqueness)`, async () => {
    const list = await rows<{ name: string; unique: number; origin: string }>(
      `PRAGMA index_list(${cfg.name})`,
    );
    const actual: string[] = [];
    for (const idx of list.filter((i) => !i.name.startsWith('sqlite_autoindex'))) {
      const cols = (await rows<{ name: string }>(`PRAGMA index_info(${idx.name})`)).map(
        (c) => c.name,
      );
      actual.push(`${idx.name}(${cols.join(',')})${idx.unique ? ' unique' : ''}`);
    }
    const expected = [
      ...cfg.indexes.map(
        (i) =>
          `${i.config.name}(${i.config.columns.map((c) => (c as { name: string }).name).join(',')})${i.config.unique ? ' unique' : ''}`,
      ),
      // Column-level .unique() becomes a named unique index in drizzle-kit's SQL.
      ...cfg.columns
        .filter((c) => c.isUnique)
        .map((c) => `${c.uniqueName ?? `${cfg.name}_${c.name}_unique`}(${c.name}) unique`),
    ];
    expect(actual.sort()).toEqual(expected.sort());
    // No inline UNIQUE constraint (origin 'u'): its unnamed autoindex would not match drizzle-kit.
    expect(list.filter((i) => i.origin === 'u').map((i) => i.name)).toEqual([]);
  });
}
