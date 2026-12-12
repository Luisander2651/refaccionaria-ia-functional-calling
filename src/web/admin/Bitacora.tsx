import { useEffect, useRef, useState } from 'react';
import type {
  AuditEntry,
  AuditKind,
  AuditOrigin,
  AuditQuery,
  AuditValue,
} from '../../../shared/audit';
import type { SessionInfo } from '../../../shared/auth';
import { fetchAudit } from '../api/audit';
import { logout, me } from '../api/auth';
import { capitalizeFirst } from '../format';
import './bitacora.css';
import { AdminShell } from './AdminHome';
import { navigate } from './navigate';

export type Period = '30d' | '7d' | 'year' | 'all';

export type Filters = {
  q: string;
  kind: AuditKind | '';
  origin: AuditOrigin | '';
  period: Period;
};

export const DEFAULT_FILTERS: Filters = { q: '', kind: '', origin: '', period: '30d' };

const KIND_LABELS: Record<AuditKind, string> = {
  price: 'Precio',
  create: 'Alta',
  edit: 'Edición',
  deactivate: 'Desactivación',
  reactivate: 'Reactivación',
};
const KIND_ORDER: AuditKind[] = ['price', 'create', 'edit', 'deactivate', 'reactivate'];

const ORIGIN_LABELS: Record<AuditOrigin, string> = {
  manual: 'Manual',
  proposal: 'Propuesta de Claude',
};

const PERIOD_LABELS: Record<Period, string> = {
  '30d': 'Últimos 30 días',
  '7d': 'Últimos 7 días',
  year: 'Este año',
  all: 'Todo',
};
const PERIOD_ORDER: Period[] = ['30d', '7d', 'year', 'all'];

export const MONTHS = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

const FIELD_LABELS: Record<keyof AuditValue, string> = {
  name: 'Nombre',
  brand: 'Marca',
  buy_cents: 'Compra',
  margin_bp: 'Margen',
  sell_cents: 'Venta',
  active: 'Estado',
};
const FIELD_ORDER: (keyof AuditValue)[] = [
  'name',
  'brand',
  'buy_cents',
  'margin_bp',
  'sell_cents',
  'active',
];

/** 185000 -> "$1,850.00". */
export function formatMoney(cents: number): string {
  return `$${(cents / 100).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/** Hundredths of a percent: 3550 -> "35.5 %", 3500 -> "35 %". */
export function formatMargin(bp: number): string {
  return `${Number((bp / 100).toFixed(2))} %`;
}

/** ISO instant -> "28 nov 2026, 12:41" in the browser's local time. */
export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${hh}:${mm}`;
}

const MONTHS_FULL = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

/** ISO instant -> "12:41" in the browser's local time. */
export function formatTime(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Local calendar day of an instant, as a comparable key ("2026-12-08"). */
function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Heading of a local day, relative to `now`: "Hoy, 8 de diciembre", "Ayer, 7 de diciembre",
 * "25 de noviembre", and with the year when it is not the current one: "25 de noviembre de 2025".
 */
export function dayLabel(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  const text = `${d.getDate()} de ${MONTHS_FULL[d.getMonth()]}`;
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (dayKey(d) === dayKey(now)) return `Hoy, ${text}`;
  if (dayKey(d) === dayKey(yesterday)) return `Ayer, ${text}`;
  return d.getFullYear() === now.getFullYear() ? text : `${text} de ${d.getFullYear()}`;
}

export type DayGroup = { key: string; label: string; entries: AuditEntry[] };

/** Groups entries (already newest first) by local day, keeping their order. */
export function groupByDay(entries: AuditEntry[], now: Date = new Date()): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const e of entries) {
    const key = dayKey(new Date(e.at));
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.entries.push(e);
    else groups.push({ key, label: dayLabel(e.at, now), entries: [e] });
  }
  return groups;
}

function formatField(key: keyof AuditValue, value: AuditValue[keyof AuditValue]): string {
  if (value === undefined) return '—';
  switch (key) {
    case 'buy_cents':
    case 'sell_cents':
      return formatMoney(value as number);
    case 'margin_bp':
      return formatMargin(value as number);
    case 'active':
      return value ? 'Activa' : 'Desactivada';
    default:
      return String(value);
  }
}

