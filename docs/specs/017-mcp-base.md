# Spec 017 — MCP base: `/mcp` endpoint with OAuth through the admin login

- **Status:** Done (PR #42, 2026-12-11; CA-11 checked by Mario after release 0.4.0)
- **Size:** L (new functionality in two high-risk domains: MCP OAuth and the MCP endpoint)
- **Branch:** `spec/017-mcp-base`
- **Depends on:** specs 002 (admin login), 003 (rate limits)
- **Approved by:** Mario Gutierrez, 2026-12-09 (decision 042); changed 2026-12-11 (decision 043)

## Goal

The admin adds `https://<domain>/mcp` to Claude Desktop as a custom connector, logs in with their panel email and password on our page, approves the connection, and Claude Desktop is connected (with no tools yet: they come in specs 018 and 019). Without a valid token bound to an admin, `/mcp` answers 401.

## References

- `funcionamiento.md` §6.1, §2 (401 rule).
- Decisions 017 (MCP server instead of an agent), 020 (OAuth with the admin login), 022 (sessions), 026 and 041 (rate limits, best effort).
- `arquitectura.md`: component "OAuth provider", flow 4.2 "Connecting Claude Desktop", rules A-3 and A-7, integration "Claude Desktop".
- `seguridad.md`: S-01, S-11, S-15 (OAuth tokens), S-04 (Origin), S-10.
- Design: no board for the authorize page; it reuses the login card (design system v1 §7.11) and adds one consent card (§7.3, §7.1). Departure recorded at approval.

## What was checked for P-14 (b) (2026-12-09)

- **MCP:** Cloudflare's `createMcpHandler` (package `agents`) serves a **stateless** MCP server from a plain Worker: a fresh server per request, **no Durable Object** ([handler API](https://developers.cloudflare.com/agents/model-context-protocol/apis/handler-api/)).
- **OAuth:** `@cloudflare/workers-oauth-provider` implements the authorization server (metadata, dynamic client registration, `/token`, PKCE) and validates bearer tokens before `/mcp` runs; it **needs a KV namespace** (`OAUTH_KV`) for grants and hashed tokens ([remote MCP server guide](https://developers.cloudflare.com/agents/model-context-protocol/guides/remote-mcp-server/)).
- **KV free plan:** 100,000 reads and **1,000 writes per day** ([KV limits](https://developers.cloudflare.com/kv/platform/limits/)). One connection writes a grant and its tokens; with 1 h access tokens, a full day of use refreshes ~24 times: far under the limit.
- **Claude side:** custom connectors with remote MCP and OAuth are available in Claude Desktop on paid plans (Anthropic's support article also lists Free with one connector; to confirm by Mario — P-14 (a)). Claude connects **from Anthropic's cloud**, not from the admin's PC, and can register itself automatically (dynamic client registration) ([custom connectors](https://support.claude.com/en/articles/11175166-custom-connectors)).

## Architecture

- **New component:** OAuth provider (`src/worker/oauth/`), already in `arquitectura.md` §2; the library is now named there. New KV namespace `OAUTH_KV` (binding in `wrangler.jsonc`; production namespace created by Mario in the one-time setup, `deploy.md`).
- **Worker entry:** `src/worker/index.ts` becomes the `OAuthProvider` export: API routes `/mcp` → MCP handler (`src/worker/mcp/`), everything else → the existing Hono app. `run_worker_first` adds `/mcp`, `/token`, `/register`, `/.well-known/*` and `/oauth/*`.
- **A-7:** the provider validates the token before the MCP handler runs; the admin id comes from the token's props, and the handler checks that the admin still exists. A-3: no tool is registered in this spec; nothing under `src/worker/mcp/` imports `db/` (static test).
- **Flow 4.2** is updated with the real endpoints (sequence diagram).
- Requests to `/mcp` come from Anthropic's cloud, not the admin's browser: no cookies, no Origin check, CORS not needed.

## Scope

- Dependencies: `@cloudflare/workers-oauth-provider`, `agents` (for `createMcpHandler`) and `@modelcontextprotocol/sdk` as it requires; minimum versions in `seguridad.md` S-14.
- OAuth endpoints from the provider: `/.well-known/oauth-authorization-server`, `/.well-known/oauth-protected-resource`, `/register`, `/token`. Authorization at `/oauth/authorize` (our page).
- **Authorize page** `/oauth/authorize` (React, public frame of the login): if there is no admin session, the login card (spec 002 rules: lockout, limits, same texts) with the title "Conectar Claude Desktop"; once logged in, a consent card: "**Claude Desktop** quiere conectarse a tu panel." + what it can do ("Buscar refacciones y proponer cambios; nada se aplica sin que lo apruebes en el panel.") + the client's name as text + buttons "Permitir" (`btn-pri`) and "Cancelar" (`btn-sec`).
  - "Permitir" calls `POST /api/oauth/approve` (session + Origin, like every panel route); the server checks the pending request, completes the authorization bound to the session's admin and answers the redirect URL; the page navigates there with script (a form redirect to another origin would be blocked by `form-action 'self'`).
  - "Cancelar" calls `POST /api/oauth/deny` (session + Origin), which spends the pending consent and answers the redirect back to Claude with `error=access_denied` (decision 043).
  - The consent card also shows where access is sent: "Los permisos se envían a <host>" (the redirect host, as text), with a warning when it is `localhost` (decision 043).
- `/mcp`: Streamable HTTP, stateless; with a valid token answers `initialize` and `tools/list` (empty list); 401 with `WWW-Authenticate` pointing to the protected-resource metadata otherwise.
- Token lifetimes (P-16): access token 1 h; refresh token 30 days, rotated on every use.
- `/mcp` rate limit: 60 requests per minute per token (decision 026; best effort, decision 041) on a new binding `RATE_LIMIT_MCP`.
- `docs/mcp-instalacion.md`: how to add the connector in Claude Desktop, what the admin sees, how to disconnect, and S-07's advice (review tool calls; don't mix this connector with untrusted web content or other write connectors in one conversation).
- Clean-up: remove `ANTHROPIC_API_KEY` from `.dev.vars.example` and its checks from `scripts/check-bundle.test.ts` (decision 017).

## Out of scope

- Tools: read tools in spec 018, proposal tools in 019.
- **"Conexiones MCP" screen** (list and revoke grants) and revoking all grants when an admin's password is reset: **proposed as its own spec, 025**, right after this one and before 018 (no tool can read the catalog until then). Until 025, a connection is revoked by deleting its grant with `wrangler kv` (written in `mcp-instalacion.md`).
- Audit log entries for connections (the audit log is for catalog changes).

## Data

- No D1 migration. Grants and hashed tokens live in KV `OAUTH_KV`, written only by the provider library.

## API

| Method | Route | Permission | Receives | Returns | Errors |
| ------ | ----- | ---------- | -------- | ------- | ------ |
| GET | `/.well-known/oauth-authorization-server`, `/.well-known/oauth-protected-resource` | Public | — | Metadata (provider) | — |
| POST | `/register` | Public (dynamic client registration) | Client metadata | Client id | 400 |
| POST | `/token` | Client + PKCE | Code or refresh token | Tokens | 400 / 401 |
| GET | `/api/oauth/request` | Admin session | `?` the pending OAuth request (from `/oauth/authorize`) | Client name and scopes, as text | 400 invalid request, 401 |
| POST | `/api/oauth/approve` | Admin session + Origin | The pending request | `{ redirectTo }` | 400, 401, 403 |
| POST | `/api/oauth/deny` | Admin session + Origin | The pending request | `{ redirectTo }` (`access_denied`) | 400, 401, 403 |
| POST | `/mcp` | Bearer token | MCP JSON-RPC | MCP result | 401, 429 |

Contracts for `/api/oauth/*` in `shared/oauth.ts`.

## Screens

- **Conectar Claude Desktop** (`/oauth/authorize`): login card reused (§7.11) with that title; then the consent card described in Scope. Errors: an invalid or expired request shows "**Esta solicitud de conexión ya no es válida.** Vuelve a conectar desde Claude Desktop." (`role="alert"`).
- Design change (decision at approval): a new screen not in the boards, built from existing components.

## Rules the server validates

- R-1: `/mcp` requires a token issued by our provider, unexpired, unrevoked, whose admin still exists → else 401.
- R-2: `/api/oauth/approve` requires an admin session and the same Origin; the admin id bound to the grant is the session's, never a field of the request.
- R-3: the redirect URI must be one the client registered (provider); PKCE required.
- R-4: tokens are stored hashed (provider) and never logged; error answers carry no token or internal detail (S-11).
- R-5: `/mcp` over 60/min per token → 429 (best effort). `/register` and `/token` over 10/min per IP → 429 (`RATE_LIMIT_LOGIN` with its own key, decision 043).

## Security

| Threat | What is required here | Criterion |
| ------ | --------------------- | --------- |
| S-01 | `/mcp` 401 without a valid token; `/api/oauth/*` 401 without session | CA-2, CA-5 |
| S-15 | Short-lived hashed tokens bound to the admin, refresh rotation, PKCE, registered redirect URIs only, admin still exists | CA-3, CA-4, CA-6 |
| S-04 | `/api/oauth/approve` requires the same Origin | CA-5 |
| S-11 | No tokens or internals in logs or errors | CA-7 |
| S-07 / A-3 | No tool registered; nothing in `src/worker/mcp/` imports `db/` | CA-8 |
| S-10 | `/mcp` rate limit per token; `/register` and `/token` per IP (decision 043) | CA-9 |
| S-14 | New dependencies at minimum versions without known advisories | CA-10 |

## Acceptance criteria

- **CA-1:** Given the Worker, then `/.well-known/oauth-authorization-server` and `/.well-known/oauth-protected-resource` describe our `/oauth/authorize`, `/token`, `/register` and the `/mcp` resource.
- **CA-2:** Given no token, an invalid one, an expired one or one whose admin was deleted, when calling `/mcp`, then 401 with `WWW-Authenticate` naming the resource metadata.
- **CA-3:** Given a registered client, when the admin logs in at `/oauth/authorize` and presses "Permitir", then the client receives a code, exchanges it with PKCE for an access token (1 h) and a refresh token (30 days), and `/mcp` answers `initialize` and an empty `tools/list` with it.
- **CA-4:** Given a refresh token, when it is used, then a new pair is issued and the old refresh token no longer works; a code is single use; a redirect URI not registered by the client is refused.
- **CA-5:** Given no session, `/api/oauth/request`, `/api/oauth/approve` and `/api/oauth/deny` answer 401; with a foreign Origin, `approve` and `deny` answer 403; the grant's admin is always the session's.
- **CA-6:** Given "Cancelar", then Claude receives `access_denied` and no grant is created.
- **CA-7:** Given any OAuth or `/mcp` error, then the answer and the logs contain no token, code or secret.
- **CA-8:** `tools/list` is empty and a static test fails if anything under `src/worker/mcp/` imports `src/worker/db/` or a catalog-writing service.
- **CA-9:** Given one token over 60 `/mcp` requests in a minute (fake limiter), then 429; counted per token, not per IP. Given one IP over 10 requests a minute to `/register` or `/token`, then 429 before any KV access, on a key apart from the login's.
- **CA-10:** `seguridad.md` S-14 lists the new dependencies with minimum versions; `bun audit` shows no new advisory; `ANTHROPIC_API_KEY` is gone from `.dev.vars.example` and the bundle test.
- **CA-11:** (by hand) In Claude Desktop, adding the connector opens our page, login and "Permitir" connect it, and Claude shows the server connected with no tools; `docs/mcp-instalacion.md` follows exactly those steps.

## Tests

| Criterion | Test |
| --------- | ---- |
| CA-1 | `src/worker/oauth/oauth.test.ts` |
| CA-2 | `src/worker/mcp/mcp.test.ts` |
| CA-3 | `src/worker/oauth/oauth.test.ts` (full flow against the local env, PKCE by hand) |
| CA-4 | `src/worker/oauth/oauth.test.ts` |
| CA-5 | `src/worker/routes/oauth.test.ts` |
| CA-6 | `src/worker/routes/oauth.test.ts`; `src/web/oauth/Authorize.test.tsx` |
| CA-7 | `src/worker/oauth/oauth.test.ts` (log spy) |
| CA-8 | `src/worker/mcp/mcp.test.ts`; `src/worker/architecture.test.ts` |
| CA-9 | `src/worker/middleware/rateLimit.test.ts` or `src/worker/mcp/mcp.test.ts` |
| CA-10 | `scripts/check-bundle.test.ts`; `bun audit` |
| CA-11 | By hand with Claude Desktop against `wrangler dev` exposed by a tunnel, or against production after the release |

## Task plan

Approved by Mario, 2026-12-09.

| Task | Files | Criteria | Risk | Done by | Depends on |
| ---- | ----- | -------- | ---- | ------- | ---------- |
| T1 | `package.json`, `wrangler.jsonc` (`OAUTH_KV`, `run_worker_first`, `RATE_LIMIT_MCP`), `src/worker/index.ts`, `src/worker/oauth/` (+ tests); bundle size | CA-1, CA-3, CA-4, CA-7 | High | Main session | — |
| T2 | `shared/oauth.ts`, `src/worker/routes/oauth.ts` (+ tests) | CA-5, CA-6 | High | Main session | T1 |
| T3 | `src/worker/mcp/` (+ tests), rate limit per token, `architecture.test.ts` | CA-2, CA-8, CA-9 | High | Main session | T1 |
| T4 | `src/web/oauth/Authorize.tsx` (+ test), `src/web/api/oauth.ts`, `App.tsx` | CA-6 (screen) | Medium | `odd:implementador` (worktree) | T2 |
| T5 | `docs/mcp-instalacion.md` draft; `ANTHROPIC_API_KEY` out of `.dev.vars.example` and `scripts/check-bundle.test.ts` | CA-10 (part) | Low | `odd:auxiliar` (worktree) | — |
| T6 | CA-11 by hand (production, after release), `deploy.md`, `arquitectura.md` flow 4.2, `seguridad.md` S-14/S-15, `/odd:seguridad` | CA-10, CA-11 | — | Main session | all |

T4 and T5 run in parallel with T3.

## Open questions that affect it

- **P-14:** answered (decision 042): Mario's plan is Pro or Max; stack as checked above.
- **P-16:** answered (decision 042): access 1 h, refresh 30 days rotated on use.
- **P-07:** CPU per `/mcp` request and per token exchange (hashing in the provider) measured in CA-11.

## Implementation notes

- **T1 (main session, 2026-12-11):** `src/worker/oauth/provider.ts` and the new entry `src/worker/index.ts`. Differences from the plan:
  - The provider is built per origin (cached): the resource, and so every token's audience, is `<origin>/mcp`, `https://…workers.dev` in production and `http://localhost` locally (the library accepts `http` only on loopback). No new config value.
  - `run_worker_first` adds `/mcp`, `/mcp/*`, `/token`, `/register` and `/.well-known/*`, **not `/oauth/*`**: the authorize page is the React app (a static file); its server side is `/api/oauth/*`, already covered by `/api/*`.
  - The KV binding has no `id` yet: local dev and tests use a local namespace. The production id goes in before the release (T6, `deploy.md`).
  - Refresh rotation (CA-4): the library keeps the previous refresh token valid until its replacement is first used, so a client that lost an answer can retry. Once the new one is used, the old one gives `invalid_grant` (tested that way).
  - OAuth errors are logged by our `onError` with code, status, category and reason only (CA-7).
  - Answers the library builds (metadata, `/token`, the `/mcp` 401) get the shared security headers in the entry.
  - Under `bun test`, `cloudflare:workers` (imported by the library) is replaced by a stub preloaded from `bunfig.toml`.
  - Bundle: 1,311 KiB, 237 KiB gzip (`wrangler deploy --dry-run`), far under the free plan's 3 MiB.
  - CIMD stays off (decision 042: dynamic client registration); the library prints a one-line notice about it at start-up.
- **T2 (main session, 2026-12-11):** `shared/oauth.ts`, `src/worker/oauth/consent.ts` (the consent step on the library's helpers: `parseAuthRequest` on the page's query rebuilt at `/oauth/authorize`, `describeConsent`, `beginConsent` / `approveConsent` / `denyConsent`) and `src/worker/routes/oauth.ts` (thin, behind `requireAdmin`). The handle is single use, bound to the browser by a `__Host-` cookie the library sets, 10 minutes. Every invalid request or handle answers 400 `invalid_request` (the page shows the "ya no es válida" message); errors are never redirected to the client from the API. The grant's admin is the session's; extra body fields are dropped by zod (tested).
- **T3 (main session, 2026-12-11):** `src/worker/mcp/handler.ts`: `createMcpHandler` from `agents/mcp/server` (stateless, no Durable Object) with a fresh `McpServer` per request that declares tools and registers none, so `tools/list` is `[]`. The stateless path needs the MCP SDK v2 `@modelcontextprotocol/server`, pinned to **2.4.0** (the exact version `agents` 0.35.1 asks as a peer); `@modelcontextprotocol/sdk` (v1) is not needed. Order per request: props checked with `McpProps` (`shared/oauth.ts`) → `RATE_LIMIT_MCP` on a SHA-256 of the token (`mcp:<32 hex>`; the token never reaches the limiter) → the admin still exists (`adminExists`, a new read function in `services/auth.ts`) → MCP. A deleted admin's token gets the same 401 challenge as no token. CORS off (calls come from Anthropic's cloud). The handler checks `Host`: tests send it, Workers always do. `tokenKey` resets on each hourly refresh. CA-8 static test in `architecture.test.ts` (no `db/`, `services/parts`, `services/brands` or `services/audit` under `src/worker/mcp`). Bundle now 1,783 KiB, 332 KiB gzip.
- **T4 (`odd:implementador`, worktree):** `src/web/oauth/Authorize.tsx`, `src/web/api/oauth.ts` (+ tests), route in `App.tsx`. `Login.tsx` split: the public frame is now `AuthShell` (shared by the login and the consent card); `Login` takes `title` and `onSuccess` (after login the page reloads the request instead of going to `/admin`). New shared classes `.auth-actions` and `.auth-text` in `admin.css`; buttons are the existing `btn btn-primary` / `btn btn-secondary` (the spec's `btn-pri` / `btn-sec` names don't exist in the CSS). Generic error text chosen by the agent: "No se pudo completar la conexión. Intenta de nuevo." Loading shows "Cargando…" (`role="status"`). Added in review: `ConsentRedirect` accepts only `http(s)` URLs, so the page never navigates to a `javascript:` or other scheme (tested). Not checked: the state flow in a real browser (tests render static markup) and 390 px.
- **T5 (`odd:auxiliar`, worktree):** `docs/mcp-instalacion.md` draft; `ANTHROPIC_API_KEY` removed from `.dev.vars.example` and `scripts/check-bundle.test.ts`. Reviewed without changes. `arquitectura.md` and `guia-tecnica.md` still mention the key: fixed in T6.
- **Security (`/odd:seguridad`, 2026-12-11):** no critical or high. One medium fixed: any client could register with its own redirect and the consent card said "Claude Desktop" anyway; now only redirects on `claude.ai` / `claude.com` register (decision 044, tested). One low in Pending: KV writes spent from many IPs. `bun audit`: only the known esbuild dev advisory. Semgrep, gitleaks and OSV-Scanner run in CI on the PR.
- **Architecture:** respects A-1 to A-7. New components already described in `arquitectura.md` (OAuth provider as the Worker entry, flow 4.2 redrawn). `src/worker/mcp/` imports only `services/auth` (`adminExists`), `middleware/rateLimit`, `oauth/provider` and `shared/`.
- **Design:** the page reuses the login frame (`AuthShell`), `btn` and `panel-alert` components and design tokens; two shared classes added to `admin.css`. Decisions 042 and 043 cover the departure (new screen; redirect host on the card).
- **CA-11 (Mario, 2026-12-11, production 0.4.0):** Claude Desktop connected through `/oauth/authorize` and shows the server with no tools. KV afterwards: one `client:`, one `grant:`, one `token:` key. Revoking needs the grant **and** its `token:` keys (the library checks an access token by its own key): `mcp-instalacion.md` updated; spec 025 should use the library's `revokeGrant`, which deletes both.
- **For T2 (agreed, decision 043):** the library's consent helpers (`beginConsent` / `approveConsent` / `denyConsent`) bind a single-use handle to the browser. "Cancelar" needs a server call (`denyConsent`, so the handle is spent and Claude gets `access_denied`), which is one more route than the API table lists (`POST /api/oauth/deny`). The library also asks the consent card to show the redirect host (and a warning when it is `localhost`).

### Consumo

<!-- odd-consumo:rama:spec/017-mcp-base -->
Rama `spec/017-mcp-base` en este equipo (plugin odd 0.3.0). Lo actualizan solos los hooks de odd al terminar cada respuesta.

| Quién | Modelo | Respuestas | Entrada (sin caché + escritura) | Lectura de caché | Salida | Minutos activos | Costo estimado (USD) |
| ----- | ------ | ---------- | ------------------------------- | ---------------- | ------ | --------------- | -------------------- |
| Sesión principal | claude-opus-5-5 | 165 | 304,547 | 35,794,297 | 123,365 | 57 | $11.15 |
| odd:auxiliar: T5 spec 017: docs and cleanup | claude-haiku-5-5 | 9 | 43,369 | 255,602 | 7,396 | 2 | $0.01 |
| odd:implementador: T4 spec 017: authorize screen | claude-sonnet-5-5 | 14 | 56,652 | 489,132 | 14,587 | 5 | $0.34 |
| odd:auxiliar: Spec 017 T5: MCP install doc | claude-haiku-5-5 | 8 | 57,608 | 311,631 | 10,720 | 2 | $0.02 |
| **Total** | claude-opus-5-5 | 165 | 304,547 | 35,794,297 | 123,365 |  | $11.15 |
| **Total** | claude-haiku-5-5 | 17 | 100,977 | 567,233 | 18,116 |  | $0.03 |
| **Total** | claude-sonnet-5-5 | 14 | 56,652 | 489,132 | 14,587 |  | $0.34 |

**Costo estimado total:** $11.51 (precios del 2026-12-02 de `.claude/odd-precios.json`).
<!-- odd-datos:{"tipo":"rama","rama":"spec/017-mcp-base","carril":null,"version":"0.3.0","desde":"2026-12-09T22:20:38.622Z","respuestas":196,"entrada":414,"escrituraCache":461762,"lecturaCache":36850662,"salida":156068,"minutos":57,"costo":11.512293205,"porModelo":{"claude-opus-5-5":{"respuestas":165,"entrada":352,"escrituraCache":304195,"lecturaCache":35794297,"salida":123365},"claude-haiku-5-5":{"respuestas":17,"entrada":34,"escrituraCache":100943,"lecturaCache":567233,"salida":18116},"claude-sonnet-5-5":{"respuestas":14,"entrada":28,"escrituraCache":56624,"lecturaCache":489132,"salida":14587}}} -->
<!-- /odd-consumo:rama:spec/017-mcp-base -->
