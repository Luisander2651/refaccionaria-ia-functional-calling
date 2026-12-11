import { z } from 'zod';

/**
 * Contracts of `/api/oauth/*` (spec 017, decisions 042 and 043): the server side of the page
 * "Conectar Claude Desktop" (`/oauth/authorize`). Every string that comes from the client
 * (name, host, scopes) is data: the page shows it as text, never as HTML.
 */

/**
 * `GET /api/oauth/request?<query>`: the page passes on, unchanged, the query Claude opened
 * `/oauth/authorize` with. The OAuth library validates its fields; here only its size.
 */
export const MAX_OAUTH_QUERY_LENGTH = 4096;
export const OAuthQuery = z.string().min(1).max(MAX_OAUTH_QUERY_LENGTH);

/** Answer of `GET /api/oauth/request`: what the consent card shows, plus the one-use handle. */
export const ConsentInfo = z.object({
  /** Single use, bound to this browser by a cookie, 10 minutes (the library's consent handle). */
  handle: z.string(),
  /** Name the client registered (self-asserted). */
  clientName: z.string(),
  /** Host the authorization is sent to, e.g. `claude.ai` (decision 043). */
  redirectHost: z.string(),
  /** True when that host is this computer (`localhost`): the card warns (decision 043). */
  redirectIsLoopback: z.boolean(),
  scopes: z.array(z.string()),
});
export type ConsentInfo = z.infer<typeof ConsentInfo>;

/** Body of `POST /api/oauth/approve` and `POST /api/oauth/deny`. */
export const ConsentDecisionBody = z.object({ handle: z.string().min(1).max(512) });
export type ConsentDecisionBody = z.infer<typeof ConsentDecisionBody>;

/** Answer of approve and deny: where the page sends the browser back to Claude. */
export const ConsentRedirect = z.object({
  // Only web URLs: the page navigates to it, so never a `javascript:` or other scheme.
  redirectTo: z
    .string()
    .url()
    .refine((url) => /^https?:\/\//i.test(url)),
});
export type ConsentRedirect = z.infer<typeof ConsentRedirect>;

/**
 * What an MCP grant carries to `/mcp` as `ctx.props` (spec 017): the admin's id, set from the
 * session at approval (R-2), and when the connection was approved (spec 025, decision 045:
 * `/mcp` refuses connections made before the admin's last password reset). Grants made before
 * spec 025 have no `connectedAt`. Checked again on every `/mcp` request.
 */
export const McpProps = z.object({
  adminId: z.string().min(1).max(64),
  connectedAt: z.string().datetime().optional(),
});
export type McpProps = z.infer<typeof McpProps>;

/**
 * Spec 025 ("Conexiones MCP"): a grant id as the OAuth library makes them (16 characters of
 * `A-Z a-z 0-9 - _`). Strict, because it is placed inside the KV key `grant:<admin>:<id>`.
 */
export const GrantId = z.string().regex(/^[A-Za-z0-9_-]{16}$/);

/** One Claude Desktop connection of the session's admin, as the panel shows it (text only). */
export const McpConnection = z.object({
  id: GrantId,
  /** Name the client registered (self-asserted); "Cliente sin nombre" if it gave none. */
  clientName: z.string(),
  /** Host the authorization was sent to, e.g. `claude.ai` (decision 043); empty if unknown. */
  redirectHost: z.string(),
  /** When the admin pressed "Permitir" (ISO). */
  connectedAt: z.string().datetime(),
});
export type McpConnection = z.infer<typeof McpConnection>;

/** Answer of `GET /api/oauth/connections`: newest first. */
export const McpConnections = z.object({ connections: z.array(McpConnection) });
export type McpConnections = z.infer<typeof McpConnections>;
