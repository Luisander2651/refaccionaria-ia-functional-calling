import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { AdminShell, initialOf } from './AdminHome';

// Spec 022 (design system v1 §7.9; decisions 034, 036): black top bar; side bar with the session
// on top from 1024 px; below, a bottom tab bar whose "Más" holds the session.

function part(html: string, open: string, close: string): string {
  const start = html.indexOf(open);
  const end = html.indexOf(close, start);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return html.slice(start, end + close.length);
}

describe('AdminShell', () => {
  const html = renderToStaticMarkup(<AdminShell email="admin@example.com" current="marcas" />);

  test('CA-3: top bar with the logo and "Gutiérrez"; its only control is the phone logout icon', () => {
    const header = part(html, '<header', '</header>');
    expect(header).toContain('class="panel-logo"');
    expect(header).toContain('Gutiérrez');
    expect(header).toContain('Panel');
    expect(header).not.toContain('admin@example.com');
    expect(header.match(/<button/g)).toHaveLength(1);
    expect(header).toContain('aria-label="Cerrar sesión"');
    expect(header).toContain('admin-top-logout');
  });

  test('CA-3: side bar — avatar and email first, sections, public link, "Cerrar sesión" last', () => {
    const side = part(html, '<nav aria-label="Panel"', '</nav>');
    const order = [
      'class="admin-avatar">A<',
      'admin@example.com',
      'href="/admin/refacciones"',
      'href="/admin/marcas"',
      'href="/admin/bitacora"',
      'Ver catálogo público',
      'Cerrar sesión',
    ].map((t) => side.indexOf(t));
    for (const i of order) expect(i).toBeGreaterThan(-1);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html.indexOf('<nav aria-label="Panel"')).toBeLessThan(html.indexOf('<main'));
  });

  test('CA-3/CA-4: only the current section has aria-current, in the side bar and the tab bar', () => {
    expect(html.match(/aria-current="page"/g)).toHaveLength(2);
    expect(part(html, '<a href="/admin/marcas"', '</a>')).toContain('aria-current="page"');
    const tabs = part(html, '<nav aria-label="Secciones"', '</nav>');
    expect(part(tabs, '<a href="/admin/marcas"', '</a>')).toContain('aria-current="page"');
    expect(part(tabs, '<a href="/admin/bitacora"', '</a>')).not.toContain('aria-current');
  });

  test('CA-4: tab bar with Refacciones, Marcas, Bitácora and a closed "Más"', () => {
    const tabs = part(html, '<nav aria-label="Secciones"', '</nav>');
    for (const t of ['Refacciones', 'Marcas', 'Bitácora', 'Más']) expect(tabs).toContain(t);
    expect(tabs).toContain('aria-expanded="false"');
    expect(tabs).toContain('aria-controls="admin-more"');
    expect(html).not.toContain('id="admin-more"');
  });

  test('CA-4: "Más" open shows the email, the public link and "Cerrar sesión"', () => {
    const out = renderToStaticMarkup(<AdminShell email="admin@example.com" initialMoreOpen />);
    const more = part(out, '<div id="admin-more"', '</div>');
    expect(more).toContain('admin@example.com');
    expect(more).toContain('href="/"');
    expect(more).toContain('Cerrar sesión');
    expect(out).toContain('aria-expanded="true"');
  });

  test('children replace the home text; no inline styles; the email is text', () => {
    const out = renderToStaticMarkup(
      <AdminShell email="<b>x</b>@x.com">
        <h1>Otra</h1>
      </AdminShell>,
    );
    expect(part(out, '<main', '</main>')).toContain('<h1>Otra</h1>');
    expect(out).not.toContain('Las secciones del panel');
    expect(out).toContain('&lt;b&gt;x&lt;/b&gt;@x.com');
    expect(out).not.toContain(' style=');
  });

  test('the avatar letter comes from the email', () => {
    expect(initialOf('mario@x.com')).toBe('M');
    expect(initialOf('  z@x')).toBe('Z');
    expect(initialOf('')).toBe('?');
  });
});

// Spec 026 CA-3 (decision 046): the logo opens Refacciones; the old placeholder is gone.
test('CA-3 (spec 026): the logo links to Refacciones and the placeholder exists nowhere', async () => {
  const html = renderToStaticMarkup(<AdminShell email="admin@example.com" />);
  expect(html).toContain('href="/admin/refacciones" class="admin-brand"');
  expect(html).not.toContain('Panel de administración');
  const glob = new Bun.Glob('**/*.tsx');
  const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
  for await (const file of glob.scan(root)) {
    if (file.endsWith('.test.tsx')) continue;
    const text = await Bun.file(`${root}/${file}`).text();
    expect({ file, has: text.includes('siguientes versiones') }).toEqual({ file, has: false });
  }
});
