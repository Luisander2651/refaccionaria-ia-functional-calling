import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// wrangler.jsonc allows comments; Bun's JSONC-aware import isn't available for .jsonc text,
// so strip line comments (none of the values contain "//" except the $schema path, which has none).
const raw = readFileSync(resolve(import.meta.dirname, '..', 'wrangler.jsonc'), 'utf8');
const config = JSON.parse(raw.replace(/^\s*\/\/.*$/gm, '')) as {
  d1_databases: { binding: string; database_name: string; database_id: string; remote?: boolean }[];
  ratelimits: { name: string; namespace_id: string; simple: { limit: number; period: number } }[];
};

test('spec 016: one D1 binding, DB, pointing to the production database by id', () => {
  expect(config.d1_databases.map((d) => d.binding)).toEqual(['DB']);
  expect(config.d1_databases[0]?.database_name).toBe('refacciones');
  expect(config.d1_databases[0]?.database_id).toMatch(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
  );
  expect(config.d1_databases[0]?.database_id).not.toBe('00000000-0000-0000-0000-000000000000');
});

test('spec 016: no binding sends local dev or tests to the remote database', () => {
  expect(raw).not.toMatch(/"remote"\s*:\s*true/);
});

test('spec 003 CA-6 / spec 023 CA-5: rate limit bindings for login (10/60 s), the API (120/60 s) the catalog (30/60 s) and /mcp (spec 017, 60/60 s), distinct namespaces', () => {
  const byName = Object.fromEntries(config.ratelimits.map((r) => [r.name, r]));
  expect(Object.keys(byName).sort()).toEqual([
    'RATE_LIMIT_API',
    'RATE_LIMIT_CATALOG',
    'RATE_LIMIT_LOGIN',
    'RATE_LIMIT_MCP',
  ]);
  expect(byName.RATE_LIMIT_LOGIN?.simple).toEqual({ limit: 10, period: 60 });
  expect(byName.RATE_LIMIT_API?.simple).toEqual({ limit: 120, period: 60 });
  expect(byName.RATE_LIMIT_CATALOG?.simple).toEqual({ limit: 30, period: 60 });
  expect(byName.RATE_LIMIT_MCP?.simple).toEqual({ limit: 60, period: 60 });
  const ids = config.ratelimits.map((r) => r.namespace_id);
  expect(new Set(ids).size).toBe(ids.length);
  for (const id of ids) expect(id).toMatch(/^[1-9][0-9]*$/);
});
