import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { BrandWithCount } from '../../../shared/brands';
import {
  duplicateMessage,
  inUseMessage,
  MarcasView,
  type MarcasViewProps,
  MSG_ERROR,
  MSG_INVALID,
  partsLabel,
  saveMessage,
} from './Marcas';

// Spec 007: CA-4 (screen), CA-5 (actions and messages).
const brands: BrandWithCount[] = [
  { id: '00000000-0000-4000-8000-0000000000b1', name: 'Celorio', parts: 2 },
  { id: '00000000-0000-4000-8000-0000000000b2', name: 'Lenin', parts: 0 },
  { id: '00000000-0000-4000-8000-0000000000b3', name: 'Verdugo', parts: 1 },
];
const render = (p: Partial<MarcasViewProps> = {}) =>
  renderToStaticMarkup(<MarcasView brands={brands} loaded {...p} />);

describe('CA-4: screen', () => {
  test('texts, new-brand form and one row per brand', () => {
    const html = render();
    for (const t of [
      '<h1>Marcas</h1>',
      'Cada refacción pertenece a una marca; la marca también es su categoría en el catálogo.',
      'Nueva marca',
      'Agregar',
      'Celorio',
      '2 piezas',
      '1 pieza',
      '0 piezas',
      'aria-label="Editar Celorio"',
      'aria-label="Eliminar Lenin"',
    ]) {
      expect(html).toContain(t);
    }
    expect(html).not.toContain(' style=');
  });
  test('empty list', () => {
    expect(render({ brands: [] })).toContain('Todavía no hay marcas. Agrega la primera arriba.');
    expect(render({ brands: [], loaded: false })).not.toContain('Todavía no hay marcas');
  });
  test('partsLabel singular and plural', () => {
    expect(partsLabel(1)).toBe('1 pieza');
    expect(partsLabel(0)).toBe('0 piezas');
    expect(partsLabel(12)).toBe('12 piezas');
  });
});

describe('CA-5: actions and messages', () => {
  test('a brand with parts shows why it cannot be deleted instead of the button', () => {
    const html = render();
    expect(html).not.toContain('aria-label="Eliminar Celorio"');
    expect(html).toContain('No se puede eliminar: tiene 2 piezas.');
    expect(html).toContain('No se puede eliminar: tiene 1 pieza.');
  });
  test('edit mode: field with Guardar and Cancelar', () => {
    const html = render({ row: { id: brands[1]?.id as string, mode: 'edit' }, editName: 'Lenín' });
    expect(html).toContain('value="Lenín"');
    expect(html).toContain('Guardar');
    expect(html).toContain('Cancelar');
  });
  test('confirm mode asks in the row', () => {
    const html = render({ row: { id: brands[1]?.id as string, mode: 'confirm' } });
    expect(html).toContain('¿Eliminar la marca Lenin?');
    expect(html).toContain('Sí, eliminar');
  });
  test('messages', () => {
    expect(saveMessage({ kind: 'duplicate', brand: { id: 'x', name: 'Lenin' } })).toBe(
      'Ya existe la marca «Lenin».',
    );
    expect(saveMessage({ kind: 'invalid' })).toBe(MSG_INVALID);
    expect(saveMessage({ kind: 'error' })).toBe(MSG_ERROR);
    expect(saveMessage({ kind: 'ok', brand: { id: 'x', name: 'y' } })).toBeNull();
    expect(duplicateMessage('A')).toBe('Ya existe la marca «A».');
    expect(inUseMessage(3)).toBe('No se puede eliminar: tiene 3 piezas.');
    const html = render({ createMessage: MSG_INVALID });
    expect(html).toContain('role="alert"');
    expect(html).toContain(MSG_INVALID);
  });
  test('names are rendered as text', () => {
    const html = render({
      brands: [
        { id: '00000000-0000-4000-8000-0000000000b9', name: '<script>x</script>', parts: 0 },
      ],
    });
    expect(html).toContain('&lt;script&gt;x&lt;/script&gt;');
    expect(html).not.toContain('<script>');
  });
});

describe('spec 022 CA-10: Marcas on design system v1', () => {
  test('one list card with the new-brand strip on top; icon buttons for edit and delete', () => {
    const html = render();
    expect(html.match(/<section class="panel-list" aria-label="Marcas">/g)).toHaveLength(1);
    expect(html).toContain('<form class="panel-list-add">');
    expect(html.indexOf('panel-list-add')).toBeLessThan(html.indexOf('<ul class="panel-rows">'));
    expect(html.match(/<li class="panel-row">/g)).toHaveLength(3);
    expect(html).toContain('class="icon-btn" aria-label="Editar Celorio"');
    expect(html).toContain('class="icon-btn icon-btn-danger" aria-label="Eliminar Lenin"');
  });
  test('CA-10: counts in "piezas" in the row meta, brand names as row titles, add button with icon', () => {
    const html = render();
    expect(html).toContain('<span class="panel-row-title">Celorio</span>');
    expect(html).toContain('<span class="panel-row-meta">2 piezas</span>');
    expect(html).toContain('<span class="panel-row-meta">1 pieza</span>');
    expect(html).toContain('<span class="panel-row-meta">0 piezas</span>');
    expect(html).toMatch(
      /<button type="submit" class="btn btn-primary"><svg[^>]*>.*<\/svg>Agregar<\/button>/,
    );
    expect(html).toContain('<div class="panel-head">');
    expect(html).not.toContain('refacciones');
  });
});
