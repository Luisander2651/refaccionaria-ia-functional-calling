import { Hono } from 'hono';
import { type AuditPage, AuditQuery } from '../../../shared/audit';
import type { ApiError } from '../../../shared/errors';
import type { AppEnv } from '../env';
import { readAudit } from '../services/audit';

/**
 * /api/admin/audit (spec 004): read only. Mounted under `adminRoutes`, so `requireAdmin` runs
 * first (S-01). There is no route that changes entries (S-12).
 */
export const auditRoutes = new Hono<AppEnv>().get('/', async (c) => {
  const parsed = AuditQuery.safeParse(c.req.query());
  if (!parsed.success) return c.json<ApiError>({ error: 'invalid_request' }, 400);
  return c.json<AuditPage>(await readAudit(c.env, parsed.data));
});
