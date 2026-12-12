# Connecting Claude Desktop to the panel (MCP)

## What it is

Claude Desktop connects to the admin panel through a **custom connector**. The connector points to our MCP server at `/mcp`, and Claude uses it to look up spare parts and to propose price changes, new products and removals. It has the read tools `buscar_refaccion` and `obtener_detalle` (spec 018) the price proposal tools `proponer_cambio_precio` and `listar_propuestas` (spec 019), and `proponer_alta` and `proponer_baja` (spec 027); see "Tools" below. Reviewing new products and deactivations in the panel arrives in spec 029.

Nothing Claude proposes is applied on its own. Every proposal waits in the panel until you approve or reject it (decision 017).

## Requirements

- A Claude plan that supports custom connectors. Mario's plan (Pro or Max) was checked in decision 042; Anthropic's support article also lists the Free plan with one connector (P-14 (a), still to confirm).
- An admin account in the panel: the same email and password you use to log in.

## Add the connector

> Checked by Mario with Claude Desktop against production on 2026-12-11 (spec 017, CA-11).

1. In Claude Desktop, open **Settings → Connectors → Add custom connector**.
2. Name it **Refacciones**.
3. In the URL field, enter `https://refacciones-tortilleras.luisander.workers.dev/mcp` (the GitHub variable `PRODUCTION_URL` plus `/mcp`).
4. Claude opens our page **"Conectar Claude Desktop"** in the browser.
5. Log in with your panel email and password.
6. The consent card appears: **"Claude Desktop quiere conectarse a tu panel."** Check that it says **"Los permisos se envían a claude.ai"** (or `claude.com`), then press **"Permitir"**. If it names any other site, press **"Cancelar"**.
7. Go back to Claude Desktop. The connector shows as connected, with its tools.
8. Check it: in a new chat, ask "busca el rodillo superior". Claude calls `buscar_refaccion` and shows the parts it found with their prices.

If the page says **"Esta solicitud de conexión ya no es válida."**, start again from step 1 in Claude Desktop.

## Tools

| Tool | What it does |
| ---- | ------------ |
| `buscar_refaccion` | Finds parts by name and/or brand, as they come in a note: abbreviations ("rod. sup."), spelling mistakes and extra words are fine. Includes inactive parts, marked. Each result has buy price, margin, sell price and a match score from 0 to 1 (1 is exact; below 0.8, confirm it's the right part). Up to 20 results unless Claude asks for more (50 at most). |
| `obtener_detalle` | One part by its id: prices, margin, active or not, when it was last updated, and its pending price proposals. |
| `proponer_cambio_precio` | Proposes new prices for one part or a batch (up to 200 lines): which price (buy or sell) and a percentage or a value in pesos. The server does the arithmetic. **Nothing in the catalog changes**: you approve or reject in the panel (spec 014). If one line is wrong, nothing is created and Claude is told which line to fix. 1,000 proposals at most in 24 hours. |
| `proponer_alta` | Proposes new products (name, buy price in pesos, brand, reason). **No margin or sell price**: you set them when approving. An unknown brand is kept as text; a name that already exists comes back as a possible duplicate. Up to 200 per call. |
| `proponer_baja` | Proposes deactivating active parts (id and reason). Nothing is deactivated until you approve. Up to 200 per call. |
| `listar_propuestas` | Lists proposals by kind (`precio`, `alta`, `baja`), state, batch or part. |

No tool changes the catalog: the read tools only read, and the proposal tools only create proposals. Review Claude's tool calls before allowing them, and don't use this connector in the same chat as untrusted websites or other connectors that can write (S-07). A new chat sees the tools; a chat opened before the connector was added may not.

## Tokens

- The access token lasts **1 hour**. Claude renews it on its own.
- The refresh token lasts **30 days** and is replaced each time it is used.
- If the connector is not used for **30 days**, the refresh token expires. Connect again (add the connector again, or reconnect it in Claude Desktop).

## Disconnect

- **In Claude Desktop:** remove the connector from **Settings → Connectors**. Claude stops using it.
- **On the server (do this too):** in the panel, open **Conexiones MCP**, find the connection (client name, "Los permisos se envían a claude.ai", date connected) and press **Desconectar**, then confirm. From that moment `/mcp` refuses its tokens and Claude can't renew them. Removing the connector in Claude Desktop alone leaves the connection valid on the server until it expires.
- **After a password reset:** `scripts/create-admin.ts` ends every connection made before the reset (decision 045). Connect Claude Desktop again.
- **Last resort, without the panel:** each connection is a grant `grant:<admin id>:<grant id>` plus its tokens `token:<admin id>:<grant id>:<token id>` in the `OAUTH_KV` namespace. Delete **both** (the server checks an access token by its own key) with your Cloudflare login, from the repo folder:

  ```sh
  bunx wrangler kv key list --binding=OAUTH_KV --remote --prefix="grant:"
  bunx wrangler kv key list --binding=OAUTH_KV --remote --prefix="token:<admin id>:<grant id>:"
  bunx wrangler kv key delete --binding=OAUTH_KV --remote "<key>"
  ```

## Safe use (S-07)

- Read each tool call that Claude asks to run before you allow it. A call to propose a change must match what you asked for.
- Do not use this connector in the same conversation as web pages, emails, documents from others or other connectors that can write. Text in those sources can instruct Claude to change prices.
- Note photos stay in Claude Desktop. They never reach our server (decision 017).
- Reject any proposal in the panel that you did not ask for.
