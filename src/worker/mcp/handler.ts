import type { FetchHandler } from '../oauth/provider';

/**
 * `/mcp` handler. Reached only with a valid token (the OAuth provider checks it first, A-7).
 * Placeholder until spec 017 T3 puts the MCP server here.
 */
export const mcpHandler: FetchHandler = {
  async fetch() {
    return Response.json({ error: 'not_implemented' }, { status: 501 });
  },
};
