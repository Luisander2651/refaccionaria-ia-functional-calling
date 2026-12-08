import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Spec 021 (decision 025): layout rules by width. Layout itself is checked by hand
// (DevTools at 390 px and 1440 px); these tests pin the rules that produce it.

const css = readFileSync(join(import.meta.dir, 'admin.css'), 'utf8');

function mediaBlock(query: string): string {
  const start = css.indexOf(`@media (${query})`);
  expect(start).toBeGreaterThanOrEqual(0);
  // Blocks here hold only simple rules: the block ends at the first "}\n}".
  const end = css.indexOf('}\n}', start);
  expect(end).toBeGreaterThan(start);
  return css.slice(start, end + 3);
}

describe('admin.css', () => {
  test('CA-1: below 900 px the login seal is hidden', () => {
    const narrow = mediaBlock('max-width: 899px');
    expect(narrow).toMatch(/\.auth-seal-wrap\s*\{\s*display:\s*none;/);
  });

  test('CA-1: from 900 px the seal and the card never wrap (no seal above the form)', () => {
    const wide = mediaBlock('min-width: 900px');
    expect(wide).toMatch(/\.auth-main\s*\{\s*flex-wrap:\s*nowrap;/);
  });

  test('CA-1: the seal is not hidden outside that rule', () => {
    const outside = css.replace(mediaBlock('max-width: 899px'), '');
    expect(outside).not.toMatch(/\.auth-seal-wrap\s*\{[^}]*display:\s*none/);
  });

  test('CA-5: the navigation is stacked by default and a left column from 900 px', () => {
    expect(css).toMatch(/\.admin-layout\s*\{[^}]*flex-direction:\s*column;/);
    const wide = mediaBlock('min-width: 900px');
    expect(wide).toMatch(/\.admin-layout\s*\{[^}]*flex-direction:\s*row;/);
    expect(wide).toMatch(/\.admin-nav\s*\{[^}]*flex:\s*0 0 240px;/);
  });

  test('CA-5: focus outline on links and buttons of the panel', () => {
    expect(css).toContain('.admin-page a:focus-visible');
    expect(css).toContain('.admin-page button:focus-visible');
  });
});
