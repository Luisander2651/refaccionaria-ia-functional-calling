import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { McpConnection } from '../../../shared/oauth';
import { AdminShell } from './AdminHome';
import { ConexionesView, type ConexionesViewProps, detailLine, formatDate } from './Conexiones';

// Spec 025: CA-6 (screen and navigation).
const at = new Date(2026, 11, 11, 10, 0).toISOString();
const conns: McpConnection[] = [
  { id: 'AAAAAAAAAAAAAAAA', clientName: 'Claude', redirectHost: 'claude.ai', connectedAt: at },
  { id: 'BBBBBBBBBBBBBBBB', clientName: '<b>x</b>', redirectHost: '', connectedAt: at },
];
const render = (p: Partial<ConexionesViewProps> = {}) =>
  renderToStaticMarkup(<ConexionesView connections={conns} loaded {...p} />);

describe('CA-6: screen', () => {
  test('title, lead and one row per connection with its detail line', () => {
    const html = render();
    for (const t of [
      '<h1>Conexiones MCP</h1>',
      'Claude Desktop conectado a tu panel.',
      'Si desconectas una conexión, Claude deja de tener acceso al momento.',
      'Los permisos se envían a claude.ai · Conectada el 11 dic 2026',
      'aria-label="Desconectar Claude"',
    ]) {
      expect(html).toContain(t);
    }
    expect(html.match(/<li /g)).toHaveLength(2);
    expect(html).not.toContain(' style=');
  });
  test('the host part is omitted when empty; the date has no time', () => {
    expect(detailLine(conns[1] as McpConnection)).toBe('Conectada el 11 dic 2026');
    expect(formatDate(at)).toBe('11 dic 2026');
  });
  test('the client name is escaped text, never HTML', () => {
    const html = render();
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(html).not.toContain('<b>x</b>');
  });
  test('inline confirm on the asked row only', () => {
    const html = render({ confirmId: 'AAAAAAAAAAAAAAAA' });
    expect(html).toContain('¿Desconectar? Claude Desktop dejará de tener acceso.');
    expect(html.match(/Dejará de tener acceso|dejará de tener acceso/g)).toHaveLength(1);
    expect(html).toContain('Cancelar');
    expect(html).toContain('btn btn-danger');
    expect(html).toContain('aria-label="Desconectar &lt;b&gt;x&lt;/b&gt;"');
  });
  test('closed message is a status', () => {
    expect(render({ closedMessage: true })).toContain(
      '<p role="status" class="panel-note">Conexión cerrada.',
    );
    expect(render()).not.toContain('Conexión cerrada.');
  });
  test('empty state inside the card', () => {
    const html = render({ connections: [] });
    expect(html).toContain(
      'No tienes conexiones. Para conectar Claude Desktop, agrega el conector desde Claude Desktop.',
    );
    expect(html).not.toContain('<ul');
  });
  test('loading shows a status and no list', () => {
    const html = render({ loaded: false, connections: [] });
    expect(html).toContain('role="status"');
    expect(html).toContain('Cargando…');
    expect(html).not.toContain('No tienes conexiones');
  });
  test('load error and disconnect error are panel alerts', () => {
    const load = render({ loaded: true, loadError: true, connections: [] });
    expect(load).toContain('role="alert"');
    expect(load).toContain('<strong>No se pudo cargar las conexiones.</strong> Intenta de nuevo.');
    expect(load).not.toContain('No tienes conexiones');
    const dis = render({ disconnectError: true });
    expect(dis).toContain('<strong>No se pudo desconectar.</strong> Intenta de nuevo.');
    expect(dis).toContain('panel-alert-error');
  });
});

describe('CA-6: navigation', () => {
  const html = renderToStaticMarkup(<AdminShell email="a@b.mx" current="conexiones" />);
  test('side bar has "Conexiones MCP" with aria-current on this page', () => {
    const side = html.slice(html.indexOf('<nav aria-label="Panel"'), html.indexOf('</nav>'));
    const a = side.slice(side.indexOf('<a href="/admin/conexiones"'));
    expect(a.slice(0, a.indexOf('</a>'))).toContain('aria-current="page"');
    expect(a).toContain('Conexiones MCP');
  });
  test('under "Más" it is listed with aria-current when open', () => {
    const out = renderToStaticMarkup(
      <AdminShell email="a@b.mx" current="conexiones" initialMoreOpen />,
    );
    const more = out.slice(out.indexOf('<div id="admin-more"'));
    const a = more.slice(more.indexOf('<a href="/admin/conexiones"'));
    expect(a.slice(0, a.indexOf('</a>'))).toContain('aria-current="page"');
    expect(a).toContain('Conexiones MCP');
  });
  test('it is not a tab and not current elsewhere', () => {
    const tabs = html.slice(html.indexOf('<nav aria-label="Secciones"'));
    expect(tabs).not.toContain('/admin/conexiones');
    const other = renderToStaticMarkup(
      <AdminShell email="a@b.mx" current="marcas" initialMoreOpen />,
    );
    const more = other.slice(
      other.indexOf('<div id="admin-more"'),
      other.indexOf('<nav aria-label="Secciones"'),
    );
    expect(more).not.toContain('aria-current');
  });
});
