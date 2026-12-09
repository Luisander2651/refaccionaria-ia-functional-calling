import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { AuditEntry } from '../../../shared/audit';
import type { BrandWithCount } from '../../../shared/brands';
import type { PanelPart } from '../../../shared/parts';
import { AdminShell } from './AdminHome';
import { EMPTY_PRICE, priceStateOf } from './PriceFields';
import { formMessage, RefaccionFormView, type RefaccionFormViewProps } from './RefaccionForm';

// Spec 008 CA-11: the form screen.
const ID = '00000000-0000-4000-8000-0000000000a1';
const BR = '00000000-0000-4000-8000-0000000000b1';
const brands: BrandWithCount[] = [
  { id: BR, name: 'Lenin', parts: 2 },
  { id: '00000000-0000-4000-8000-0000000000b2', name: 'Celorio', parts: 0 },
];
const part: PanelPart = {
  id: ID,
  name: 'Rodillo',
  brandId: BR,
  brandName: 'Lenin',
  buyCents: 123700,
  marginBp: 3500,
  sellCents: 167000,
  active: true,
  updatedAt: '2026-11-21T18:00:00.000Z',
};
const entry: AuditEntry = {
  id: 1,
  at: '2026-11-21T18:00:00.000Z',
  adminEmail: 'admin@example.com',
  kind: 'price',
  partId: ID,
  partName: 'Rodillo',
  oldValue: { buy_cents: 100000, margin_bp: 3500, sell_cents: 135000 },
  newValue: { buy_cents: 123700, margin_bp: 3500, sell_cents: 167000 },
  origin: 'manual',
  proposalId: null,
  originText: null,
};
const render = (p: Partial<RefaccionFormViewProps> = {}) =>
  renderToStaticMarkup(
    <RefaccionFormView
      part={part}
      history={[entry]}
      brands={brands}
      name={part.name}
      brandId={part.brandId}
      price={priceStateOf(part)}
      {...p}
    />,
  );

describe('edit mode', () => {
  test('fields, brand link, rounding note, state, history, buttons', () => {
    const html = render();
    for (const t of [
      '<h1>Editar refacción</h1>',
      'Nombre',
      'value="Rodillo"',
      'Marca',
      'Lenin',
      'Celorio',
      'Administrar marcas',
      'href="/admin/marcas"',
      'Precio de compra (MXN)',
      'value="1237.00"',
      'Margen (%)',
      'value="35"',
      'Precio de venta (MXN)',
      'value="1670.00"',
      'El precio de venta se redondea hacia arriba al siguiente múltiplo de $5 cuando lo calcula el margen.',
      'Visible en el catálogo público.',
      'Cambios anteriores',
      'admin@example.com',
      'Desactivar refacción',
      'Cancelar',
      'href="/admin/refacciones"',
      'Guardar cambios',
    ]) {
      expect(html).toContain(t);
    }
    expect(html).not.toContain('Reactivar refacción');
    expect(html).not.toContain(' style=');
  });
  test('an inactive part shows its state and "Reactivar refacción"', () => {
    const html = render({ part: { ...part, active: false } });
    expect(html).toContain('Desactivada: no aparece en el catálogo público.');
    expect(html).toContain('Reactivar refacción');
    expect(html).not.toContain('Desactivar refacción');
  });
  test('deactivation asks first', () => {
    const html = render({ confirming: true });
    expect(html).toContain(
      '¿Desactivar «Rodillo»? Sale del catálogo público; puedes reactivarla después.',
    );
    expect(html).toContain('Sí, desactivar');
  });
  test('live calculation: a typed margin shows the calculated sell and the result', () => {
    const html = render({
      price: { buy: '1237', margin: '35', sell: '', last: 'margin', touched: true },
    });
    expect(html).toContain('value="1670.00"');
    expect(html).toContain('Quedará en $1,670.00 de venta');
  });
  test('a refused price shows its reason', () => {
    const html = render({
      price: { buy: '1237', margin: '', sell: '100', last: 'sell', touched: true },
    });
    expect(html).toContain('El precio de venta no puede ser menor que el de compra.');
  });
  test('names and history are text, escaped', () => {
    const evil = '<script>alert(1)</script>';
    const html = render({
      part: { ...part, name: evil },
      name: evil,
      history: [{ ...entry, partName: evil }],
    });
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('<script>');
  });
  test('messages and save notice', () => {
    expect(render({ message: 'No se pudo guardar. Intenta de nuevo.' })).toContain(
      'No se pudo guardar. Intenta de nuevo.',
    );
    expect(render({ notice: 'Cambios guardados.' })).toContain('Cambios guardados.');
  });
  test('load failure replaces the form', () => {
    const html = render({ part: null, loadMessage: 'No se encontró esta refacción.' });
    expect(html).toContain('No se encontró esta refacción.');
    expect(html).not.toContain('Guardar cambios');
  });
});

