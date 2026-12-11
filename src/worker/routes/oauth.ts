import type { Context } from 'hono';
import { Hono } from 'hono';
import type { ApiError } from '../../../shared/errors';
import {
  ConsentDecisionBody,
  type ConsentInfo,
  type ConsentRedirect,
  GrantId,
  type McpConnections,
  OAuthQuery,
} from '../../../shared/oauth';
import type { AppEnv } from '../env';
import { requireAdmin } from '../middleware/requireAdmin';
import { approveConsent, beginConsent, type ConsentOutcome, denyConsent } from '../oauth/consent';
import { listConnections, revokeConnection } from '../oauth/grants';
import { adminPasswordChangedAt } from '../services/auth';

/** Sends the outcome: the consent cookies from the library, never cached; 400 when invalid. */
function answer<T>(c: Context<AppEnv>, outcome: ConsentOutcome<T>, body: (value: T) => object) {
  c.header('Cache-Control', 'no-store');
  if (outcome.kind === 'invalid') return c.json<ApiError>({ error: 'invalid_request' }, 400);
  for (const cookie of outcome.cookies) c.header('Set-Cookie', cookie, { append: true });
  return c.json(body(outcome.value));
}

/** Reads and validates `{ handle }`; null when the body is not JSON or out of the contract. */
async function readHandle(c: Context<AppEnv>): Promise<string | null> {
  const parsed = ConsentDecisionBody.safeParse(await c.req.json().catch(() => null));
  return parsed.success ? parsed.data.handle : null;
}

/**
 * /api/oauth (spec 017 T2, decisions 042 and 043): the server side of "Conectar Claude Desktop".
 * Every route needs an admin session (S-01); approve and deny already passed the Origin check
 * (S-04) and the rate limit. The grant's admin is always the session's (R-2).
 *
 * Spec 025 ("Conexiones MCP"): list and revoke the session admin's connections. DELETE passed
 * the Origin check too; the admin id comes only from the session.
 */
export const oauthRoutes = new Hono<AppEnv>()
  .use('*', requireAdmin)
  .get('/request', async (c) => {
    const helpers = c.env.OAUTH_PROVIDER;
    if (!helpers) throw new Error('OAUTH_PROVIDER missing');
    const query = OAuthQuery.safeParse(new URL(c.req.url).search.slice(1));
    if (!query.success) return c.json<ApiError>({ error: 'invalid_request' }, 400);
    const origin = new URL(c.req.url).origin;
    return answer(
      c,
      await beginConsent(helpers, origin, query.data),
      (info) => info satisfies ConsentInfo,
    );
  })
  .post('/approve', async (c) => {
    const helpers = c.env.OAUTH_PROVIDER;
    if (!helpers) throw new Error('OAUTH_PROVIDER missing');
    const handle = await readHandle(c);
    if (handle === null) return c.json<ApiError>({ error: 'invalid_request' }, 400);
    const outcome = await approveConsent(helpers, c.req.raw, handle, c.get('session').adminId);
    return answer(c, outcome, (redirectTo) => ({ redirectTo }) satisfies ConsentRedirect);
  })
  .post('/deny', async (c) => {
    const helpers = c.env.OAUTH_PROVIDER;
    if (!helpers) throw new Error('OAUTH_PROVIDER missing');
    const handle = await readHandle(c);
    if (handle === null) return c.json<ApiError>({ error: 'invalid_request' }, 400);
    const outcome = await denyConsent(helpers, c.req.raw, handle);
    return answer(c, outcome, (redirectTo) => ({ redirectTo }) satisfies ConsentRedirect);
  })
  .get('/connections', async (c) => {
    const helpers = c.env.OAUTH_PROVIDER;
    if (!helpers) throw new Error('OAUTH_PROVIDER missing');
    const { adminId } = c.get('session');
    const connections = await listConnections(
      helpers,
      adminId,
      await adminPasswordChangedAt(c.env, adminId),
    );
    c.header('Cache-Control', 'no-store');
    return c.json({ connections } satisfies McpConnections);
  })
  .delete('/connections/:id', async (c) => {
    const helpers = c.env.OAUTH_PROVIDER;
    if (!helpers) throw new Error('OAUTH_PROVIDER missing');
    const id = GrantId.safeParse(c.req.param('id'));
    if (!id.success) return c.json<ApiError>({ error: 'invalid_request' }, 400);
    await revokeConnection(helpers, c.get('session').adminId, id.data);
    return c.body(null, 204);
  });
