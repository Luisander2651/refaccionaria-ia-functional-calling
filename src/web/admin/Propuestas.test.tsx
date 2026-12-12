import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ReviewBatch, ReviewList, ReviewRow } from '../../../shared/proposals';
import { AdminShell } from './AdminHome';
import {
  batchApprovedMessage,
  batchRejectedMessage,
  canApprove,
  changeText,
  confirmQuestion,
  failureMessage,
  PropuestasView,
  type PropuestasViewProps,
  rejectQuestion,
  sellEdit,
  sellText,
} from './Propuestas';
import { proposalsBanner, RefaccionesView } from './Refacciones';

// Spec 014 CA-10 and CA-11: the review screen, the navigation badge and the banner.
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const price = (buy: number, margin: number, sell: number) => ({
  buyCents: buy,
  marginBp: margin,
  sellCents: sell,
});
const row = (n: number, over: Partial<ReviewRow> = {}): ReviewRow => ({
  id: id(n),
  partId: id(100 + n),
  partName: `Rodillo ${n}`,
  brandName: 'Lenin',
  field: 'sell',
  changePercentBp: 1000,
  changeValueCents: null,
  reason: 'Subió el proveedor',
  state: 'pending',
  current: price(100000, 3500, 135000),
  proposed: price(100000, 3900, 139000),
  outdated: false,
  partActive: true,
  ...over,
});
const batch = (n: number, rows: ReviewRow[], over: Partial<ReviewBatch> = {}): ReviewBatch => ({
  id: id(900 + n),
  origin: 'Lista de precios de noviembre',
  channel: 'mcp',
  adminEmail: 'mario@example.com',
  createdAt: new Date(2026, 10, 28, 12, 41).toISOString(),
  rows,
  newProducts: [],
  deactivations: [],
  ...over,
});
const list = (batches: ReviewBatch[]): ReviewList => ({
  batches,
  pending: batches.flatMap((b) => b.rows).filter((r) => r.state === 'pending').length,
});
const render = (p: Partial<PropuestasViewProps> = {}) =>
  renderToStaticMarkup(<PropuestasView list={list([batch(1, [row(1), row(2)])])} {...p} />);

