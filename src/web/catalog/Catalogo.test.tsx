import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { CatalogPartsResult } from '../api/catalog';
import {
  CatalogoView,
  countLabel,
  emptyTexts,
  headingFor,
  MSG_ERROR_BODY,
  MSG_ERROR_TITLE,
  MSG_RATE_BODY,
  MSG_RATE_TITLE,
  partHref,
} from './Catalogo';
import {
  buildUrl,
  type CatalogState,
  createCatalog,
  parseUrl,
  SEARCH_DEBOUNCE_MS,
  type UrlFilters,
} from './catalogState';

// Spec 009: CA-9 (screen and URL), CA-10 (empty, error and 429 messages).
// The state is driven with a fake clock and fake fetch; the view is checked as markup.
const B1 = '00000000-0000-4000-8000-0000000000b1';
const B2 = '00000000-0000-4000-8000-0000000000b2';
const part = (n: number, name = `Pieza ${n}`) => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  name,
  brandName: 'Celorio',
  sellCents: 185000,
});
const listOf = (parts: ReturnType<typeof part>[], page = 1, pages = 1, total = parts.length) => ({
  kind: 'ok' as const,
  list: { parts, total, page, pages },
});

type Call = { q?: string; brandId?: string; page?: number };
type Pending = { call: Call; resolve: (r: CatalogPartsResult) => void };

function setup(search = '') {
  const calls: Pending[] = [];
  const urls: { filters: UrlFilters; mode: string }[] = [];
  let timers: { fn: () => void; ms: number; id: number }[] = [];
  let nextId = 1;
  let popListener: (() => void) | null = null;
  const loc = { search };
  const catalog = createCatalog({
    fetchParts: (call = {}) =>
      new Promise<CatalogPartsResult>((resolve) => {
        calls.push({ call, resolve });
      }),
    fetchBrands: async () => ({
      kind: 'ok' as const,
      brands: [
        { id: B1, name: 'Celorio' },
        { id: B2, name: 'Lenin' },
      ],
    }),
    readSearch: () => loc.search,
    writeUrl: (filters, mode) => urls.push({ filters, mode }),
    onPopState: (fn) => {
      popListener = fn;
      return () => {
        popListener = null;
      };
    },
    setTimer: (fn, ms) => {
      const id = nextId++;
      timers.push({ fn, ms, id });
      return id;
    },
    clearTimer: (id) => {
      timers = timers.filter((t) => t.id !== id);
    },
  });
  return {
    catalog,
    calls,
    urls,
    pendingTimers: () => timers,
    fire() {
      const t = timers.shift();
      t?.fn();
    },
    state: () => catalog.getState(),
    /** The browser went back to a URL with this query string. */
    back(to: string) {
      loc.search = to;
      popListener?.();
    },
    listening: () => popListener !== null,
  };
}
const tick = () => new Promise((r) => setTimeout(r, 0));
const html = (s: CatalogState) => renderToStaticMarkup(<CatalogoView state={s} />);

