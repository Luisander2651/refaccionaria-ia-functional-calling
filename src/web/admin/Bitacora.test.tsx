import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { AuditEntry } from '../../../shared/audit';
import {
  BitacoraView,
  type BitacoraViewProps,
  DEFAULT_FILTERS,
  formatDateTime,
  formatMargin,
  formatMoney,
  queryFor,
  sinceFor,
} from './Bitacora';

const base: AuditEntry = {
  id: 1,
  at: '2026-11-28T18:41:00.000Z',
  adminEmail: 'admin@example.com',
  kind: 'price',
  partId: 'p1',
  partName: 'Rodillo',
  oldValue: { buy_cents: 100000, margin_bp: 3500, sell_cents: 135000 },
  newValue: { buy_cents: 120000, margin_bp: 3500, sell_cents: 185000 },
  origin: 'manual',
  proposalId: null,
  originText: null,
};

function render(props: Partial<BitacoraViewProps> = {}) {
  return renderToStaticMarkup(
    <BitacoraView filters={DEFAULT_FILTERS} entries={[]} nextBefore={null} {...props} />,
  );
}

describe('formatting', () => {
  test('CA-8: money, margin and local date-time', () => {
    expect(formatMoney(185000)).toBe('$1,850.00');
    expect(formatMoney(5)).toBe('$0.05');
    expect(formatMargin(3550)).toBe('35.5 %');
    expect(formatMargin(3500)).toBe('35 %');
    expect(formatDateTime(new Date(2026, 10, 28, 12, 41).toISOString())).toBe('28 nov 2026, 12:41');
  });

  test('CA-8: period -> since from the browser clock', () => {
    const now = new Date(2026, 11, 8, 10, 0);
    expect(sinceFor('all', now)).toBeUndefined();
    expect(sinceFor('7d', now)).toBe(new Date(now.getTime() - 7 * 86400000).toISOString());
    expect(sinceFor('30d', now)).toBe(new Date(now.getTime() - 30 * 86400000).toISOString());
    expect(sinceFor('year', now)).toBe(new Date(2026, 0, 1).toISOString());
    expect(queryFor({ q: ' rod ', kind: 'price', origin: '', period: 'all' }, now)).toEqual({
      q: 'rod',
      kind: 'price',
    });
  });
});

describe('BitacoraView', () => {
  test('CA-8: title, description and filters with their options', () => {
    const html = render();
    expect(html).toContain('Bitácora de cambios');
    expect(html).toContain(
      'Cada cambio de precio, alta, edición, desactivación y reactivación, con quién, cuándo y de dónde salió.',
    );
    for (const t of [
      'Buscar',
      'Tipo de cambio',
      'Origen',
      'Periodo',
      'Todos',
      'Precio',
      'Alta',
      'Edición',
      'Desactivación',
      'Reactivación',
      'Manual',
      'Propuesta de Claude',
      'Últimos 30 días',
      'Últimos 7 días',
      'Este año',
      'Todo',
    ]) {
      expect(html).toContain(t);
    }
    expect(html).toContain('<option value="30d" selected="">');
  });

  test('CA-8: a price entry shows buy, margin and sell; only changed ones in bold', () => {
    const html = render({ entries: [base] });
    expect(html).toContain('admin@example.com');
    expect(html).toContain('Rodillo');
    expect(html).toContain('Manual');
    expect(html).toContain('<strong>$1,000.00 → $1,200.00</strong>');
    expect(html).toContain('<strong>$1,350.00 → $1,850.00</strong>');
    expect(html).toContain('35 % → 35 %');
    expect(html).not.toContain('<strong>35 %');
  });

  test('CA-8: create shows the new values with "—" as old', () => {
    const html = render({
      entries: [
        {
          ...base,
          kind: 'create',
          oldValue: null,
          newValue: {
            name: 'Rodillo',
            brand: 'Acme',
            buy_cents: 100000,
            margin_bp: 3550,
            sell_cents: 135500,
          },
        },
      ],
    });
    expect(html).toContain('Alta');
    expect(html).toContain('— → Acme');
    expect(html).toContain('— → 35.5 %');
    expect(html).toContain('— → $1,355.00');
  });

  test('CA-8: deactivate and edit', () => {
    const d = render({
      entries: [
        { ...base, kind: 'deactivate', oldValue: { active: true }, newValue: { active: false } },
      ],
    });
    expect(d).toContain('Activa → Desactivada');
    const e = render({
      entries: [
        { ...base, kind: 'edit', oldValue: { name: 'Viejo' }, newValue: { name: 'Nuevo' } },
      ],
    });
    expect(e).toContain('Viejo → Nuevo');
  });

  test('CA-8: proposal origin shows its text below', () => {
    const html = render({
      entries: [{ ...base, origin: 'proposal', proposalId: 'x', originText: 'Nota del 3 de mayo' }],
    });
    expect(html).toContain('Propuesta de Claude');
    expect(html).toContain('Nota del 3 de mayo');
  });

  test('CA-8: part name and origin text are escaped', () => {
    const html = render({
      entries: [
        {
          ...base,
          partName: '<script>alert(1)</script>',
          origin: 'proposal',
          proposalId: 'x',
          originText: '<script>evil()</script>',
        },
      ],
    });
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&lt;script&gt;evil()&lt;/script&gt;');
    expect(html).not.toContain('<script>');
  });

  test('CA-8: "Cargar más" only while nextBefore is not null', () => {
    expect(render({ entries: [base], nextBefore: 1 })).toContain('Cargar más');
    expect(render({ entries: [base], nextBefore: null })).not.toContain('Cargar más');
  });

  test('CA-8: the two empty states', () => {
    // The default 30 days may hide older entries, so it counts as a filter.
    expect(render()).toContain('No hay cambios con estos filtros.');
    expect(render({ filters: { ...DEFAULT_FILTERS, period: 'all' } })).toContain(
      'Todavía no hay cambios registrados.',
    );
    const filtered = render({ filters: { ...DEFAULT_FILTERS, period: 'all', kind: 'price' } });
    expect(filtered).toContain('No hay cambios con estos filtros.');
    expect(filtered).not.toContain('Todavía no hay');
  });

  test('CA-8: no inline styles', () => {
    expect(render({ entries: [base], nextBefore: 1 })).not.toContain(' style=');
  });

  test('fix 002: filters in a white card; all entries in one list card, coloured by kind', () => {
    const html = render({
      entries: [
        base,
        { ...base, id: 2, kind: 'create', oldValue: null },
        {
          ...base,
          id: 3,
          kind: 'deactivate',
          oldValue: { active: true },
          newValue: { active: false },
        },
        { ...base, id: 4, kind: 'edit', origin: 'proposal', originText: 'x' },
      ],
    });
    expect(html).toContain('<section class="panel-card" aria-label="Filtros">');
    expect(html.match(/<section class="panel-list" aria-label="Registros">/g)).toHaveLength(1);
    expect(html.match(/<li class="panel-row">/g)).toHaveLength(4);
    expect(html).toContain('<span class="badge badge-info">Precio</span>');
    expect(html).toContain('<span class="badge badge-success">Alta</span>');
    expect(html).toContain('<span class="badge badge-danger">Desactivación</span>');
    expect(html).toContain('<span class="badge">Edición</span>');
    expect(html).toContain('<span class="badge">Manual</span>');
    expect(html).toContain('<span class="badge badge-warning">Propuesta de Claude</span>');
  });
});
