import { expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

// Vite's root is src/web, so src/web/public is its static folder: anything there is copied to
// dist as-is and served (spec 009 found screen sources and tests there). Screens go elsewhere.
test('src/web/public does not exist', () => {
  expect(existsSync(resolve(import.meta.dirname, 'public'))).toBe(false);
});
