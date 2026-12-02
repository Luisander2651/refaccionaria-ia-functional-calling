import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build } from 'vite';
import { headersFile } from '../shared/securityHeaders';

const root = resolve(import.meta.dirname, '..');
const fakeKey = 'sk-ant-fake-key-for-bundle-check-0000';
let outDir: string;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

beforeAll(async () => {
  outDir = mkdtempSync(join(tmpdir(), 'refacciones-build-'));
  // The key is present in the build environment, as it would be with a filled .dev.vars.
  process.env.ANTHROPIC_API_KEY = fakeKey;
  await build({
    configFile: resolve(root, 'vite.config.ts'),
    logLevel: 'silent',
    build: { outDir, emptyOutDir: true },
  });
  delete process.env.ANTHROPIC_API_KEY;
}, 120_000);

afterAll(() => {
  rmSync(outDir, { recursive: true, force: true });
});

test('CA-10: the built frontend contains neither the API key value nor its name', () => {
  for (const file of files(outDir)) {
    const text = readFileSync(file, 'latin1');
    expect({ file, key: text.includes(fakeKey), name: text.includes('ANTHROPIC_API_KEY') }).toEqual(
      { file, key: false, name: false },
    );
  }
});

test('CA-6: the build writes _headers from the shared constant', () => {
  expect(readFileSync(join(outDir, '_headers'), 'utf8')).toBe(headersFile());
});

test('CA-7 / CA-12: the built page has no inline styles or scripts and no third-party URLs', () => {
  const html = readFileSync(join(outDir, 'index.html'), 'utf8');
  expect(html).not.toMatch(/<style|style=|<script(?![^>]*\bsrc=)/);
  for (const file of files(outDir).filter((f) => /\.(html|css|js)$/.test(f))) {
    const text = readFileSync(file, 'utf8');
    expect({ file, google: /fonts\.(googleapis|gstatic)\.com/.test(text) }).toEqual({
      file,
      google: false,
    });
  }
  expect(files(outDir).some((f) => f.endsWith('.woff2'))).toBe(true);
});

test('CA-10: .gitignore keeps local secrets and state out of the repo', () => {
  const lines = readFileSync(resolve(root, '.gitignore'), 'utf8').split(/\r?\n/);
  for (const entry of ['.dev.vars', '.wrangler/', '.claude/settings.local.json']) {
    expect(lines).toContain(entry);
  }
  const example = readFileSync(resolve(root, '.dev.vars.example'), 'utf8');
  expect(example).toMatch(/^ANTHROPIC_API_KEY=$/m);
});