/** The `since` of a period, computed from the browser clock. */
export function sinceFor(period: Period, now: Date = new Date()): string | undefined {
  const day = 24 * 60 * 60 * 1000;
  if (period === '30d') return new Date(now.getTime() - 30 * day).toISOString();
  if (period === '7d') return new Date(now.getTime() - 7 * day).toISOString();
  if (period === 'year') return new Date(now.getFullYear(), 0, 1).toISOString();
  return undefined;
}

export function queryFor(filters: Filters, now: Date = new Date()): AuditQuery {
  const q = filters.q.trim();
  return {
    ...(q ? { q } : {}),
    ...(filters.kind ? { kind: filters.kind } : {}),
    ...(filters.origin ? { origin: filters.origin } : {}),
    ...(sinceFor(filters.period, now) ? { since: sinceFor(filters.period, now) } : {}),
  };
}

/**
 * Whether anything narrows the list. The default period (30 days) does: "Todavía no hay cambios
 * registrados" is only true with "Todo" and nothing else set.
 */
function hasActiveFilters(f: Filters): boolean {
  return f.q.trim() !== '' || f.kind !== '' || f.origin !== '' || f.period !== 'all';
}

/** Badge colour per kind, as in the design: price blue, create and reactivate green, deactivate red. */
const KIND_BADGES: Record<AuditKind, string> = {
  price: 'badge badge-info',
  create: 'badge badge-success',
  edit: 'badge',
  deactivate: 'badge badge-danger',
  reactivate: 'badge badge-success',
};

function Values({ entry }: { entry: AuditEntry }) {
  const keys = FIELD_ORDER.filter((k) => entry.newValue[k] !== undefined);
  return (
    <dl className="bitacora-values">
      {keys.map((k) => {
        const before = entry.oldValue?.[k];
        const after = entry.newValue[k];
        const changed = entry.kind === 'price' && before !== after;
        const text = (
          <>
            {entry.oldValue === null ? '—' : formatField(k, before)} → {formatField(k, after)}
          </>
        );
        return (
          <div key={k} className="bitacora-value">
            <dt>{FIELD_LABELS[k]}</dt>
            <dd>{changed ? <strong>{text}</strong> : text}</dd>
          </div>
        );
      })}
    </dl>
  );
}

/**
 * One audit entry. In the day-grouped list only the time shows; elsewhere (the part form) the
 * whole date does, because there is no day heading above it.
 */
export function Entry({ entry, timeOnly = false }: { entry: AuditEntry; timeOnly?: boolean }) {
  return (
    <li className="panel-row">
      <span className="bitacora-time">
        {timeOnly ? formatTime(entry.at) : formatDateTime(entry.at)}
      </span>
      <div className="bitacora-what">
        <div className="bitacora-title">
          <span className={KIND_BADGES[entry.kind]}>{KIND_LABELS[entry.kind]}</span>
          <span className="panel-row-title">{entry.partName}</span>
        </div>
        <Values entry={entry} />
        <p className="bitacora-by">
          {entry.adminEmail} · {ORIGIN_LABELS[entry.origin]}
        </p>
        {entry.originText ? (
          <p className="bitacora-origin-text">{capitalizeFirst(entry.originText)}</p>
        ) : null}
      </div>
    </li>
  );
}

export type BitacoraViewProps = {
  filters: Filters;
  onFiltersChange?: (next: Filters) => void;
  entries: AuditEntry[];
  nextBefore: number | null;
  loading?: boolean;
  error?: boolean;
  onLoadMore?: () => void;
  /** Clock for the day headings; injectable so tests are deterministic. */
  now?: Date;
};

