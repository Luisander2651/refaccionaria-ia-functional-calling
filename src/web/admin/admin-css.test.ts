import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// Spec 021 (decision 025): layout rules by width. Layout itself is checked by hand
// (DevTools at 390 px and 1440 px); these tests pin the rules that produce it.

const css = readFileSync(join(import.meta.dir, 'admin.css'), 'utf8');
// Every stylesheet of the panel: the shared one and each screen's own.
const allCss = readdirSync(import.meta.dir)
  .filter((f) => f.endsWith('.css'))
  .map((f) => readFileSync(join(import.meta.dir, f), 'utf8'))
  .join(' ');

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

  test('spec 022 CA-3/CA-4: side bar from 1024 px; tab bar and "Más" only below it', () => {
    expect(css).toMatch(/\.admin-side\s*\{\s*display:\s*none;/);
    const wide = mediaBlock('min-width: 1024px');
    expect(wide).toMatch(/\.admin-shell\s*\{[^}]*grid-template-columns:\s*var\(--side-width\)/);
    expect(wide).toMatch(/\.admin-side\s*\{[^}]*display:\s*flex;/);
    expect(wide).toMatch(
      /\.admin-tabbar,\s*\.admin-more,\s*\.admin-top-logout,\s*\.only-m\s*\{\s*display:\s*none;/,
    );
  });

  test('fix 004: on desktop the top bar is sticky and the side bar sits right below it, filling the screen', () => {
    const wide = mediaBlock('min-width: 1024px');
    expect(wide).toMatch(/\.admin-top\s*\{[^}]*position:\s*sticky;[^}]*top:\s*0;/);
    // Phones: the top bar scrolls away (outside the desktop rule it is not sticky).
    const outside = css.replace(wide, '');
    expect(outside).not.toMatch(/\.admin-top\s*\{[^}]*position:\s*sticky/);
    expect(wide).toMatch(/\.admin-side\s*\{[^}]*top:\s*59px;[^}]*height:\s*calc\(100vh - 59px\);/);
  });

  test('spec 022 CA-1: no loose colors, fonts or radii — only the design system variables', () => {
    expect(allCss).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(allCss).not.toMatch(/font-family:\s*(?!\s|var\()/);
    expect(allCss).not.toMatch(/border-radius:\s*\d/);
  });

  test('spec 022 CA-5: controls 44 px or more; fields and buttons use the 48 px control height', () => {
    expect(css).toMatch(/\.btn\s*\{[^}]*min-height:\s*var\(--control-height\)/);
    expect(css).toMatch(
      /\.panel-field input,\s*\.panel-field select,\s*\.panel-input\s*\{[^}]*height:\s*var\(--control-height\)/,
    );
    expect(css).toMatch(/\.icon-btn\s*\{[^}]*width:\s*44px;[^}]*height:\s*44px;/);
    expect(css).toMatch(/\.admin-tab\s*\{[^}]*min-height:\s*60px;/);
  });

  test('CA-5: focus outline on links and buttons of the panel', () => {
    expect(css).toContain('.admin-page a:focus-visible');
    expect(css).toContain('.admin-page button:focus-visible');
  });
});
