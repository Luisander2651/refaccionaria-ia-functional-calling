import type { PublicBrand } from '../../../shared/catalog';
import type { PublicPart } from '../../../shared/parts';
import {
  type CatalogBrandsResult,
  type CatalogPartsResult,
  fetchCatalogBrands,
  fetchCatalogParts,
} from '../api/catalog';

/**
 * State of the public "Consulta de precios" screen (spec 009), kept outside React so the rules
 * (debounce, stale answers, paging, URL sync) are plain code that tests can drive with a fake
 * clock. The component only subscribes to it.
 */

export const SEARCH_DEBOUNCE_MS = 350;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CatalogStatus = 'loading' | 'ok' | 'error' | 'rate_limited';

export type CatalogState = {
  /** What is typed in the field (not yet applied while the debounce waits). */
  text: string;
  /** The search the shown results belong to: heading and empty texts read these. */
  q: string;
  brandId: string | null;
  brands: PublicBrand[];
  parts: PublicPart[];
  total: number;
  page: number;
  pages: number;
  status: CatalogStatus;
  /** At least one answer has arrived (so "no results" is not shown before it). */
  loaded: boolean;
};

export type UrlFilters = { q: string; brandId: string | null };

/** `?q=...&marca=<uuid>` → filters; a `marca` that is not a UUID is ignored. */
export function parseUrl(search: string): UrlFilters {
  const params = new URLSearchParams(search);
  const q = (params.get('q') ?? '').trim().slice(0, 100);
  const marca = params.get('marca');
  return { q, brandId: marca && UUID.test(marca) ? marca : null };
}

export function buildUrl(pathname: string, { q, brandId }: UrlFilters): string {
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (brandId) params.set('marca', brandId);
  const qs = params.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

export type CatalogDeps = {
  fetchParts: typeof fetchCatalogParts;
  fetchBrands: () => Promise<CatalogBrandsResult>;
  readSearch: () => string;
  writeUrl: (filters: UrlFilters, mode: 'replace' | 'push') => void;
  /** Back and forward buttons: calls n after the URL changed; returns the unsubscribe. */
  onPopState: (fn: () => void) => () => void;
  setTimer: (fn: () => void, ms: number) => unknown;
  clearTimer: (id: unknown) => void;
};

const browserDeps: CatalogDeps = {
  fetchParts: fetchCatalogParts,
  fetchBrands: fetchCatalogBrands,
  readSearch: () => window.location.search,
  writeUrl: (filters, mode) => {
    const url = buildUrl(window.location.pathname, filters);
    if (mode === 'push') window.history.pushState(null, '', url);
    else window.history.replaceState(null, '', url);
  },
  onPopState: (fn) => {
    window.addEventListener('popstate', fn);
    return () => window.removeEventListener('popstate', fn);
  },
  setTimer: (fn, ms) => setTimeout(fn, ms),
  clearTimer: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
};

export function createCatalog(overrides: Partial<CatalogDeps> = {}) {
  const deps = { ...browserDeps, ...overrides };
  const initial = parseUrl(deps.readSearch());
  let state: CatalogState = {
    text: initial.q,
    q: initial.q,
    brandId: initial.brandId,
    brands: [],
    parts: [],
    total: 0,
    page: 1,
    pages: 1,
    status: 'loading',
    loaded: false,
  };
  const listeners = new Set<() => void>();
  let timer: unknown = null;
  let seq = 0;
  let retry: () => void = () => {};
  let unlisten: () => void = () => {};

  function set(patch: Partial<CatalogState>) {
    state = { ...state, ...patch };
    for (const l of listeners) l();
  }

  function cancelTimer() {
    if (timer !== null) deps.clearTimer(timer);
    timer = null;
  }

  /** Asks the server; only the newest request may change the screen. */
  async function load(filters: UrlFilters, page: number) {
    const id = ++seq;
    set({ status: 'loading' });
    const result: CatalogPartsResult = await deps.fetchParts({
      ...(filters.q ? { q: filters.q } : {}),
      ...(filters.brandId ? { brandId: filters.brandId } : {}),
      ...(page > 1 ? { page } : {}),
    });
    if (id !== seq) return;
    retry = () => void load(filters, page);
    if (result.kind === 'ok') {
      const { list } = result;
      set({
        q: filters.q,
        brandId: filters.brandId,
        parts: page > 1 ? [...state.parts, ...list.parts] : list.parts,
        total: list.total,
        page: list.page,
        pages: list.pages,
        status: 'ok',
        loaded: true,
      });
    } else {
      set({ status: result.kind, loaded: true });
    }
  }

  /** Applies the typed text now: new search from page 1, URL updated in place. */
  function apply(mode: 'replace' | 'push') {
    cancelTimer();
    const filters = { q: state.text.trim(), brandId: state.brandId };
    deps.writeUrl(filters, mode);
    void load(filters, 1);
  }

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** First load: the parts of the URL's search and the brand chips. */
    start() {
      unlisten();
      unlisten = deps.onPopState(() => {
        cancelTimer();
        const filters = parseUrl(deps.readSearch());
        set({ text: filters.q, brandId: filters.brandId });
        void load(filters, 1);
      });
      void load({ q: state.q, brandId: state.brandId }, 1);
      void deps.fetchBrands().then((r) => {
        if (r.kind === 'ok') set({ brands: r.brands });
      });
    },
    stop() {
      cancelTimer();
      unlisten();
      unlisten = () => {};
    },
    /** Typing: waits for a pause. */
    setText(text: string) {
      set({ text });
      cancelTimer();
      timer = deps.setTimer(() => apply('replace'), SEARCH_DEBOUNCE_MS);
    },
    /** Enter: at once. */
    submit: () => apply('replace'),
    clear() {
      set({ text: '' });
      apply('replace');
    },
    pickBrand(brandId: string | null) {
      set({ brandId });
      apply('push');
    },
    more() {
      if (state.status === 'loading' || state.page >= state.pages) return;
      void load({ q: state.q, brandId: state.brandId }, state.page + 1);
    },
    retry: () => retry(),
  };
}

export type Catalog = ReturnType<typeof createCatalog>;