describe('CA-10: screen', () => {
  test('title, lead, batch stamp and row figures', () => {
    const html = render();
    for (const t of [
      '<h1>Propuestas por revisar</h1>',
      'Solo al confirmar cambia el precio.',
      'Lista de precios de noviembre',
      'Claude · mario@example.com · 28 nov 2026, 12:41',
      'Rodillo 1',
      'Lenin',
      'Subió el proveedor',
      '$1,350.00',
      '$1,390.00',
      '35 %',
      '39 %',
      '+2.96 %',
      'Confirmar lote',
      'Rechazar lote',
      'Precio de venta',
      'value="1,390.00"',
    ]) {
      expect(html).toContain(t);
    }
    expect(html).toContain('aria-label="Confirmar Rodillo 1"');
    expect(html).toContain('btn btn-ok');
    expect(html).toContain('btn btn-danger');
    expect(html).not.toContain(' style=');
    expect(html).not.toContain('Confirmar seleccionados');
    expect(html).not.toContain('type="checkbox"');
  });
  test('badges: field, outdated, inactive and decided states', () => {
    const html = render({
      list: list([
        batch(1, [
          row(1, { outdated: true }),
          row(2, { partActive: false }),
          row(3, { state: 'approved' }),
          row(4, { state: 'rejected' }),
          row(5, { state: 'superseded' }),
          row(6, { field: 'buy' }),
        ]),
      ]),
    });
    for (const t of [
      'Desactualizada',
      'Refacción inactiva',
      'Confirmada',
      'Rechazada',
      'Reemplazada',
      'Compra',
    ]) {
      expect(html).toContain(t);
    }
    // Inactive: only "Rechazar"; decided rows: no actions and no input.
    expect(html).not.toContain('aria-label="Confirmar Rodillo 2"');
    expect(html).toContain('aria-label="Rechazar Rodillo 2"');
    expect(html).not.toContain('aria-label="Rechazar Rodillo 3"');
    expect(html).not.toContain('id="prop-sell-' + id(3));
    expect(html).not.toContain('id="prop-sell-' + id(2));
  });
  test('a row without a valid price offers only Rechazar', () => {
    const html = render({ list: list([batch(1, [row(1, { proposed: null })])]) });
    expect(html).toContain('Sin precio válido');
    expect(html).not.toContain('aria-label="Confirmar Rodillo 1"');
    expect(html).toContain('aria-label="Rechazar Rodillo 1"');
    expect(html).toContain('disabled=""'); // Confirmar lote has nothing to approve
  });
  test('empty state, loading and load error', () => {
    expect(render({ list: list([]) })).toContain('No hay propuestas por revisar.');
    expect(render({ list: null })).toContain('Cargando…');
    expect(render({ list: null, loadError: true })).toContain('No se pudieron cargar');
  });
  test('spec 028 CA-3: origin and reason start with a capital letter', () => {
    const html = render({
      list: list([
        batch(1, [row(1, { reason: 'aumento de 10 % por orden del admin' })], {
          origin: 'orden del admin en el chat',
        }),
      ]),
    });
    expect(html).toContain('Orden del admin en el chat');
    expect(html).toContain('Aumento de 10 % por orden del admin');
    expect(html).not.toContain('orden del admin en el chat<');
  });

  test('Claude text is escaped, never HTML', () => {
    const html = render({
      list: list([
        batch(1, [row(1, { reason: '<img src=x onerror=alert(1)>', partName: '<b>P</b>' })], {
          origin: '<script>alert(1)</script>',
        }),
      ]),
    });
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('&lt;b&gt;P&lt;/b&gt;');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<b>P');
  });
  test('inline confirm of the batch', () => {
    const b = batch(1, [row(1), row(2)]);
    const approve = render({ list: list([b]), confirm: { batchId: b.id, kind: 'approve' } });
    expect(approve).toContain('¿Confirmar los 2 precios de este lote?');
    expect(approve).toContain('Sí, confirmar');
    expect(approve).toContain('Cancelar');
    expect(approve).not.toContain('Rechazar lote');
    const rej = render({ list: list([b]), confirm: { batchId: b.id, kind: 'reject' } });
    expect(rej).toContain('¿Rechazar las 2 propuestas de este lote?');
    expect(rej).toContain('Sí, rechazar');
    expect(confirmQuestion(12)).toBe('¿Confirmar los 12 precios de este lote?');
    expect(rejectQuestion(1)).toBe('¿Rechazar las 1 propuestas de este lote?');
  });
  test('an invalid sell price shows the error and disables Confirmar (row and batch)', () => {
    const html = render({ edits: { [id(1)]: '500' } });
    expect(html).toContain('El precio de venta no puede ser menor que el de compra.');
    expect(html).toContain('role="alert"');
    expect(html).toContain('aria-invalid="true"');
    expect(html).toMatch(
      /<button[^>]*disabled=""[^>]*aria-label="Confirmar Rodillo 1"|aria-label="Confirmar Rodillo 1"[^>]*disabled=""/,
    );
    expect(html).not.toMatch(/aria-label="Confirmar Rodillo 2"[^>]*disabled=""/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Confirmar lote/);
  });
  test('an edited price updates the margin shown', () => {
    const html = render({ edits: { [id(1)]: '1,500' } });
    expect(html).toContain('50 %');
    expect(html).toContain('$1,500.00');
  });
  test('status and error messages', () => {
    const html = render({
      notice: 'Precio actualizado.',
      error: failureMessage({ kind: 'stale' }),
    });
    expect(html).toContain('<p role="status" class="panel-note">Precio actualizado.');
    expect(html).toContain('La refacción cambió; revisa la propuesta de nuevo.');
  });
});

