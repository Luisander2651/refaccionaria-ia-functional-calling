import { McpServer } from '@modelcontextprotocol/server';
import { createMcpHandler } from 'agents/mcp/server';
import type { ApiError } from '../../../shared/errors';
import { McpProps } from '../../../shared/oauth';
import type { Env } from '../env';
import { allowed, RETRY_AFTER_SECONDS } from '../middleware/rateLimit';
import type { FetchHandler } from '../oauth/provider';
import { OAUTH_PATHS } from '../oauth/provider';
import { mcpConnectionValid } from '../services/auth';
import { registerTools } from './tools';

/**
 * `/mcp` (spec 017 T3, decisions 017 and 042): a stateless MCP server over Streamable HTTP,
 * Cloudflare's `createMcpHandler` (no Durable Object). The OAuth provider has already checked
 * the bearer token (A-7); here the token's admin must still exist (R-1) and each token gets
 * 60 requests a minute (R-5).
 *
 * Tools (`tools.ts`): read tools (spec 018) and price proposals (spec 019); the token's admin
 * signs every proposal (A-7). Tools may only
 * call read and proposal services, never `db/` or a service that writes the catalog (A-3,
 * checked by `architecture.test.ts`).
 */

export const MCP_SERVER_NAME = 'refacciones-tortilleras';
export const MCP_SERVER_VERSION = '0.9.0';

/** A fresh server per request (stateless), with the tools bound to this request's env. */
export function buildMcpServer(env: Env, adminId: string): McpServer {
  const server = new McpServer(
    { name: MCP_SERVER_NAME, version: MCP_SERVER_VERSION },
    { capabilities: { tools: {} } },
  );
  registerTools(server, env, adminId);
  return server;
}

/** The MCP transport for one request: a handler per request so the tools see its env. */
function handle(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  adminId: string,
): Promise<Response> {
  return createMcpHandler(() => buildMcpServer(env, adminId), {
    route: OAUTH_PATHS.mcp,
    // Requests come from Anthropic's cloud, not from a browser page: no CORS (spec 017).
    corsOptions: false,
  })(request, env, ctx);
}

/** The same challenge the provider gives without a token: where to start the OAuth flow. */
function unauthorized(request: Request): Response {
  const metadata = `${new URL(request.url).origin}/.well-known/oauth-protected-resource${OAUTH_PATHS.mcp}`;
  return Response.json({ error: 'unauthorized' } satisfies ApiError, {
    status: 401,
    headers: {
      'WWW-Authenticate': `Bearer error="invalid_token", resource_metadata="${metadata}"`,
    },
  });
}

/**
 * The rate-limit key of a token: a SHA-256 of it, so the token itself never leaves this
 * function (S-11). One access token lives an hour; refreshing starts a new count.
 */
export async function tokenKey(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `mcp:${hex.slice(0, 32)}`;
}

type ResourceContext = ExecutionContext & { props?: unknown; auth?: { token?: string } };

export const mcpHandler: FetchHandler = {
  async fetch(request, env, ctx) {
    const { props, auth } = ctx as ResourceContext;
    const parsed = McpProps.safeParse(props);
    if (!parsed.success || !auth?.token) return unauthorized(request);

    if (!(await allowed(env as Env, 'RATE_LIMIT_MCP', await tokenKey(auth.token)))) {
      return Response.json({ error: 'rate_limited' } satisfies ApiError, {
        status: 429,
        headers: { 'Retry-After': String(RETRY_AFTER_SECONDS) },
      });
    }

    const { adminId, connectedAt } = parsed.data;
    if (!(await mcpConnectionValid(env as Env, adminId, connectedAt))) return unauthorized(request);

    return handle(request, env as Env, ctx, adminId);
  },
};
