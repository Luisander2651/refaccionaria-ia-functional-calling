import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// wrangler.jsonc allows comments; Bun's JSONC-aware import isn't available for .jsonc text,
// so strip line comments (none of the values contain "//" except the $schema path, which has none).
const raw = readFileSync(resolve(import.meta.dirname, '..', 'wrangler.jsonc'), 'utf8');
const config = JSON.parse(raw.replace(/^\s*\/\/.*$/gm, '')) as {
  d1_databases: { binding: string; database_name: string; database_id: string; remote?: boolean }[];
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
