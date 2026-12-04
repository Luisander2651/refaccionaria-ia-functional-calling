import { expect, test } from 'bun:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

/**
 * CA-6 / CA-7 (spec 020; decision 024; S-06): how the code may talk to D1.
 * - Only src/worker/db/ (and the tools in scripts/) import drizzle-orm or call methods on the
 *   D1 binding. Services may pass `env.DB` along to db/ functions, nothing more.
 * - Nowhere: sql.raw(, sql.identifier(, or .prepare( with a template string.
 * - Row types in db/ come from the schema, not hand-written object types.
 * Test files and src/worker/testing/ (fixtures that seed the test D1) are exempt from the first rule.
 */
const root = resolve(import.meta.dirname, '..');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'node_modules' ? [] : files(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

const code = [
  ...files(resolve(root, 'src')),
  ...files(resolve(root, 'scripts')),
  ...files(resolve(root, 'shared')),
].map((path) => ({
  rel: relative(root, path).replaceAll('\\', '/'),
  text: readFileSync(path, 'utf8'),
}));
const isTest = (rel: string) => /\.test\.tsx?$/.test(rel) || rel.startsWith('src/worker/testing/');
const isDb = (rel: string) => rel.startsWith('src/worker/db/') || rel.startsWith('scripts/');

test('there is code to check', () => {
  expect(code.some((f) => f.rel === 'src/worker/db/schema.ts')).toBe(true);
});

test('only db/ and scripts/ import drizzle-orm or call methods on the D1 binding', () => {
  const offenders = code
    .filter((f) => !isDb(f.rel) && !isTest(f.rel))
    .filter(
      (f) =>
        /from ['"]drizzle-orm/.test(f.text) ||
        /\bDB\s*\.\s*(prepare|batch|exec|dump)\s*\(/.test(f.text) ||
        /\.prepare\s*\(/.test(f.text),
    )
    .map((f) => f.rel);
  expect(offenders).toEqual([]);
});

test('no sql.raw, sql.identifier or .prepare with a template string, anywhere', () => {
  const offenders = code
    .filter((f) => f.rel !== 'scripts/db-rules.test.ts')
    .filter(
      (f) =>
        /sql\s*\.\s*(raw|identifier)\s*\(/.test(f.text) ||
        /\.prepare\s*\(\s*`[^`]*\$\{/.test(f.text),
    )
    .map((f) => f.rel);
  expect(offenders).toEqual([]);
});

test('db/ has no prepare() left and no hand-written row object types', () => {
  const offenders = code
    .filter((f) => f.rel.startsWith('src/worker/db/'))
    .filter((f) => /\.prepare\s*\(/.test(f.text) || /type\s+\w+Row\s*=\s*\{/.test(f.text))
    .map((f) => f.rel);
  expect(offenders).toEqual([]);
});