describe('new mode', () => {
  const html = render({
    part: null,
    history: [],
    name: '',
    brandId: '',
    price: EMPTY_PRICE,
  });
  test('no state, history or deactivate; brand starts unchosen', () => {
    expect(html).toContain('<h1>Nueva refacción</h1>');
    expect(html).toContain('Elige una marca');
    expect(html).toContain('Guardar cambios');
    expect(html).not.toContain('Cambios anteriores');
    expect(html).not.toContain('Desactivar refacción');
    expect(html).not.toContain('Visible en el catálogo público.');
  });
});

describe('messages', () => {
  test('each failure has a Spanish text', () => {
    expect(formMessage({ kind: 'stale' })).toContain('Recarga para ver la versión actual.');
    expect(formMessage({ kind: 'error' })).toBe('No se pudo guardar. Intenta de nuevo.');
    expect(formMessage({ kind: 'not_found' })).toBe('No se pudo guardar. Intenta de nuevo.');
    expect(formMessage({ kind: 'invalid_price', reason: 'margin_out_of_range' })).toContain(
      'margen',
    );
    expect(formMessage({ kind: 'brand_not_found' })).toContain('marca');
  });
});

describe('navigation', () => {
  test('Refacciones is the current page on the form too', () => {
    const out = renderToStaticMarkup(<AdminShell email="a@x.com" current="refacciones" />);
    expect(out).toContain('href="/admin/refacciones" class="admin-nav-link" aria-current="page"');
  });
});

describe('spec 022 CA-8: part form', () => {
  const html = render();
  test('breadcrumb "Refacciones" before the title', () => {
    const crumb = html.indexOf('<nav aria-label="Ruta" class="panel-crumb">');
    expect(crumb).toBeGreaterThanOrEqual(0);
    expect(crumb).toBeLessThan(html.indexOf('<h1>'));
    expect(html).toContain('class="panel-crumb-link"');
  });
  test('two cards side by side in order: Datos de la pieza, then Precio', () => {
    expect(html).toContain('class="part-columns"');
    const data = html.indexOf('>Datos de la pieza</h2>');
    const price = html.indexOf('>Precio</h2>');
    expect(data).toBeGreaterThan(0);
    expect(price).toBeGreaterThan(data);
    expect(html.match(/class="panel-card part-section"/g)).toHaveLength(2);
  });
  test('"Cambios anteriores" is inside Precio, after the rounding note', () => {
    expect(html.indexOf('>Cambios anteriores</h3>')).toBeGreaterThan(html.indexOf('>Precio</h2>'));
    expect(html.indexOf('>Cambios anteriores</h3>')).toBeGreaterThan(
      html.indexOf('El precio de venta se redondea'),
    );
  });
  test('deactivate sits at the end of Datos de la pieza, before Precio', () => {
    const off = html.indexOf('Desactivar refacción');
    expect(off).toBeGreaterThan(html.indexOf('Administrar marcas'));
    expect(off).toBeLessThan(html.indexOf('>Precio</h2>'));
  });
  test('save and cancel come last, after the history', () => {
    const cancel = html.lastIndexOf('href="/admin/refacciones" class="btn btn-secondary"');
    expect(cancel).toBeGreaterThan(html.indexOf('>Cambios anteriores</h3>'));
    expect(html.indexOf('Guardar cambios')).toBeGreaterThan(cancel);
    expect(html.indexOf('Guardar cambios')).toBeGreaterThan(
      html.lastIndexOf('<li class="panel-row">'),
    );
    expect(html).toContain('btn btn-primary');
    expect(html).not.toContain(' style=');
  });
});