/** The content of the screen, without data fetching (tested with renderToStaticMarkup). */
export function BitacoraView({
  filters,
  onFiltersChange,
  entries,
  nextBefore,
  loading = false,
  error = false,
  onLoadMore,
  now = new Date(),
}: BitacoraViewProps) {
  const set = (patch: Partial<Filters>) => onFiltersChange?.({ ...filters, ...patch });
  return (
    <>
      <div className="panel-head">
        <div className="panel-head-text">
          <h1>Bitácora de cambios</h1>
          <p className="panel-lead">
            Cada cambio de precio, alta, edición, desactivación y reactivación, con quién, cuándo y
            de dónde salió.
          </p>
        </div>
      </div>
      <section className="panel-card" aria-label="Filtros">
        <div className="panel-fields">
          <div className="panel-field panel-field-wide">
            <label htmlFor="bitacora-q">Buscar</label>
            <input
              id="bitacora-q"
              type="search"
              maxLength={100}
              value={filters.q}
              onChange={(e) => set({ q: e.target.value })}
            />
          </div>
          <div className="panel-field">
            <label htmlFor="bitacora-kind">Tipo de cambio</label>
            <select
              id="bitacora-kind"
              value={filters.kind}
              onChange={(e) => set({ kind: e.target.value as Filters['kind'] })}
            >
              <option value="">Todos</option>
              {KIND_ORDER.map((k) => (
                <option key={k} value={k}>
                  {KIND_LABELS[k]}
                </option>
              ))}
            </select>
          </div>
          <div className="panel-field">
            <label htmlFor="bitacora-origin">Origen</label>
            <select
              id="bitacora-origin"
              value={filters.origin}
              onChange={(e) => set({ origin: e.target.value as Filters['origin'] })}
            >
              <option value="">Todos</option>
              <option value="manual">Manual</option>
              <option value="proposal">Propuesta de Claude</option>
            </select>
          </div>
          <div className="panel-field">
            <label htmlFor="bitacora-period">Periodo</label>
            <select
              id="bitacora-period"
              value={filters.period}
              onChange={(e) => set({ period: e.target.value as Period })}
            >
              {PERIOD_ORDER.map((p) => (
                <option key={p} value={p}>
                  {PERIOD_LABELS[p]}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>
      {error ? (
        <p role="alert" className="panel-error">
          No se pudo cargar la bitácora. Intenta de nuevo.
        </p>
      ) : null}
      {entries.length > 0 ? (
        <section className="panel-list" aria-label="Registros">
          {groupByDay(entries, now).map((g) => (
            <div key={g.key} className="bitacora-day">
              <h2 className="bitacora-day-title">{g.label}</h2>
              <ul className="panel-rows">
                {g.entries.map((e) => (
                  <Entry key={e.id} entry={e} timeOnly />
                ))}
              </ul>
            </div>
          ))}
        </section>
      ) : loading || error ? null : (
        <p className="panel-list panel-empty">
          {hasActiveFilters(filters)
            ? 'No hay cambios con estos filtros.'
            : 'Todavía no hay cambios registrados.'}
        </p>
      )}
      {nextBefore !== null ? (
        <button
          type="button"
          className="btn btn-secondary bitacora-more"
          disabled={loading}
          onClick={onLoadMore}
        >
          Cargar más
        </button>
      ) : null}
    </>
  );
}

export function Bitacora() {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [applied, setApplied] = useState<Filters>(DEFAULT_FILTERS);
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [nextBefore, setNextBefore] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const request = useRef(0);

  useEffect(() => {
    let alive = true;
    me().then((s) => {
      if (!alive) return;
      if (s) setSession(s);
      else navigate('/admin/login');
    });
    return () => {
      alive = false;
    };
  }, []);

  // The search text waits a moment so each keystroke is not a request.
  useEffect(() => {
    const t = setTimeout(() => setApplied(filters), 300);
    return () => clearTimeout(t);
  }, [filters]);

  async function load(before?: number) {
    const id = ++request.current;
    setLoading(true);
    setError(false);
    const result = await fetchAudit({ ...queryFor(applied), ...(before ? { before } : {}) });
    if (id !== request.current) return; // a newer request replaced this one
    setLoading(false);
    if (result.kind === 'unauthorized') {
      navigate('/admin/login');
    } else if (result.kind === 'error') {
      setError(true);
    } else {
      setEntries((prev) => (before ? [...prev, ...result.page.entries] : result.page.entries));
      setNextBefore(result.page.nextBefore);
    }
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: reload only when the session or the applied filters change
  useEffect(() => {
    if (session) load();
  }, [session, applied]);

  async function onLogout() {
    await logout();
    navigate('/admin/login');
  }

  if (!session) return <p className="admin-loading">Cargando…</p>;
  return (
    <AdminShell email={session.email} onLogout={onLogout} current="bitacora">
      <BitacoraView
        filters={filters}
        onFiltersChange={setFilters}
        entries={entries}
        nextBefore={nextBefore}
        loading={loading}
        error={error}
        onLoadMore={() => nextBefore !== null && load(nextBefore)}
      />
    </AdminShell>
  );
}
