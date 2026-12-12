import { expect, test } from 'bun:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

const root = resolve(import.meta.dirname, '../..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

const rel = (path: string) => relative(root, path).split(sep).join('/');

test('CA-8 / A-1: routes never touch D1 directly', () => {
  for (const file of sourceFiles(resolve(root, 'src/worker/routes'))) {
    const code = readFileSync(file, 'utf8');
    expect({ file: rel(file), usesDb: /env\.DB|\.prepare\(/.test(code) }).toEqual({
      file: rel(file),
      usesDb: false,
    });
  }
});

test('CA-8 / A-1: only src/worker/db runs SQL', () => {
  const offenders = sourceFiles(resolve(root, 'src'))
    .filter(
      (f) => !rel(f).startsWith('src/worker/db/') && !rel(f).startsWith('src/worker/testing/'),
    )
    .filter((f) => /\.prepare\(|\.exec\(/.test(readFileSync(f, 'utf8')))
    .map(rel);
  expect(offenders).toEqual([]);
});

test('CA-9 / A-6: zod schemas are declared only in shared/', () => {
  const offenders = sourceFiles(resolve(root, 'src'))
    .filter((f) => /from 'zod'|from "zod"/.test(readFileSync(f, 'utf8')))
    .map(rel);
  expect(offenders).toEqual([]);
});

test('CA-9 / A-6: HealthResponse is imported from shared/ by both the Worker and the web app', () => {
  const importers = sourceFiles(resolve(root, 'src'))
    .filter((f) =>
      /import (type )?\{[^}]*HealthResponse[^}]*\} from '[./]*shared\/health'/.test(
        readFileSync(f, 'utf8'),
      ),
    )
    .map(rel);
  expect(importers.some((f) => f.startsWith('src/worker/'))).toBe(true);
  expect(importers.some((f) => f.startsWith('src/web/'))).toBe(true);
});

test('spec 004 CA-3: no source file updates or deletes audit_log', () => {
  const offenders = sourceFiles(resolve(root, 'src'))
    .filter((f) => {
      const code = readFileSync(f, 'utf8');
      return (
        /\b(update|delete)\(\s*audit_log\b/.test(code) ||
        /\b(UPDATE\s+audit_log|DELETE\s+FROM\s+audit_log)\b/i.test(code)
      );
    })
    .map(rel);
  expect(offenders).toEqual([]);
});

// Spec 017 CA-8 / A-3 (S-07): MCP code only reads or proposes; it never reaches data access or a
// service that writes the catalog (parts, brands, prices, active flag) or the audit log.
test('spec 017 CA-8 / A-3: nothing under src/worker/mcp imports db/ or a catalog-writing service', () => {
  const forbidden = /from '[./]*(?:db\/|services\/(?:parts|brands|audit|approval)(?:'|\.))/;
  const offenders = sourceFiles(resolve(root, 'src/worker/mcp'))
    .filter((f) => forbidden.test(readFileSync(f, 'utf8')))
    .map(rel);
  expect(offenders).toEqual([]);
});

test('spec 017 CA-8: the static check catches the imports it forbids', () => {
  const forbidden = /from '[./]*(?:db\/|services\/(?:parts|brands|audit|approval)(?:'|\.))/;
  for (const line of [
    "import { db } from '../db/client';",
    "import { updatePart } from '../services/parts';",
    "import { createBrand } from '../services/brands';",
    "import { auditStatement } from '../services/audit';",
  ]) {
    expect(forbidden.test(line)).toBe(true);
  }
  expect(forbidden.test("import { mcpConnectionValid } from '../services/auth';")).toBe(false);
});

// Spec 019 CA-10 / A-3 (S-07): the services the MCP tools call, and the proposals data access,
// never write the catalog or the audit log.
test('spec 019 CA-10 / A-3: MCP services and proposals data access never write parts, brands or audit_log', () => {
  const services = ['src/worker/services/partLookup.ts', 'src/worker/services/proposals.ts'];
  for (const f of services) {
    const code = readFileSync(resolve(root, f), 'utf8');
    expect(code).not.toMatch(/from '\.\/(?:parts|brands|audit)'/);
    expect(code).not.toMatch(/from '\.\.\/db\/audit'/);
    expect(code).not.toMatch(/insertPartStatement|updatePartStatement/);
    // Spec 014: nor the approval service or its data access.
    expect(code).not.toMatch(/from '\.\/approval'|from '\.\.\/db\/approvals'/);
  }
  const data = readFileSync(resolve(root, 'src/worker/db/proposals.ts'), 'utf8');
  expect(data).not.toMatch(/\b(?:insert|update|delete)\(\s*(?:parts|brands|audit_log)\b/);
  expect(data).not.toMatch(
    /\b(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+(?:parts|brands|audit_log)\b/i,
  );
});
