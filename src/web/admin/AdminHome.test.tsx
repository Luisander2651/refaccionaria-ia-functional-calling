import { describe, expect, mock, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { AdminShell } from './AdminHome';

// Spec 021 (decision 025): the top bar has the store name only; the email and
// "Cerrar sesión" live at the end of the side navigation.

function part(html: string, open: string, close: string): string {
  const start = html.indexOf(open);
  const end = html.indexOf(close, start);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return html.slice(start, end + close.length);
}

describe('AdminShell', () => {
  const html = renderToStaticMarkup(<AdminShell email="admin@example.com" />);

  test('CA-2: the top bar has the store name and no session controls', () => {
    const header = part(html, '<header', '</header>');
    // Decision 033: the design's logo with the login's brand tag.
    expect(header).toContain('Refaccionaria Gutiérrez');
    expect(header).toContain('Panel de administración');
    expect(header).toContain('class="panel-logo"');
    expect(header).not.toContain('admin@example.com');
    expect(header).not.toContain('Cerrar sesión');
    expect(header).not.toContain('<button');
  });

  test('CA-3: side navigation with the public catalog link, then the session block', () => {
    const nav = part(html, '<nav', '</nav>');
    expect(nav).toContain('aria-label="Panel"');
    expect(nav).toContain('href="/"');
    const marcas = nav.indexOf('href="/admin/marcas"');
    expect(marcas).toBeGreaterThan(-1);
    // Spec 008: Refacciones is the first link, then Marcas.
    const refacciones = nav.indexOf('href="/admin/refacciones"');
    expect(refacciones).toBeGreaterThan(-1);
    expect(refacciones).toBeLessThan(marcas);
    // Spec 007: Marcas comes before Bitácora.
    expect(marcas).toBeLessThan(nav.indexOf('href="/admin/bitacora"'));
    const bitacora = nav.indexOf('href="/admin/bitacora"');
    const link = nav.indexOf('Ver catálogo público');
    const email = nav.indexOf('admin@example.com');
    const logout = nav.indexOf('Cerrar sesión');
    expect(bitacora).toBeGreaterThan(-1);
    expect(link).toBeGreaterThan(bitacora);
    expect(email).toBeGreaterThan(link);
    expect(logout).toBeGreaterThan(email);
    // The navigation comes before the content (above it on narrow screens).
    expect(html.indexOf('<nav')).toBeLessThan(html.indexOf('<main'));
  });

  test('spec 007: Marcas is marked as the current page on its screen', () => {
    const out = renderToStaticMarkup(<AdminShell email="a@x.com" current="marcas" />);
    expect(part(out, '<a href="/admin/marcas"', '</a>')).toContain('aria-current="page"');
    expect(part(out, '<a href="/admin/bitacora"', '</a>')).not.toContain('aria-current');
  });

  test('spec 008: Refacciones is marked as the current page on its screens', () => {
    const out = renderToStaticMarkup(<AdminShell email="a@x.com" current="refacciones" />);
    expect(part(out, '<a href="/admin/refacciones"', '</a>')).toContain('aria-current="page"');
    expect(part(out, '<a href="/admin/marcas"', '</a>')).not.toContain('aria-current');
  });

  test('spec 004: only the current page link has aria-current, and children replace the home text', () => {
    expect(html).not.toContain('aria-current');
    const out = renderToStaticMarkup(
      <AdminShell email="a@x.com" current="bitacora">
        <h1>Otra</h1>
      </AdminShell>,
    );
    expect(out).toContain('aria-current="page"');
    expect(part(out, '<a href="/admin/bitacora"', '</a>')).toContain('aria-current="page"');
    expect(out).toContain('<h1>Otra</h1>');
    expect(part(out, '<main', '</main>')).not.toContain('Panel de administración');
  });

  test('CA-3: the email is rendered as text, escaped', () => {
    const out = renderToStaticMarkup(<AdminShell email="<script>x</script>@x.com" />);
    expect(out).toContain('&lt;script&gt;x&lt;/script&gt;@x.com');
    expect(out).not.toContain('<script>');
  });

  test('CA-4: "Cerrar sesión" calls the logout handler', () => {
    const onLogout = mock(() => {});
    const el = AdminShell({ email: 'a@x.com', onLogout });
    // Find the button element in the tree and fire its handler.
    const stack: unknown[] = [el];
    let fired = false;
    while (stack.length) {
      const node = stack.pop() as { type?: unknown; props?: Record<string, unknown> } | null;
      if (!node || typeof node !== 'object') continue;
      if (Array.isArray(node)) {
        stack.push(...node);
        continue;
      }
      const props = node.props ?? {};
      if (node.type === 'button' && typeof props.onClick === 'function') {
        (props.onClick as () => void)();
        fired = true;
      }
      if (props.children !== undefined) stack.push(props.children);
    }
    expect(fired).toBe(true);
    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  test('CA-5: no inline styles', () => {
    expect(html).not.toContain(' style=');
  });

  test('fix 002: frame as the design — checkered strip, nav icons, current page in yellow', () => {
    expect(html).toContain('<div aria-hidden="true" class="admin-cloth"></div>');
    const nav = part(html, '<nav', '</nav>');
    for (const href of ['/admin/marcas', '/admin/bitacora', '/']) {
      expect(part(nav, `<a href="${href}"`, '</a>')).toContain('class="panel-icon"');
    }
    expect(part(nav, '<button', '</button>')).toContain('class="btn btn-secondary"');
    expect(html).not.toContain(' style=');
  });
});
