import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');

const colors: Record<string, string> = {
  '--color-bg': '#FFFAEB',
  '--color-text': '#1B1B1B',
  '--color-text-secondary': '#5C5346',
  '--color-text-muted': '#8A7F6A',
  '--color-border': '#EADFC0',
  '--color-surface': '#FFFFFF',
  '--color-brand-yellow': '#F6D10F',
  '--color-brand-yellow-soft': '#FFF4BF',
  '--color-brand-red': '#C8102E',
  '--color-brand-red-soft': '#FDE8EB',
  '--color-success': '#2E7D32',
  '--color-success-soft': '#E7F3E7',
  '--color-warning': '#D99A2B',
  '--color-warning-text': '#7A4E00',
  '--color-warning-soft': '#FCEFD2',
  '--color-link': '#1F5FAD',
  '--color-link-hover': '#16467F',
  '--color-link-soft': '#E6EEF9',
};

describe('design tokens (CA-12)', () => {
  for (const [name, hex] of Object.entries(colors)) {
    test(`defines ${name} as ${hex}`, () => {
      const match = css.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`));
      expect(match?.[1]?.toUpperCase()).toBe(hex);
    });
  }

  test('defines both font variables', () => {
    expect(css).toMatch(/--font-title:\s*"Baloo 2"/);
    expect(css).toMatch(/--font-text:\s*"Nunito Sans"/);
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

  test('focus outline is 3px #1B1B1B', () => {
    expect(css).toMatch(/--focus-outline:\s*3px solid #1b1b1b/i);
    expect(css).toMatch(/:focus-visible\s*{[^}]*outline:\s*var\(--focus-outline\)/);
  });
});

describe('self-hosted fonts (decision 015)', () => {
  const main = readFileSync(new URL('../main.tsx', import.meta.url), 'utf8');
  const imports = [...main.matchAll(/import ["'](@fontsource\/[^"']+\.css)["']/g)].map(
    (m) => m[1] as string,
  );

  test('main.tsx imports all expected weights', () => {
    expect(imports.length).toBe(7);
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
