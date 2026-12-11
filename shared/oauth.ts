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
