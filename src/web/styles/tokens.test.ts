import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');

// Design system v1 · Rotulado, §12 (spec 022 CA-1).
const colors: Record<string, string> = {
  '--color-text': '#161412',
  '--color-ink-raised': '#2B2824',
  '--color-text-secondary': '#57524A',
  '--color-text-muted': '#7F786C',
  '--color-on-dark-muted': '#D8D4CA',
  '--color-bg': '#ECEAE4',
  '--color-surface-muted': '#F5F4F0',
  '--color-surface': '#FFFFFF',
  '--color-border': '#D6D2C8',
  '--color-brand-yellow': '#F5CF0A',
  '--color-brand-red': '#B3141E',
  '--color-brand-red-soft': '#FBE7E8',
  '--color-success': '#2E7D32',
  '--color-success-soft': '#E3F1E4',
  '--color-success-text': '#1F5E23',
  '--color-warning-text': '#7A4E00',
  '--color-warning-soft': '#FCEFC7',
  '--color-link': '#1F5FAD',
  '--color-link-hover': '#174A87',
  '--color-link-soft': '#E4ECF7',
};

describe('design tokens (spec 022 CA-1)', () => {
  for (const [name, hex] of Object.entries(colors)) {
    test(`defines ${name} as ${hex}`, () => {
      const match = css.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`));
      expect(match?.[1]?.toUpperCase()).toBe(hex);
    });
  }

  test('defines both font variables', () => {
    expect(css).toMatch(/--font-title:\s*"Barlow Condensed"/);
    expect(css).toMatch(/--font-text:\s*Barlow,/);
  });

  test('body and headings use the tokens', () => {
    expect(css).toMatch(/body\s*{[^}]*background:\s*var\(--color-bg\)/);
    expect(css).toMatch(/body\s*{[^}]*color:\s*var\(--color-text\)/);
    expect(css).toMatch(/body\s*{[^}]*font-family:\s*var\(--font-text\)/);
    expect(css).toMatch(/h1,\s*h2,\s*h3\s*{[^}]*font-family:\s*var\(--font-title\)/);
  });

  test('links use the link colors', () => {
    expect(css).toMatch(/a\s*{[^}]*var\(--color-link\)/);
    expect(css).toMatch(/a:hover\s*{[^}]*var\(--color-link-hover\)/);
  });

  test('no color outside the system palette', () => {
    const allowed = new Set(Object.values(colors).map((c) => c.toLowerCase()));
    for (const m of css.matchAll(/#[0-9a-fA-F]{6}\b/g))
      expect(allowed.has(m[0].toLowerCase())).toBe(true);
  });

  test('focus outline is 3px #1F5FAD', () => {
    expect(css).toMatch(/--focus-outline:\s*3px solid #1f5fad/i);
    expect(css).toMatch(/:focus-visible\s*{[^}]*outline:\s*var\(--focus-outline\)/);
  });
});

describe('self-hosted fonts (decision 015)', () => {
  const main = readFileSync(new URL('../main.tsx', import.meta.url), 'utf8');
  const imports = [...main.matchAll(/import ["'](@fontsource\/[^"']+\.css)["']/g)].map(
    (m) => m[1] as string,
  );

  test('spec 022 CA-2: main.tsx imports Barlow 400–700 and Barlow Condensed 600–800 only', () => {
    expect(imports).toEqual([
      '@fontsource/barlow/400.css',
      '@fontsource/barlow/500.css',
      '@fontsource/barlow/600.css',
      '@fontsource/barlow/700.css',
      '@fontsource/barlow-condensed/600.css',
      '@fontsource/barlow-condensed/700.css',
      '@fontsource/barlow-condensed/800.css',
    ]);
  });

  for (const spec of imports) {
    test(`${spec} only references relative font URLs`, () => {
      const file = readFileSync(new URL(`../../../node_modules/${spec}`, import.meta.url), 'utf8');
      const urls = [...file.matchAll(/url\(([^)]+)\)/g)].map((m) =>
        (m[1] as string).replace(/["']/g, ''),
      );
      expect(urls.length).toBeGreaterThan(0);
      for (const u of urls) {
        expect(u).not.toMatch(/^(https?:)?\/\//);
        expect(u.startsWith('./') || u.startsWith('../')).toBe(true);
      }
    });
  }
});
