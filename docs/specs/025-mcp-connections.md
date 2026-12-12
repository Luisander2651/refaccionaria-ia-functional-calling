# Spec 025 — "Conexiones MCP": list and revoke Claude Desktop connections

- **Status:** Done (PR #46, 2026-12-11; CA-7 checked by hand in production by Mario, 2026-12-12)
- **Size:** L (the index said M; it is new functionality in a high-risk domain, MCP OAuth, and it touches `/mcp`, the reset script and a migration: the profile puts that in L)
- **Branch:** `spec/025-mcp-connections`
- **Depends on:** spec 017 (MCP base with OAuth)
- **Approved by:** Mario Gutierrez, 2026-12-11 (decision 045: option (a))

## Goal

The admin opens "Conexiones MCP" in the panel, sees their Claude Desktop connections (OAuth grants) and disconnects any of them; from then on `/mcp` answers 401 to that connection's tokens. Resetting an admin's password with `scripts/create-admin.ts` also ends every connection that admin had. This must exist before spec 018 lets a token read the catalog.

## References

- `funcionamiento.md` §5 (last line: "MCP access: the panel lists … and can revoke them") and §6.1.
- Decisions 020 (grants revocable from the panel), 022 (reset closes sessions), 042 (OAuth stack, KV grants), 044.
- `arquitectura.md`: components "Web app" (already lists "MCP connections (revoke)") and "OAuth provider" ("grants revocable from the panel"); rules A-1, A-7.
- `seguridad.md`: S-15 ("every grant listed in the panel and revocable, with immediate effect"; "Still to do" points here), S-01, S-04, S-11.
- Design: no board. `diseno/LEEME.md` already replaces the menu item "Agente de notas" with "Conexiones MCP" (decisions 017, 020). The screen follows the "Brands" skeleton (§8: title + lead, one card with rows), with the card and list (§7.3), badges (§7.5) and buttons (§7.1: `btn-del btn-sm` to disconnect, `btn-sec btn-sm` to cancel), and the inline confirm of the Marcas screen. Design system v1.
- Spec 017, implementation notes ("CA-11": revoking needs the grant **and** its `token:` keys; use the library's `revokeGrant`).

## Architecture

- **OAuth provider** (`src/worker/oauth/`): a new module `grants.ts` wraps the library's `listUserGrants` and `revokeGrant` (which deletes the grant and its tokens) for one admin. Routes reach KV only through it (A-1: routes don't touch storage).
- **API** (`src/worker/routes/oauth.ts`, behind `requireAdmin`): two panel routes.
- **MCP handler** (`src/worker/mcp/handler.ts`): the existing "admin still exists" check becomes "admin still exists and the connection is newer than their last password reset" (A-7; one D1 read, as today).
- **Script** `scripts/create-admin.ts`: the reset also records the reset time (one more column in the same update).
- **Web app:** new screen `src/web/admin/Conexiones.tsx`, route `/admin/conexiones`, item in the side bar and the tab bar.
- No new component, integration or flow; flow 4.2 gets one more step (revoke). Respects A-1 to A-7.

## Scope

- **List:** "Conexiones MCP" shows the session admin's grants, newest first: the client's name as text (from its registration; "Cliente sin nombre" if none), where access is sent (redirect host, as in the consent card, decision 043) and the date connected ("Conectada el 11 dic 2026"). Empty state: "No tienes conexiones. Para conectar Claude Desktop, sigue `docs/mcp-instalacion.md`." (text to adjust in review).
- **Disconnect:** each row has "Desconectar" (`btn-del btn-sm`); pressing it asks inline "¿Desconectar? Claude Desktop dejará de tener acceso." with "Desconectar" and "Cancelar". On success the row disappears and a status message says "Conexión cerrada."; if the grant was already gone (another tab, expired), same outcome (idempotent, 204).
- **Reset ends connections (decision at approval, decision 045).** a nullable column `admins.password_changed_at`; the reset script sets it; the grant's props carry `connectedAt` (set at "Permitir"); `/mcp` answers 401 when `connectedAt` is earlier than `password_changed_at`. Grants made before this spec have no `connectedAt` and stay valid until the admin's next reset. When the panel lists connections, grants older than the last reset are revoked (deleted) on the spot, so the list never shows a dead connection.
- **Navigation:** "Conexiones MCP" in the side bar (≥ 1024 px) and under "Más" in the tab bar, current item marked with `aria-current="page"` like the others.
- **Docs:** `mcp-instalacion.md` (disconnect from the panel; `wrangler kv` only as a last resort), `funcionamiento.md` §6.1, `seguridad.md` S-15 ("Covered"), `arquitectura.md` flow 4.2, `guia-tecnica.md` (script), `deploy.md` (nothing new: the migration runs in the release).

## Out of scope

- "Last used" per connection: the library doesn't record it, and recording it costs a KV write per `/mcp` request.
- Revoking another admin's connections from the panel (there is one admin; each admin sees only their own).
- Renaming a connection.
- Audit log entries for connect and disconnect (the audit log is for catalog changes, spec 017).
- Purging expired grants on a schedule (`purgeExpiredData`): the library expires them on its own; a cron is not needed for one admin.

## Data

- Migration (drizzle-kit, backward compatible): `admins.password_changed_at` TEXT NULL. Old code ignores it; existing rows get NULL ("never reset since this spec").
- KV `OAUTH_KV`: no new keys. New grants' props get `connectedAt` (ISO string), encrypted by the library like the rest of the props; `McpProps` in `shared/oauth.ts` gets it as optional.

## API

| Method | Route | Permission | Receives | Returns | Errors |
| ------ | ----- | ---------- | -------- | ------- | ------ |
| GET | `/api/oauth/connections` | Admin session | — | `{ connections: [{ id, clientName, redirectHost, connectedAt }] }` | 401 |
| DELETE | `/api/oauth/connections/:id` | Admin session + Origin | `id` (zod: the library's grant id format) | 204 | 400, 401, 403 |

Contracts in `shared/oauth.ts`. The admin id is always the session's: a grant id of another admin is not found under the session admin's prefix and answers 204 without touching it.

## Screens

- **Conexiones MCP** (`/admin/conexiones`): panel frame (§7.9); title "Conexiones MCP" + lead "Claude Desktop conectado a tu panel. Si desconectas una conexión, Claude deja de tener acceso al momento."; one `box` with a row per connection (name in 600, below it "Los permisos se envían a claude.ai · Conectada el 11 dic 2026" in 14px `#57524A`; "Desconectar" at the right); empty state inside the card; errors with `panel-alert` (`role="alert"`); "Conexión cerrada." as `role="status"`. Same layout on mobile (rows stack the button under the text below 768 px).
- Design change (decision 045): new screen not in the boards, built from existing components; no new token or component.

## Rules the server validates

- R-1: both routes require an admin session; `DELETE` also the same Origin (S-04).
- R-2: list and revoke work only under the session admin's id (`listUserGrants(adminId)`, `revokeGrant(id, adminId)`); no admin id in the request.
- R-3: after `DELETE`, `/mcp` answers 401 to that grant's access token at once, and its refresh token is refused at `/token`.
- R-4: `/mcp` answers 401 when the token's `connectedAt` is earlier than the admin's `password_changed_at`.
- R-5: answers carry the client name and redirect host as text only; no token, grant props or client secret (S-11).

## Security

| Threat | What is required here | Criterion |
| ------ | --------------------- | --------- |
| S-15 | Every grant listed and revocable with immediate effect; reset ends connections | CA-1, CA-3, CA-4, CA-5 |
| S-01 | Both routes 401 without session | CA-2 |
| S-04 | `DELETE` refuses a foreign Origin | CA-2 |
| S-11 / S-05 | No tokens or props in answers; client name shown as text | CA-1, CA-6 |
| A-7 | Admin id only from the session (routes) and the token (`/mcp`) | CA-3 |

## Acceptance criteria

- **CA-1:** Given an admin with two grants and another admin with one, when the first calls `GET /api/oauth/connections`, then only their two come back, newest first, with id, client name, redirect host and date, and nothing else (no props, token or secret).
- **CA-2:** Given no session, both routes answer 401; given a foreign Origin, `DELETE` answers 403 and the grant stays.
- **CA-3:** Given a connected client, when the admin deletes its grant, then `/mcp` answers 401 with the access token it had, `/token` refuses its refresh token, and the grant and its `token:` keys are gone from KV; deleting it again, or deleting another admin's grant id, answers 204 and changes nothing of the other admin.
- **CA-4:** Given a connection made before a password reset, when `create-admin.ts` resets that admin's password, then `/mcp` answers 401 to it; a connection made after the reset works; a grant without `connectedAt` keeps working while `password_changed_at` is NULL.
- **CA-5:** Given grants older than the last reset, when the admin lists connections, then those grants are revoked and not listed.
- **CA-6:** The screen lists connections, confirms inline before disconnecting, removes the row and shows "Conexión cerrada."; empty state and API errors show their texts; the nav item exists in the side bar and under "Más" with `aria-current` on this page.
- **CA-7:** (by hand) In production after the release: the panel lists Mario's Claude Desktop connection; "Desconectar" makes Claude Desktop lose the server; connecting again works.

## Tests

| Criterion | Test |
| --------- | ---- |
| CA-1 | `src/worker/routes/connections.test.ts` |
| CA-2 | `src/worker/routes/connections.test.ts` |
| CA-3 | `src/worker/routes/connections.test.ts` (full flow, then revoke) |
| CA-4 | `src/worker/mcp/mcp.test.ts`; `scripts/create-admin.test.ts`; `src/worker/routes/oauth.test.ts` (`connectedAt` in the props) |
| CA-5 | `src/worker/routes/connections.test.ts` |
| CA-6 | `src/web/admin/Conexiones.test.tsx`; `src/web/admin/AdminHome.test.tsx` (nav) |
| CA-7 | By hand, production: passed 2026-12-12 (v0.5.0) |

## Task plan

| Task | Files | Criteria | Risk | Done by | Depends on |
| ---- | ----- | -------- | ---- | ------- | ---------- |
| T1 | Migration (`password_changed_at`), `schema.ts`, `create-admin.ts`, `shared/oauth.ts` (`connectedAt`, contracts), `oauth/consent.ts`, `mcp/handler.ts`, `services/auth.ts` (+ tests) | CA-4 | High | Main session | — |
| T2 | `src/worker/oauth/grants.ts`, routes in `routes/oauth.ts` (+ tests) | CA-1, CA-2, CA-3, CA-5 | High | Main session | T1 |
| T3 | `src/web/admin/Conexiones.tsx`, `src/web/api/oauth.ts`, `App.tsx`, nav in `AdminHome.tsx` (+ tests) | CA-6 | Medium | `odd:implementador` (worktree) | T2 (contracts) |
| T4 | Docs (`mcp-instalacion.md`, `funcionamiento.md`, `seguridad.md`, `arquitectura.md`, `guia-tecnica.md`), `/odd:seguridad`, CA-7 after release | CA-7 | — | Main session | all |

## Decision at approval

How a password reset ends the admin's connections: **(a)**, decision 045.

- **(a) Chosen: `/mcp` compares dates.** Column `password_changed_at`; `/mcp` refuses connections made before it (R-4); the panel list deletes them when it sees them. Nothing new for the deploy token; works even if KV is down during the reset; one small migration.
- **(b) Discarded: the script deletes the grants in KV.** `create-admin.ts --remote` lists and deletes `grant:<admin>:*` and `token:<admin>:*` through Cloudflare's KV HTTP API. No migration and no change to `/mcp`, but the API token must also get "Workers KV Storage: Edit", and a failure halfway leaves some connections alive.

## Open questions that affect it

- None open. P-07 (free plan): the list reads at most a few KV keys; revoking writes ~3 deletes; `/mcp` keeps one D1 read per request.

## Implementation notes

- **T1 (main session):** migration `20261211195145_admins_password_changed_at`; `create-admin.ts` sets it on reset only (the login rehash, decision 027, doesn't); `approveConsent` puts `connectedAt` in the props; `/mcp` calls `mcpConnectionValid` (admin exists **and** connected after the last reset) in place of `adminExists`. The unused `findAdminEmailById` was replaced by `findAdminPasswordChange`. Equal times count as "before" (refused).
- **T2 (main session):** `src/worker/oauth/grants.ts` (`listConnections`, `revokeConnection`) over the library's `listUserGrants`, `lookupClient` and `revokeGrant`. The list uses the grant's own `createdAt` (seconds) for the date and for the reset check, so grants made before spec 025 are also cleaned once the admin resets. `GrantId` is strict (16 characters of the library's alphabet) because it goes inside a KV key. Tests live in a new `src/worker/routes/connections.test.ts` instead of `grants.test.ts` and `oauth.test.ts` (one file runs the whole flow against the real provider, app and MCP handler).
- **T3 (`odd:implementador`, worktree):** `Conexiones.tsx` (+ test), `listConnections` / `disconnect` in `src/web/api/oauth.ts` (+ tests), route, nav item and `IconLink`. No new CSS: shared `panel-row*`, `panel-alert`, `btn btn-danger btn-sm`. Differences from the spec: the client name uses `panel-row-title` (700, not 600) to keep the shared class; the empty state says "agrega el conector desde Claude Desktop" (no doc path in the UI); the nav item is in a new `MORE_SECTIONS` (side bar and the "Más" panel, not a tab), so the "Más" tab is not highlighted while its panel is closed. Reviewed without changes.
- **T4 (main session):** docs (`mcp-instalacion.md`, `funcionamiento.md` §6.1, `seguridad.md` S-15, `arquitectura.md` flow 4.2, `guia-tecnica.md`).
- **Security (`/odd:seguridad`, 2026-12-11):** no critical, high or medium. Low, fixed: the all-routes 401 test didn't include `/api/oauth/*` (since 017); now it does. Low, in Pending: the reset is timed by the operator's clock. `bun audit`: only the known esbuild dev advisory. Semgrep, gitleaks and OSV-Scanner run in CI on the PR.
- **Architecture:** respects A-1 to A-7. Routes reach KV only through `oauth/grants.ts` and D1 only through `services/auth.ts`; `src/worker/mcp/` still imports only `services/auth`.
- **Design:** respects design system v1 (shared classes and tokens only); the new screen is the decision 045 design change.
- **Checked by hand:** the screen in a real browser (desktop, local, 2026-12-11) and at 390 px (Mario, 2026-12-12); CA-7 in production (2026-12-12).

### Consumo

<!-- odd-consumo:rama:spec/025-mcp-connections -->
Rama `spec/025-mcp-connections` en este equipo (plugin odd 0.3.0). Lo actualizan solos los hooks de odd al terminar cada respuesta.

| Quién | Modelo | Respuestas | Entrada (sin caché + escritura) | Lectura de caché | Salida | Minutos activos | Costo estimado (USD) |
| ----- | ------ | ---------- | ------------------------------- | ---------------- | ------ | --------------- | -------------------- |
| Sesión principal | claude-opus-5-5 | 96 | 403,552 | 16,014,657 | 60,114 | 39 | $6.42 |
| odd:implementador: Spec 025 T3: Conexiones screen | claude-sonnet-5-5 | 10 | 38,070 | 311,419 | 12,679 | 4 | $0.25 |
| **Total** | claude-opus-5-5 | 96 | 403,552 | 16,014,657 | 60,114 |  | $6.42 |
| **Total** | claude-sonnet-5-5 | 10 | 38,070 | 311,419 | 12,679 |  | $0.25 |

**Costo estimado total:** $6.68 (precios del 2026-12-02 de `.claude/odd-precios.json`).
<!-- odd-datos:{"tipo":"rama","rama":"spec/025-mcp-connections","carril":null,"version":"0.3.0","desde":"2026-12-11T18:41:24.507Z","respuestas":106,"entrada":242,"escrituraCache":441380,"lecturaCache":16326076,"salida":72793,"minutos":39,"costo":6.675846300000001,"porModelo":{"claude-opus-5-5":{"respuestas":96,"entrada":222,"escrituraCache":403330,"lecturaCache":16014657,"salida":60114},"claude-sonnet-5-5":{"respuestas":10,"entrada":20,"escrituraCache":38050,"lecturaCache":311419,"salida":12679}}} -->
<!-- /odd-consumo:rama:spec/025-mcp-connections -->
