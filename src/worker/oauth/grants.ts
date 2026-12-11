import type { OAuthHelpers } from '@cloudflare/workers-oauth-provider';
import type { McpConnection } from '../../../shared/oauth';

/**
 * Spec 025 ("Conexiones MCP", decisions 020 and 045): one admin's OAuth grants, through the
 * library's helpers (the only code that touches `OAUTH_KV`). Every call is scoped to the
 * session's admin: the library keys grants as `grant:<admin>:<id>`, so another admin's grant
 * id is never found.
 */

export const UNNAMED_CLIENT = 'Cliente sin nombre';

function hostOf(uri: string | undefined): string {
  if (!uri) return '';
  try {
    return new URL(uri).hostname;
  } catch {
    return '';
  }
}

/**
 * Lists the admin's connections, newest first. Grants created at or before the admin's last
 * password reset are revoked here and left out: `/mcp` already refuses them (decision 045), and
 * the list never shows a dead connection.
 */
export async function listConnections(
  helpers: OAuthHelpers,
  adminId: string,
  passwordChangedAt: string | null,
): Promise<McpConnection[]> {
  const resetMs = passwordChangedAt === null ? null : Date.parse(passwordChangedAt);
  const connections: (McpConnection & { ms: number })[] = [];
  let cursor: string | undefined;
  do {
    const page = await helpers.listUserGrants(adminId, cursor ? { cursor } : undefined);
    for (const grant of page.items) {
      const ms = grant.createdAt * 1000;
      if (resetMs !== null && ms <= resetMs) {
        await helpers.revokeGrant(grant.id, adminId);
        continue;
      }
      const client = await helpers.lookupClient(grant.clientId);
      connections.push({
        id: grant.id,
        clientName: client?.clientName?.trim() || UNNAMED_CLIENT,
        redirectHost: hostOf(grant.redirectUri ?? client?.redirectUris[0]),
        connectedAt: new Date(ms).toISOString(),
        ms,
      });
    }
    cursor = page.cursor;
  } while (cursor);
  return connections.sort((a, b) => b.ms - a.ms).map(({ ms: _ms, ...c }) => c);
}

/**
 * Disconnects one of the admin's connections: the library deletes the grant and every token of
 * it, so `/mcp` and `/token` refuse them at once. Idempotent: a grant that is already gone, or
 * that belongs to another admin, changes nothing.
 */
export async function revokeConnection(
  helpers: OAuthHelpers,
  adminId: string,
  grantId: string,
): Promise<void> {
  await helpers.revokeGrant(grantId, adminId);
}
