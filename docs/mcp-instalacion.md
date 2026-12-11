# Connecting Claude Desktop to the panel (MCP)

## What it is

Claude Desktop connects to the admin panel through a **custom connector**. The connector points to our MCP server at `/mcp`, and Claude uses it to look up spare parts and to propose price changes, new products and removals. The tools arrive in specs 018 (read) and 019 (proposals). Until then the connector shows as connected with no tools.

Nothing Claude proposes is applied on its own. Every proposal waits in the panel until you approve or reject it (decision 017).

## Requirements

- A Claude plan that supports custom connectors. Mario's plan (Pro or Max) was checked in decision 042; Anthropic's support article also lists the Free plan with one connector (P-14 (a), still to confirm).
- An admin account in the panel: the same email and password you use to log in.

## Add the connector

> Draft: confirmed step by step in CA-11 (spec 017), with Claude Desktop against production.

1. In Claude Desktop, open **Settings → Connectors → Add custom connector**.
2. Name it **Refacciones**.
3. In the URL field, enter `https://<production domain>/mcp`. The production address is in the GitHub variable `PRODUCTION_URL`.
4. Claude opens our page **"Conectar Claude Desktop"** in the browser.
5. Log in with your panel email and password.
6. The consent card appears: **"Claude Desktop quiere conectarse a tu panel."** Press **"Permitir"**.
7. Go back to Claude Desktop. The connector shows as connected. It has no tools yet.

If the page says **"Esta solicitud de conexión ya no es válida."**, start again from step 1 in Claude Desktop.

## Tokens

- The access token lasts **1 hour**. Claude renews it on its own.
- The refresh token lasts **30 days** and is replaced each time it is used.
- If the connector is not used for **30 days**, the refresh token expires. Connect again (add the connector again, or reconnect it in Claude Desktop).

## Disconnect

- **In Claude Desktop:** remove the connector from **Settings → Connectors**. Claude stops using it.
- **On the server:** until spec 025 adds the "Conexiones MCP" screen, a connection is revoked by deleting its grant from the `OAUTH_KV` namespace. This needs your Cloudflare login, so you run it yourself:

  ```sh
  bunx wrangler kv key list --binding=OAUTH_KV --remote --prefix="grant:"
  bunx wrangler kv key delete --binding=OAUTH_KV --remote "<key>"
  ```

  Replace `<key>` with the key from the list. The exact prefix (`grant:`) is confirmed in CA-11.

## Safe use (S-07)

- Read each tool call that Claude asks to run before you allow it. A call to propose a change must match what you asked for.
- Do not use this connector in the same conversation as web pages, emails, documents from others or other connectors that can write. Text in those sources can instruct Claude to change prices.
- Note photos stay in Claude Desktop. They never reach our server (decision 017).
- Reject any proposal in the panel that you did not ask for.