describe('CA-9: searching', () => {
  test('typing waits 350 ms; Enter goes at once; one request per pause', async () => {
    const t = setup();
    t.catalog.start();
    t.calls[0]?.resolve(listOf([part(1)]));
    await tick();
    t.catalog.setText('rod');
    t.catalog.setText('rodillo');
    expect(t.pendingTimers()).toHaveLength(1);
    expect(t.pendingTimers()[0]?.ms).toBe(SEARCH_DEBOUNCE_MS);
    expect(t.calls).toHaveLength(1);
    t.fire();
    expect(t.calls).toHaveLength(2);
    expect(t.calls[1]?.call).toEqual({ q: 'rodillo' });
    t.catalog.setText('  masa  ');
    t.catalog.submit();
    expect(t.pendingTimers()).toHaveLength(0);
    expect(t.calls[2]?.call).toEqual({ q: 'masa' });
  });

  test('brand chip filters, "Todas" clears it; q and brand combine', async () => {
    const t = setup();
    t.catalog.start();
    t.calls[0]?.resolve(listOf([part(1)]));
    await tick();
    expect(t.state().brands).toHaveLength(2);
    t.catalog.pickBrand(B2);
    expect(t.calls[1]?.call).toEqual({ brandId: B2 });
    t.catalog.setText('gas');
    t.fire();
    expect(t.calls[2]?.call).toEqual({ q: 'gas', brandId: B2 });
    t.catalog.pickBrand(null);
    expect(t.calls[3]?.call).toEqual({ q: 'gas' });
    const markup = html(t.state());
    expect(markup).toContain('role="group" aria-label="Marca"');
    expect(markup).toMatch(/aria-pressed="true"[^>]*>Todas</);
    expect(markup).toMatch(/aria-pressed="false"[^>]*>Lenin</);
  });

  test('Borrar empties the field and searches without q; shows only with text', () => {
    const t = setup();
    expect(html(t.state())).not.toContain('Borrar');
    t.catalog.setText('rodillo');
    expect(html(t.state())).toContain('Borrar');
    t.catalog.clear();
    expect(t.state().text).toBe('');
    expect(t.calls.at(-1)?.call).toEqual({});
    expect(t.urls.at(-1)).toEqual({ filters: { q: '', brandId: null }, mode: 'replace' });
  });

  test('Ver más appends the next page and asks for page 2', async () => {
    const t = setup('?q=masa');
    t.catalog.start();
    t.calls[0]?.resolve(listOf([part(1), part(2)], 1, 2, 3));
    await tick();
    expect(html(t.state())).toContain('Ver más');
    t.catalog.more();
    expect(t.calls[1]?.call).toEqual({ q: 'masa', page: 2 });
    t.calls[1]?.resolve(listOf([part(3)], 2, 2, 3));
    await tick();
    expect(t.state().parts.map((p) => p.name)).toEqual(['Pieza 1', 'Pieza 2', 'Pieza 3']);
    expect(html(t.state())).not.toContain('Ver más');
  });

  test('back and forward reload the search in the URL; stop() stops listening', () => {
    const t = setup('?q=masa');
    t.catalog.start();
    t.catalog.pickBrand(B1);
    t.back(`?q=gas&marca=${B2}`);
    expect(t.state().text).toBe('gas');
    expect(t.state().brandId).toBe(B2);
    expect(t.calls.at(-1)?.call).toEqual({ q: 'gas', brandId: B2 });
    t.catalog.stop();
    expect(t.listening()).toBe(false);
  });

  test('a stale answer never overwrites a newer one', async () => {
    const t = setup();
    t.catalog.start();
    t.catalog.setText('uno');
    t.fire();
    t.catalog.setText('dos');
    t.fire();
    // The newer answer arrives first, then the older one.
    t.calls[2]?.resolve(listOf([part(2, 'Dos')]));
    await tick();
    t.calls[1]?.resolve(listOf([part(1, 'Uno')]));
    t.calls[0]?.resolve(listOf([part(9, 'Inicial')]));
    await tick();
    expect(t.state().parts.map((p) => p.name)).toEqual(['Dos']);
    expect(t.state().q).toBe('dos');
  });
});

describe('CA-9: URL', () => {
  test('reads q and marca at load and uses them for the first search', () => {
    const t = setup(`?q=rodillo%20masa&marca=${B1}`);
    t.catalog.start();
    expect(t.state().text).toBe('rodillo masa');
    expect(t.calls[0]?.call).toEqual({ q: 'rodillo masa', brandId: B1 });
  });

  test('ignores a marca that is not a UUID', () => {
    expect(parseUrl('?marca=1%27%20OR%201=1')).toEqual({ q: '', brandId: null });
    const t = setup('?marca=zzz');
    t.catalog.start();
    expect(t.calls[0]?.call).toEqual({});
  });

  test('writes the URL: replace while typing, push on a chip change', () => {
    const t = setup();
    t.catalog.setText('gas');
    t.fire();
    expect(t.urls.at(-1)).toEqual({ filters: { q: 'gas', brandId: null }, mode: 'replace' });
    t.catalog.pickBrand(B1);
    expect(t.urls.at(-1)).toEqual({ filters: { q: 'gas', brandId: B1 }, mode: 'push' });
  });

  test('buildUrl', () => {
    expect(buildUrl('/', { q: '', brandId: null })).toBe('/');
    expect(buildUrl('/', { q: 'a b', brandId: B1 })).toBe(`/?q=a+b&marca=${B1}`);
  });
});

