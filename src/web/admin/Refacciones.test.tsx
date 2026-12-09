import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { BrandWithCount } from '../../../shared/brands';
import type { PanelPart } from '../../../shared/parts';
import { priceView } from './PriceFields';
import {
  countLine,
  DEFAULT_FILTERS,
  deactivateQuestion,
  type Filters,
  formatUpdated,
  queryFor,
  RefaccionesView,
  type RefaccionesViewProps,
  saveMessage,
} from './Refacciones';

// Spec 008 CA-10: the list screen.
const A = '00000000-0000-4000-8000-0000000000a1';
const B = '00000000-0000-4000-8000-0000000000a2';
const BR = '00000000-0000-4000-8000-0000000000b1';
const brands: BrandWithCount[] = [{ id: BR, name: 'Lenin', parts: 2 }];
const parts: PanelPart[] = [
  {
    id: A,
    name: 'Rodillo',
    brandId: BR,
    brandName: 'Lenin',
    buyCents: 123700,
    marginBp: 3500,
    sellCents: 167000,
    active: true,
    updatedAt: '2026-11-21T18:00:00.000Z',
  },
  {
    id: B,
    name: 'Cadena',
    brandId: BR,
    brandName: 'Lenin',
    buyCents: 5000,
    marginBp: 3550,
    sellCents: 7000,
    active: false,
    updatedAt: '2026-11-21T18:00:00.000Z',
  },
];
const render = (p: Partial<RefaccionesViewProps> = {}) =>
  renderToStaticMarkup(
    <RefaccionesView
      parts={parts}
      total={42}
      page={1}
      pages={2}
      loaded
      brands={brands}
      filters={DEFAULT_FILTERS}
      {...p}
    />,
  );

describe('screen texts', () => {
  test('title, count line, add button, filters, rows', () => {
    const html = render();
    for (const t of [
      '<h1>Refacciones</h1>',
      '42 refacciones activas en el catálogo.',
      'Agregar refacción',
      'href="/admin/refacciones/nueva"',
      'Buscar',
      'Marca',
      'Todas',
      'Estado',
      'Activas',
      'Desactivadas',
      'Ordenar',
      'Actualizado recientemente',
      'Nombre A–Z',
      'Lenin',
      '$1,237.00',
      '35 %',
      '35.5 %',
      '<span class="parts-sell">$1,670.00</span>',
      'Desactivada</span>',
      'Editar precio',
      'aria-label="Editar precio de Rodillo"',
      'aria-label="Editar Rodillo"',
      `href="/admin/refacciones/${A}"`,
      'aria-label="Desactivar Rodillo"',
      'aria-label="Reactivar Cadena"',
      'Mostrando 1–2 de 42',
      'Página 1 de 2',
      'Anterior',
      'Siguiente',
    ]) {
      expect(html).toContain(t);
    }
    expect(html).not.toContain(' style=');
  });
  test('count line follows the status filter and the plural', () => {
    expect(countLine(1, 'active')).toBe('1 refacción activa en el catálogo.');
    expect(countLine(7, 'inactive')).toBe('7 refacciones.');
    expect(countLine(1, 'all')).toBe('1 refacción.');
  });
  test('the second page starts after the first 25', () => {
    expect(render({ page: 2 })).toContain('Mostrando 26–27 de 42');
  });
  test('"Act. 21 nov" from the local date', () => {
    expect(formatUpdated(new Date(2026, 10, 21, 12).toISOString())).toBe('Act. 21 nov');
  });
  test('empty states', () => {
    expect(render({ parts: [], total: 0 })).toContain(
      'Todavía no hay refacciones. Agrega la primera.',
    );
    const f: Filters = { ...DEFAULT_FILTERS, q: 'zzz' };
    expect(render({ parts: [], total: 0, filters: f })).toContain(
      'No hay refacciones con estos filtros.',
    );
    expect(render({ parts: [], loaded: false })).not.toContain('Todavía no hay refacciones');
  });
  test('the query sends the filters', () => {
    expect(queryFor({ q: ' rod ', brandId: BR, status: 'all', sort: 'name', page: 3 })).toEqual({
      q: 'rod',
      brandId: BR,
      status: 'all',
      sort: 'name',
      page: 3,
    });
    expect(queryFor(DEFAULT_FILTERS)).toEqual({ status: 'active', sort: 'recent' });
  });
  test('part names are text, never HTML', () => {
    const evil: PanelPart = { ...(parts[0] as PanelPart), name: '<script>alert(1)</script>' };
    const html = render({ parts: [evil] });
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('<script>');
  });
});

