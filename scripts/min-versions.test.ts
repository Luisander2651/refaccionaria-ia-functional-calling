import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Minimum versions from the security advisories listed in S-14 (docs/seguridad.md).
 * vite: S-14 asks for "its latest patched release"; 8.4.1 was the latest on 2026-12-02.
 * Update together with S-14 on every `/odd:seguridad actualizar`.
 */
const minimums: Record<string, string> = {
  hono: '4.13.16',
  zod: '4.6.6',
  wrangler: '4.59.1',
  vite: '8.4.1',
  // GHSA-gpj5-g38j-94v9: SQL injection through badly escaped identifiers (spec 020).
  'drizzle-orm': '0.45.2',
};

const root = resolve(import.meta.dirname, '..');

function installed(name: string): string {
  const pkg = JSON.parse(readFileSync(resolve(root, 'node_modules', name, 'package.json'), 'utf8'));
  return pkg.version;
}

function atLeast(version: string, minimum: string): boolean {
  const a = (version.split('-')[0] ?? '').split('.').map(Number);
  const b = minimum.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return true;
}

test('atLeast compares semver numerically', () => {
  expect(atLeast('4.13.16', '4.13.16')).toBe(true);
  expect(atLeast('4.13.9', '4.13.16')).toBe(false);
  expect(atLeast('5.0.0', '4.99.99')).toBe(true);
});

for (const [name, minimum] of Object.entries(minimums)) {
  test(`CA-11: ${name} is at least ${minimum} (S-14)`, () => {
    const version = installed(name);
    expect({ name, version, ok: atLeast(version, minimum) }).toEqual({ name, version, ok: true });
  });
}