describe('screen texts', () => {
  const base = setup().state();
  const ok = (over: Partial<CatalogState>): CatalogState => ({
    ...base,
    loaded: true,
    status: 'ok',
    ...over,
  });

  test('heading and count, singular and plural', () => {
    expect(headingFor('')).toBe('Todas las piezas');
    expect(headingFor('gas')).toBe('Resultados para “gas”');
    expect(countLabel(1)).toBe('1 pieza');
    expect(countLabel(0)).toBe('0 piezas');
    expect(countLabel(25)).toBe('25 piezas');
    const one = html(ok({ parts: [part(1)], total: 1 }));
    expect(one).toContain('1 pieza<');
    expect(one).toContain('<h1');
    expect(one).toContain('$1,850.00');
    expect(html(ok({ parts: [part(1), part(2)], total: 2 }))).toContain('2 piezas<');
  });

  test('page frame: label, link to the panel, one h1, strip, no inline styles', () => {
    const markup = html(ok({ parts: [part(1)], total: 1 }));
    expect(markup).toContain('Buscar pieza por nombre');
    expect(markup).toContain('href="/admin"');
    expect(markup.match(/<h1/g)).toHaveLength(1);
    expect(markup).toContain('pub-cloth');
    expect(markup).not.toContain(' style=');
  });

  test('CA-10: three empty texts with role status', () => {
    const q = html(ok({ q: 'zzz' }));
    expect(q).toContain('No hay piezas con “zzz”.');
    expect(q).toContain('Prueba con otro nombre o quita el filtro de marca.');
    expect(q).toContain('role="status"');
    expect(html(ok({ brandId: B1 }))).toContain('No hay piezas de esta marca.');
    expect(html(ok({}))).toContain('Todavía no hay piezas publicadas.');
    expect(emptyTexts('', null)[0]).toBe('Todavía no hay piezas publicadas.');
  });

  test('CA-10: network or server error shows an alert with Reintentar', async () => {
    const t = setup();
    t.catalog.start();
    t.calls[0]?.resolve({ kind: 'error' });
    await tick();
    const markup = html(t.state());
    expect(markup).toContain('role="alert"');
    expect(markup).toContain(MSG_ERROR_TITLE);
    expect(markup).toContain(MSG_ERROR_BODY);
    expect(markup).toContain('Reintentar');
    expect(markup).not.toContain('No hay piezas');
    t.catalog.retry();
    expect(t.calls[1]?.call).toEqual({});
    t.calls[1]?.resolve(listOf([part(1)]));
    await tick();
    expect(html(t.state())).not.toContain('role="alert"');
  });

  test('CA-10: 429 shows its own text', async () => {
    const t = setup();
    t.catalog.start();
    t.calls[0]?.resolve({ kind: 'rate_limited' });
    await tick();
    const markup = html(t.state());
    expect(markup).toContain('role="alert"');
    expect(markup).toContain(MSG_RATE_TITLE);
    expect(markup).toContain(MSG_RATE_BODY);
    expect(markup).not.toContain(MSG_ERROR_TITLE);
  });

  test('loading keeps the previous results and says Buscando… in a polite live area', () => {
    const markup = html(ok({ status: 'loading', parts: [part(1)], total: 1 }));
    expect(markup).toContain('aria-live="polite"');
    expect(markup).toContain('Buscando…');
    expect(markup).toContain('Pieza 1');
  });

  test('CA-9 / S-05: names are text, never HTML', () => {
    const markup = html(
      ok({
        parts: [part(1, '<b>x</b>')],
        total: 1,
        q: '<i>q</i>',
        brands: [{ id: B1, name: '<u>m</u>' }],
      }),
    );
    expect(markup).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(markup).toContain('&lt;u&gt;m&lt;/u&gt;');
    expect(markup).toContain('&lt;i&gt;q&lt;/i&gt;');
    expect(markup).not.toContain('<b>x</b>');
    expect(markup).not.toContain('<u>');
  });
});

describe('spec 010 CA-5: results link to the product page', () => {
  test('each row is one link to /pieza/<id>', () => {
    const state = createCatalog({ readSearch: () => '' }).getState();
    const markup = renderToStaticMarkup(
      <CatalogoView state={{ ...state, parts: [part(1)], total: 1, loaded: true, status: 'ok' }} />,
    );
    expect(markup).toContain(`<a class="pub-row-link" href="/pieza/${part(1).id}">`);
    expect(partHref('a/b')).toBe('/pieza/a%2Fb');
  });
});
