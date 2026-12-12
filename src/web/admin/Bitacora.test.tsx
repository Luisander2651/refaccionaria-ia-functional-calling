import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { AuditEntry } from '../../../shared/audit';
import {
  BitacoraView,
  type BitacoraViewProps,
  DEFAULT_FILTERS,
  dayLabel,
  Entry,
  formatDateTime,
  formatMargin,
  formatMoney,
  groupByDay,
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

// Fixed clock: Tuesday 8 December 2026, local time.
const NOW = new Date(2026, 11, 8, 15, 0);
const local = (y: number, m: number, d: number, h = 12, min = 41) =>
  new Date(y, m - 1, d, h, min).toISOString();

function render(props: Partial<BitacoraViewProps> = {}) {
  return renderToStaticMarkup(
    <BitacoraView filters={DEFAULT_FILTERS} entries={[]} nextBefore={null} now={NOW} {...props} />,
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

describe('spec 022 CA-9: days', () => {
  test('dayLabel: today, yesterday, older this year, other year', () => {
    expect(dayLabel(local(2026, 12, 8, 0, 5), NOW)).toBe('Hoy, 8 de diciembre');
    expect(dayLabel(local(2026, 12, 7, 23, 59), NOW)).toBe('Ayer, 7 de diciembre');
    expect(dayLabel(local(2026, 11, 25), NOW)).toBe('25 de noviembre');
    expect(dayLabel(local(2025, 11, 25), NOW)).toBe('25 de noviembre de 2025');
    // Yesterday across a month boundary.
    expect(dayLabel(local(2026, 11, 30), new Date(2026, 11, 1, 9, 0))).toBe(
      'Ayer, 30 de noviembre',
    );
  });

  test('groupByDay keeps order and splits on the local day', () => {
    const e = (id: number, at: string): AuditEntry => ({ ...base, id, at });
    const groups = groupByDay(
      [
        e(1, local(2026, 12, 8, 13)),
        e(2, local(2026, 12, 8, 9)),
        e(3, local(2026, 12, 7, 18)),
        e(4, local(2025, 11, 25)),
      ],
      NOW,
    );
    expect(groups.map((g) => g.label)).toEqual([
      'Hoy, 8 de diciembre',
      'Ayer, 7 de diciembre',
      '25 de noviembre de 2025',
    ]);
    expect(groups.map((g) => g.entries.map((x) => x.id))).toEqual([[1, 2], [3], [4]]);
  });

  test('the view: one card, a day heading per group, time per entry, a badge per kind', () => {
    const e = (id: number, kind: AuditEntry['kind'], at: string): AuditEntry => ({
      ...base,
      id,
      kind,
      at,
    });
    const html = render({
      entries: [
        e(1, 'price', local(2026, 12, 8, 12, 41)),
        e(2, 'create', local(2026, 12, 8, 9, 5)),
        e(3, 'reactivate', local(2026, 12, 7)),
        e(4, 'deactivate', local(2026, 11, 25)),
        e(5, 'edit', local(2026, 11, 25)),
      ],
    });
    expect(html.match(/<section class="panel-list" aria-label="Registros">/g)).toHaveLength(1);
    expect(html.match(/<h2 class="bitacora-day-title">/g)).toHaveLength(3);
    expect(html).toContain('>Hoy, 8 de diciembre</h2>');
    expect(html).toContain('>Ayer, 7 de diciembre</h2>');
    expect(html).toContain('>25 de noviembre</h2>');
    expect(html.match(/<ul class="panel-rows">/g)).toHaveLength(3);
    expect(html).toContain('<span class="bitacora-time">12:41</span>');
    expect(html).toContain('<span class="bitacora-time">09:05</span>');
    expect(html).toContain('<span class="badge badge-info">Precio</span>');
    expect(html).toContain('<span class="badge badge-success">Alta</span>');
    expect(html).toContain('<span class="badge badge-success">Reactivación</span>');
    expect(html).toContain('<span class="badge badge-danger">Desactivación</span>');
    expect(html).toContain('<span class="badge">Edición</span>');
    expect(html).toContain('<div class="panel-head">');
    expect(html).toContain('class="panel-fields"');
  });

  test('Entry outside the day list keeps the full date (part form history)', () => {
    const html = renderToStaticMarkup(<Entry entry={base} />);
    expect(html).toContain('<span class="bitacora-time">');
    expect(html).toContain(formatDateTime(base.at));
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

  test('spec 028 CA-4: the origin text starts with a capital letter', () => {
    const html = render({
      entries: [{ ...base, origin: 'proposal', proposalId: 'x', originText: 'orden del admin' }],
    });
    expect(html).toContain('Orden del admin');
    expect(html).not.toContain('>orden del admin');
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
    expect(html).toContain('admin@example.com · Manual');
    expect(html).toContain('admin@example.com · Propuesta de Claude');
  });
});
