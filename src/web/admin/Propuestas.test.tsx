import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import type {
  DeactivationReviewRow,
  NewProductReviewRow,
  ReviewBatch,
  ReviewList,
  ReviewRow,
} from '../../../shared/proposals';
import { AdminShell } from './AdminHome';
import {
  approvableCount,
  batchApprovedMessage,
  batchRejectedMessage,
  canApprove,
  changeText,
  confirmQuestion,
  failureMessage,
  NEW_BRAND,
  newProductDecision,
  PropuestasView,
  type PropuestasViewProps,
  pendingCount,
  readyNewProducts,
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
      'Solo al confirmar cambia el precio, se crea el producto o se desactiva la pieza.',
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
    expect(html).not.toContain(`id="prop-sell-${id(3)}`);
    expect(html).not.toContain(`id="prop-sell-${id(2)}`);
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
    expect(approve).toContain('¿Confirmar los 2 cambios de este lote?');
    expect(approve).toContain('Sí, confirmar');
    expect(approve).toContain('Cancelar');
    expect(approve).not.toContain('Rechazar lote');
    const rej = render({ list: list([b]), confirm: { batchId: b.id, kind: 'reject' } });
    expect(rej).toContain('¿Rechazar las 2 propuestas de este lote?');
    expect(rej).toContain('Sí, rechazar');
    expect(confirmQuestion(12)).toBe('¿Confirmar los 12 cambios de este lote?');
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
    expect(batchApprovedMessage(3, 0)).toBe('Lote confirmado: 3 cambios aplicados.');
    expect(batchApprovedMessage(3, 2)).toBe(
      'Lote confirmado: 3 cambios aplicados. 2 se quedaron pendientes.',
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

// Spec 029 CA-9 and CA-10: new-product and deactivation rows.
const newRow = (n: number, over: Partial<NewProductReviewRow> = {}): NewProductReviewRow => ({
  id: id(300 + n),
  name: `Resorte ${n}`,
  buyCents: 1250,
  brandText: 'Lenin',
  brandId: id(500),
  brandName: 'Lenin',
  duplicate: null,
  reason: 'no está en el catálogo',
  state: 'pending',
  createdPartId: null,
  ...over,
});
const deact = (n: number, over: Partial<DeactivationReviewRow> = {}): DeactivationReviewRow => ({
  id: id(400 + n),
  partId: id(600 + n),
  partName: `Engrane ${n}`,
  brandName: 'Celorio',
  partActive: true,
  reason: 'ya no se vende',
  state: 'pending',
  ...over,
});
const withKinds = (
  np: NewProductReviewRow[],
  de: DeactivationReviewRow[],
  rows: ReviewRow[] = [],
) => batch(1, rows, { newProducts: np, deactivations: de });
const brands = [
  { id: id(500), name: 'Lenin' },
  { id: id(501), name: 'Verdugo' },
];

describe('CA-9: new-product rows', () => {
  test('headings, plain name, capitalized reason and matched brand selected', () => {
    const html = render({ list: list([withKinds([newRow(1)], [deact(1)])]), brands });
    for (const t of [
      'Productos nuevos',
      'Bajas',
      'Resorte 1',
      'No está en el catálogo',
      '$12.50',
    ]) {
      expect(html).toContain(t);
    }
    expect(html).toContain(`<option value="${id(500)}" selected="">Lenin</option>`);
    expect(html).not.toContain('Crear marca');
    expect(html).toContain('Margen %');
    expect(html).toContain('Crear producto');
    expect(html).toContain('aria-label="Rechazar Resorte 1"');
  });
  test('without a matched brand the select offers to create it, selected', () => {
    const html = render({
      list: list([
        withKinds([newRow(1, { brandId: null, brandName: null, brandText: 'Nueva' })], []),
      ]),
      brands,
    });
    expect(html).toContain(`<option value="${NEW_BRAND}" selected="">Crear marca «Nueva»</option>`);
    expect(
      newProductDecision(newRow(1, { brandId: null, brandText: 'Nueva' }), {
        field: 'margin',
        text: '40',
      }).body,
    ).toEqual({ marginBp: 4000, newBrand: 'Nueva' });
  });
  test('"Necesita margen" and a disabled Crear producto until the price is valid', () => {
    const html = render({ list: list([withKinds([newRow(1)], [])]), brands });
    expect(html).toContain('Necesita margen');
    expect(html).toMatch(/<button[^>]*aria-label="Crear producto Resorte 1"[^>]*disabled=""/);
    const ok = render({
      list: list([withKinds([newRow(1)], [])]),
      brands,
      newEdits: { [id(301)]: { field: 'margin', text: '40' } },
    });
    expect(ok).not.toContain('Necesita margen');
    expect(ok).not.toMatch(/<button[^>]*aria-label="Crear producto Resorte 1"[^>]*disabled=""/);
    const bad = render({
      list: list([withKinds([newRow(1)], [])]),
      brands,
      newEdits: { [id(301)]: { field: 'sell', text: '10.00' } },
    });
    expect(bad).toContain('role="alert"');
    expect(bad).toMatch(/<button[^>]*aria-label="Crear producto Resorte 1"[^>]*disabled=""/);
  });
  test('margin and sell price fill each other and only the typed one is sent', () => {
    const r = newRow(1);
    const m = newProductDecision(r, { field: 'margin', text: '40' });
    expect(m.sellText).toBe('20.00');
    expect(m.body).toEqual({ marginBp: 4000, brandId: id(500) });
    const sl = newProductDecision(r, { field: 'sell', text: '22.00' });
    expect(sl.marginText).toBe('76');
    expect(sl.body).toEqual({ sellCents: 2200, brandId: id(500) });
    expect(newProductDecision(r, { field: 'sell', text: 'abc' }).error).not.toBeNull();
    expect(newProductDecision(r, { field: 'margin', text: '4x' }).body).toBeNull();
    expect(newProductDecision(r, { field: 'margin', text: '' }).error).toBeNull();
    expect(newProductDecision(r, { brand: id(501) }).brand).toBe(id(501));
  });
  test('a possible duplicate links to the part; inactive says so', () => {
    const dup = (active: boolean) =>
      render({
        list: list([
          withKinds([newRow(1, { duplicate: { id: id(700), name: 'Resorte viejo', active } })], []),
        ]),
        brands,
      });
    const a = dup(true);
    expect(a).toContain(`href="/admin/refacciones/${id(700)}"`);
    expect(a).toContain('Posible duplicado: Resorte viejo');
    expect(a).not.toContain('(inactiva)');
    expect(dup(false)).toContain('Posible duplicado: Resorte viejo (inactiva)');
  });
  test('decided rows show their state and no actions', () => {
    const html = render({
      list: list([
        withKinds([newRow(1, { state: 'approved' })], [deact(1, { state: 'rejected' })]),
      ]),
      brands,
    });
    expect(html).toContain('Confirmada');
    expect(html).toContain('Rechazada');
    expect(html).not.toContain('Crear producto');
    expect(html).not.toContain('aria-label="Rechazar');
  });
  test("Claude's text is escaped", () => {
    const evil = '<img src=x onerror=alert(1)>';
    const html = render({
      list: list([
        withKinds(
          [newRow(1, { name: evil, reason: evil, brandId: null, brandText: evil })],
          [deact(1, { partName: evil, reason: evil })],
        ),
      ]),
    });
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });
});

describe('CA-9: deactivation rows', () => {
  test('active part: Desactivar and Rechazar', () => {
    const html = render({ list: list([withKinds([], [deact(1)])]) });
    expect(html).toContain('Engrane 1');
    expect(html).toContain('Celorio');
    expect(html).toContain('Ya no se vende');
    expect(html).toContain('aria-label="Desactivar Engrane 1"');
    expect(html).toContain('aria-label="Rechazar Engrane 1"');
    expect(html).not.toContain('Ya está inactiva');
  });
  test('inactive part: "Ya está inactiva" and only Rechazar', () => {
    const html = render({ list: list([withKinds([], [deact(1, { partActive: false })])]) });
    expect(html).toContain('Ya está inactiva');
    expect(html).not.toContain('aria-label="Desactivar');
    expect(html).toContain('aria-label="Rechazar Engrane 1"');
  });
  test('a batch with no price rows renders', () => {
    const html = render({ list: list([withKinds([], [deact(1)])]) });
    expect(html).toContain('Confirmar lote');
    expect(html).not.toContain('Cambios de precio');
  });
});

describe('batch counts and messages across kinds', () => {
  const b = withKinds(
    [newRow(1), newRow(2), newRow(3, { state: 'approved' })],
    [deact(1), deact(2, { partActive: false })],
    [row(1), row(2, { partActive: false })],
  );
  test('confirm counts price rows, active deactivations and ready products', () => {
    const edits = { [id(301)]: { field: 'margin' as const, text: '40' } };
    expect(approvableCount(b, undefined)).toBe(2); // 1 price + 1 deactivation
    expect(approvableCount(b, edits)).toBe(3);
    expect(Object.keys(readyNewProducts(b, edits))).toEqual([id(301)]);
    expect(pendingCount(b)).toBe(6); // 2 price + 2 products + 2 deactivations (approved one excluded)
    const html = render({
      list: list([b]),
      newEdits: edits,
      confirm: { batchId: b.id, kind: 'approve' },
    });
    expect(html).toContain('¿Confirmar los 3 cambios de este lote?');
    const rej = render({ list: list([b]), confirm: { batchId: b.id, kind: 'reject' } });
    expect(rej).toContain('¿Rechazar las 6 propuestas de este lote?');
  });
  test('messages and failures', () => {
    expect(batchApprovedMessage(2, 1, 1)).toBe(
      'Lote confirmado: 2 cambios aplicados. 1 productos nuevos necesitan margen.',
    );
    expect(batchApprovedMessage(2, 3, 1)).toBe(
      'Lote confirmado: 2 cambios aplicados. 1 productos nuevos necesitan margen. 2 se quedaron pendientes.',
    );
    expect(failureMessage({ kind: 'needs_margin' })).toBe(
      'Escribe el margen o el precio de venta.',
    );
    expect(failureMessage({ kind: 'invalid_brand' })).toBe('Elige una marca válida.');
    expect(failureMessage({ kind: 'brand_not_found' })).toBe('Esa marca ya no existe; elige otra.');
    expect(failureMessage({ kind: 'inactive' })).toBe('La refacción está inactiva.');
  });
});

// Fix 003: every kind of proposal in a batch has its heading with the row count, and the
// headings keep the rows' inner margin.
test('fix 003: kind headings with counts, including "Cambios de precio"', () => {
  const html = render({
    list: list([withKinds([newRow(1)], [deact(1), deact(2)])]),
    brands,
  });
  expect(html).toMatch(
    /<h3 class="prop-kind">Productos nuevos <span class="badge">1<\/span><\/h3>/,
  );
  expect(html).toMatch(/<h3 class="prop-kind">Bajas <span class="badge">2<\/span><\/h3>/);
  const priced = render({ list: list([batch(1, [row(1), row(2)])]) });
  expect(priced).toMatch(
    /<h3 class="prop-kind">Cambios de precio <span class="badge">2<\/span><\/h3>/,
  );
});

test('fix 003: the kind heading has the same inner margin as the rows', () => {
  const css = readFileSync(resolve(import.meta.dirname, 'admin.css'), 'utf8');
  const rule = css.slice(
    css.indexOf('.prop-kind {'),
    css.indexOf('}', css.indexOf('.prop-kind {')),
  );
  expect(rule).toContain('padding: 16px 12px 8px');
});
