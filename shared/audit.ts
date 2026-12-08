import { z } from 'zod';

/**
 * Audit log contracts (spec 004, decision 029). Shared by the Worker (writing and reading)
 * and the web app ("Bitácora" screen).
 */

export const AuditKind = z.enum(['price', 'create', 'edit', 'deactivate', 'reactivate']);
export type AuditKind = z.infer<typeof AuditKind>;

export const AuditOrigin = z.enum(['manual', 'proposal']);
export type AuditOrigin = z.infer<typeof AuditOrigin>;

/** Longest origin text kept from a proposal (written by Claude: data, never HTML). */
export const AUDIT_ORIGIN_TEXT_MAX = 500;
/** Entries per page of `GET /api/admin/audit`. */
export const AUDIT_PAGE_SIZE = 50;
/** Longest search text. */
export const AUDIT_QUERY_MAX = 100;

const cents = z.number().int().min(0).max(1_000_000_000);

/**
 * Old or new value of an entry: only these keys. Prices in integer cents, margin in hundredths
 * of a percent (35.5 % → 3550), brand by name (decision 029).
 */
export const AuditValue = z
  .object({
    name: z.string().min(1).max(200),
    brand: z.string().min(1).max(200),
    buy_cents: cents,
    margin_bp: z.number().int().min(0).max(10_000_000),
    sell_cents: cents,
    active: z.boolean(),
  })
  .partial()
  .strict();
export type AuditValue = z.infer<typeof AuditValue>;

const PRICE_KEYS = ['buy_cents', 'margin_bp', 'sell_cents'] as const;
const CREATE_KEYS = ['name', 'brand', ...PRICE_KEYS] as const;

const has = (v: AuditValue | null, keys: readonly (keyof AuditValue)[]) =>
  v !== null && keys.every((k) => v[k] !== undefined);
const only = (v: AuditValue | null, keys: readonly (keyof AuditValue)[]) =>
  v !== null && Object.keys(v).every((k) => (keys as readonly string[]).includes(k));

/** Whether the old and new values fit the kind (the required keys of each kind). */
export function valuesFitKind(kind: AuditKind, old: AuditValue | null, next: AuditValue): boolean {
  switch (kind) {
    case 'price':
      return (
        has(old, PRICE_KEYS) &&
        has(next, PRICE_KEYS) &&
        only(old, PRICE_KEYS) &&
        only(next, PRICE_KEYS)
      );
    case 'create':
      return old === null && has(next, CREATE_KEYS) && only(next, CREATE_KEYS);
    case 'edit': {
      const keys = ['name', 'brand'] as const;
      return (
        old !== null &&
        only(old, keys) &&
        only(next, keys) &&
        Object.keys(next).length > 0 &&
        Object.keys(old).sort().join() === Object.keys(next).sort().join()
      );
    }
    case 'deactivate':
      return (
        old?.active === true &&
        next.active === false &&
        only(old, ['active']) &&
        only(next, ['active'])
      );
    case 'reactivate':
      return (
        old?.active === false &&
        next.active === true &&
        only(old, ['active']) &&
        only(next, ['active'])
      );
  }
}

/** What a calling spec (008, 014) passes to `auditStatement`. */
export const NewAuditEntry = z
  .object({
    at: z.iso.datetime(),
    adminId: z.string().min(1).max(100),
    adminEmail: z.email().max(254),
    kind: AuditKind,
    partId: z.uuid(),
    partName: z.string().min(1).max(200),
    oldValue: AuditValue.nullable(),
    newValue: AuditValue,
    origin: AuditOrigin,
    proposalId: z.string().min(1).max(100).nullable(),
    originText: z.string().max(AUDIT_ORIGIN_TEXT_MAX).nullable(),
  })
  .refine((e) => valuesFitKind(e.kind, e.oldValue, e.newValue), {
    message: 'values do not fit the kind',
  })
  .refine(
    (e) =>
      e.origin === 'proposal'
        ? e.proposalId !== null
        : e.proposalId === null && e.originText === null,
    { message: 'proposal origin needs a proposal id; manual has neither' },
  );
export type NewAuditEntry = z.infer<typeof NewAuditEntry>;

/** One entry as `GET /api/admin/audit` returns it. */
export const AuditEntry = z.object({
  id: z.number().int().positive(),
  at: z.iso.datetime(),
  adminEmail: z.string(),
  kind: AuditKind,
  partId: z.string(),
  partName: z.string(),
  oldValue: AuditValue.nullable(),
  newValue: AuditValue,
  origin: AuditOrigin,
  proposalId: z.string().nullable(),
  originText: z.string().nullable(),
});
export type AuditEntry = z.infer<typeof AuditEntry>;

/** Query of `GET /api/admin/audit`. Every field optional; unknown fields are refused. */
export const AuditQuery = z
  .object({
    kind: AuditKind.optional(),
    origin: AuditOrigin.optional(),
    since: z.iso.datetime().optional(),
    q: z.string().trim().min(1).max(AUDIT_QUERY_MAX).optional(),
    before: z.coerce.number().int().positive().optional(),
  })
  .strict();
export type AuditQuery = z.infer<typeof AuditQuery>;

/** 200 of `GET /api/admin/audit`: newest first; `nextBefore` is the cursor of the next page. */
export const AuditPage = z.object({
  entries: z.array(AuditEntry).max(AUDIT_PAGE_SIZE),
  nextBefore: z.number().int().positive().nullable(),
});
export type AuditPage = z.infer<typeof AuditPage>;