describe('helpers', () => {
  const r = row(1);
  test('sellEdit: untouched, valid, below buy, not a number', () => {
    expect(sellEdit(r, undefined)).toEqual({
      edited: false,
      sellCents: 139000,
      marginBp: 3900,
      error: null,
    });
    expect(sellEdit(r, '1,390.00').edited).toBe(false);
    expect(sellEdit(r, '1,500')).toEqual({
      edited: true,
      sellCents: 150000,
      marginBp: 5000,
      error: null,
    });
    expect(sellEdit(r, '999').error).toBe(
      'El precio de venta no puede ser menor que el de compra.',
    );
    expect(sellEdit(r, 'abc').error).toContain('Escribe un precio válido');
    expect(sellEdit(r, '').error).not.toBeNull();
    expect(sellEdit(row(2, { proposed: null }), '5')).toEqual({
      edited: false,
      sellCents: null,
      marginBp: null,
      error: null,
    });
  });
  test('canApprove, sellText, changeText', () => {
    expect(canApprove(r)).toBe(true);
    expect(canApprove(row(2, { partActive: false }))).toBe(false);
    expect(canApprove(row(3, { state: 'approved' }))).toBe(false);
    expect(canApprove(row(4, { proposed: null }))).toBe(false);
    expect(sellText(139000)).toBe('1,390.00');
    expect(changeText(10000, 10350)).toBe('+3.5 %');
    expect(changeText(10000, 9950)).toBe('-0.5 %');
    expect(changeText(10000, 10000)).toBe('0 %');
  });
  test('messages', () => {
    expect(batchApprovedMessage(3, 0)).toBe('Lote confirmado: 3 precios actualizados.');
    expect(batchApprovedMessage(3, 2)).toBe(
      'Lote confirmado: 3 precios actualizados. 2 se quedaron pendientes.',
    );
    expect(batchRejectedMessage(4)).toBe('Lote rechazado: 4 propuestas.');
    expect(failureMessage({ kind: 'inactive' })).toBe('La refacción está inactiva.');
    expect(failureMessage({ kind: 'already' })).toBe('Esta propuesta ya fue decidida.');
    expect(failureMessage({ kind: 'invalid_price', reason: 'sell_below_buy' })).toContain(
      'menor que el de compra',
    );
    expect(failureMessage({ kind: 'invalid_price' })).toContain('no es válido');
  });
});

describe('navigation and banner', () => {
  test('side navigation shows Propuestas after Refacciones with the count; hidden at 0', () => {
    const html = renderToStaticMarkup(
      <AdminShell email="a@b.mx" current="propuestas" pending={3} />,
    );
    const side = html.slice(html.indexOf('<nav aria-label="Panel"'), html.indexOf('</nav>'));
    expect(side).toContain('Propuestas');
    expect(side.indexOf('Refacciones')).toBeLessThan(side.indexOf('Propuestas'));
    expect(side.indexOf('Propuestas')).toBeLessThan(side.indexOf('Marcas'));
    expect(side).toContain('aria-current="page"');
    expect(side).toContain('admin-nav-count');
    expect(side).toContain('>3<');
    const zero = renderToStaticMarkup(<AdminShell email="a@b.mx" pending={0} />);
    expect(zero).toContain('Propuestas');
    expect(zero).not.toContain('admin-nav-count');
  });
  test('on phones Propuestas lives under Más, not in the tabs', () => {
    const html = renderToStaticMarkup(<AdminShell email="a@b.mx" pending={2} initialMoreOpen />);
    const tabs = html.slice(html.indexOf('<nav aria-label="Secciones"'));
    expect(tabs).not.toContain('Propuestas');
    const more = html.slice(
      html.indexOf('<div id="admin-more"'),
      html.indexOf('</div>', html.indexOf('<div id="admin-more"')),
    );
    expect(more).toContain('Propuestas');
  });
  test('Refacciones banner only when N > 0, singular and plural', () => {
    const base = {
      parts: [],
      total: 0,
      page: 1,
      pages: 1,
      loaded: true,
      brands: [],
      filters: { q: '', brandId: '', status: 'active' as const, sort: 'recent' as const, page: 1 },
    };
    const none = renderToStaticMarkup(<RefaccionesView {...base} />);
    expect(none).not.toContain('por revisar');
    const zero = renderToStaticMarkup(<RefaccionesView {...base} pendingProposals={0} />);
    expect(zero).not.toContain('por revisar');
    const many = renderToStaticMarkup(<RefaccionesView {...base} pendingProposals={4} />);
    expect(many).toContain('Tienes 4 propuestas por revisar.');
    expect(many).toContain('href="/admin/propuestas"');
    expect(many).toContain('Revisar');
    expect(proposalsBanner(1)).toBe('Tienes 1 propuesta por revisar.');
  });
});