describe('quick price edit', () => {
  const row = { id: A, mode: 'price' as const };
  test('box with its texts, fields and buttons', () => {
    const html = render({
      row,
      price: { buy: '1237.00', margin: '35', sell: '1670.00', last: 'margin', touched: false },
    });
    for (const t of [
      'Editando precio',
      'Precio actual $1,670.00. El cambio queda en la bitácora.',
      'Precio de compra',
      'Margen (%)',
      'Precio de venta',
      'Cancelar',
      'Guardar precio',
    ]) {
      expect(html).toContain(t);
    }
  });
  test('typing the margin calculates the sell price live (rounded up to $5)', () => {
    const v = priceView({ buy: '1237', margin: '35', sell: '', last: 'margin', touched: true });
    expect(v.sell).toBe('1670.00');
    expect(v.payload).toEqual({ buyCents: 123700, marginBp: 3500 });
    const html = render({
      row,
      price: { buy: '1237', margin: '35', sell: '', last: 'margin', touched: true },
    });
    expect(html).toContain('value="1670.00"');
    expect(html).toContain('Quedará en $1,670.00 de venta, con margen de 35 %.');
  });
  test('the last typed wins: a sell price calculates the margin and is sent as sell', () => {
    const v = priceView({ buy: '1237', margin: '35', sell: '1700', last: 'sell', touched: true });
    expect(v.margin).toBe('37.43');
    expect(v.payload).toEqual({ buyCents: 123700, sellCents: 170000 });
  });
  test('a refused price shows its reason in Spanish and cannot be saved', () => {
    const state = { buy: '1237', margin: '', sell: '1000', last: 'sell' as const, touched: true };
    expect(priceView(state).payload).toBeNull();
    const html = render({ row, price: state });
    expect(html).toContain('El precio de venta no puede ser menor que el de compra.');
    expect(html).toMatch(/<button[^>]*disabled[^>]*>(<svg.*?<\/svg>)?Guardar precio/);
  });
  test('untouched or unparseable: no payload', () => {
    expect(
      priceView({ buy: '1', margin: '1', sell: '', last: 'margin', touched: false }).payload,
    ).toBeNull();
    const bad = priceView({ buy: 'abc', margin: '35', sell: '', last: 'margin', touched: true });
    expect(bad.payload).toBeNull();
    expect(bad.error).not.toBeNull();
  });
  test('the row message shows while editing', () => {
    expect(render({ row, rowMessage: 'No se pudo guardar. Intenta de nuevo.' })).toContain(
      'No se pudo guardar. Intenta de nuevo.',
    );
  });
});

describe('deactivate and messages', () => {
  test('confirmation in the row with the exact text', () => {
    const html = render({ row: { id: A, mode: 'confirm' } });
    expect(html).toContain(
      '¿Desactivar «Rodillo»? Sale del catálogo público; puedes reactivarla después.',
    );
    expect(html).toContain('Sí, desactivar');
    expect(deactivateQuestion('X')).toBe(
      '¿Desactivar «X»? Sale del catálogo público; puedes reactivarla después.',
    );
  });
  test('stale and other failures', () => {
    expect(saveMessage({ kind: 'stale' })).toBe(
      'Alguien más cambió esta refacción mientras la editabas. Recarga para ver la versión actual.',
    );
    expect(saveMessage({ kind: 'error' })).toBe('No se pudo guardar. Intenta de nuevo.');
    expect(saveMessage({ kind: 'invalid_price', reason: 'sell_below_buy' })).toBe(
      'El precio de venta no puede ser menor que el de compra.',
    );
    expect(
      render({
        notice:
          'Alguien más cambió esta refacción mientras la editabas. Recarga para ver la versión actual.',
      }),
    ).toContain('Alguien más cambió');
  });
});

describe('as the design (fix 002 pieces)', () => {
  test('filters in a card; one list card with its bar, rows and pager; icon buttons', () => {
    const html = render();
    expect(html).toContain('<section class="panel-card" aria-label="Filtros">');
    expect(
      html.match(/<section class="panel-list" aria-label="Lista de refacciones">/g),
    ).toHaveLength(1);
    expect(html.indexOf('class="panel-list-bar"')).toBeLessThan(
      html.indexOf('<ul class="panel-rows">'),
    );
    expect(html).toContain('<nav class="panel-list-foot" aria-label="Páginas">');
    expect(html).toContain('class="icon-btn" aria-label="Editar precio de Rodillo"');
    expect(html).toContain('class="icon-btn" aria-label="Editar Rodillo"');
    expect(html).toContain('class="icon-btn icon-btn-danger" aria-label="Desactivar Rodillo"');
  });
  test('the row being priced turns into the yellow edit row', () => {
    const html = render({ row: { id: A, mode: 'price' } });
    expect(html).toContain('<li class="panel-row parts-editing">');
    expect(html).not.toContain('aria-label="Editar precio de Rodillo"');
  });
  test('no pager on a single page', () => {
    expect(render({ pages: 1 })).not.toContain('panel-list-foot');
  });
});
