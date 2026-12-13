# Progress

At the end of every work session, write here what was done and what is next. Most recent on top. XS changes take a single line.

Format:

```markdown
## YYYY-MM-DD — What was done (branch `…`)

- **Done:** …
- **Tests:** how many pass; lint, format and types.
- **Security:** result of `/odd:seguridad`, or why it was not run.

**Untested:** …

**Next:** …
```

## 2026-12-12 — Main-flow end-to-end test, minimum fixed M-3 (XS, branch `cambio/main-flow-test`)

- `src/worker/main-flow.test.ts`: Claude finds and proposes through `/mcp` (OAuth token) → the catalog doesn't change → the admin confirms in the panel → the public catalog shows the new price and the Bitácora the change. Test only; no code changed. Goes with decision 056 (PR #68).

## 2026-12-12 — odd 0.4.0 adopted (branch `docs/odd-0.4-adopt`)

- Plugin odd 0.2.0 → 0.4.0; `/odd:init adoptar`: profile production with the minimum fixed (decision 056), main flow named in `funcionamiento.md` §1.1, spec templates ask about the minimum fixed. **Next:** the end-to-end test of the main flow (M-3), in its own PR.

## 2026-12-12 — Version 0.9.2 released; CA-12 of specs 027 and 029; Dependabot (branch `docs/close-0.9`)

- **Release:** tag `v0.9.2` on the merge of PR #66 (fix 004); release run 49040878014 green after Mario's approval. Restore point: D1 bookmark `00000064-00000000-0000513f-45e6b83a6235632e4bc1941ed5e87126`. No migrations. Health check passed; catalog and `/admin/propuestas` 200; `/api/admin/proposals` and `/mcp` 401 without credentials; HSTS present.
- **CA-12 of specs 027 and 029** (Mario): all good. Every spec of the map is Done and checked in production.
- **Dependabot PR #44** merged by Mario (not released): Biome 2.6.10, workers-types, Vite 8.4.2, Wrangler 4.172.0 (dev) and `@modelcontextprotocol/server` 2.5.0 (runtime: the MCP server). CI on `main` green; `bun audit` only the known esbuild dev advisory.

**Next:** with the next release, check from Claude Desktop that the MCP tools still work (`@modelcontextprotocol/server` 2.5.0). Open: P-07 (MCP CPU, accepted), P-17 (brand name on the header), P-18 ($5 rounding on cheap parts, pending debt).

## 2026-12-12 — Version 0.9.1 released; fix 004 (branch `fix/004-sticky-panel-header`)

- **Release:** tag `v0.9.1` on the merge of PR #64 (fix 003); release run 49038975823 green after Mario's approval. Restore point: D1 bookmark `00000060-00000000-0000513f-2a45cba6ed9495bb5bb8e2185be7de0c`. No migrations. Health check passed; catalog, `/admin/propuestas` 200; `/api/admin/proposals` and `/mcp` 401 without credentials; HSTS present.
- **Fix 004 (card, S):** Mario saw the side bar end short of the bottom after scrolling on desktop. From 1024 px the top bar is sticky and the side bar sits below it; phones unchanged (decision 055, design change). PR opened.

**Next:** merge fix 004 and release 0.9.2; CA-12 of specs 027 and 029.

## 2026-12-12 — Version 0.9.0 released; fix 003 (branch `fix/003-proposals-headings`)

- **Release:** tag `v0.9.0` on the merge of PR #62; release run 49036406848 green after Mario's approval. Restore point: D1 bookmark `0000005e-00000000-0000513f-4a7ba4475c0d6af34f3f7ebef5ff8246` (2026-12-12, kept 7 days). Migration applied: `20261212210537_new_and_deactivation_proposals.sql`. Health check passed. Verified: catalog and `/admin/propuestas` 200; `/api/admin/proposals` without a session 401; `/mcp` without a token 401; HSTS present.
- **CA-12 of 027 and 029** (Mario, in progress): Claude created a new-product and a deactivation proposal; both show in the panel.
- **Fix 003 (card, S):** Mario saw the kind headings stuck to the left edge and price batches without a heading. Headings padded like the rows; "Cambios de precio" heading added; counts on every heading. PR opened.

**Next:** merge fix 003 and release it as 0.9.1; finish CA-12 of 027 and 029.

## 2026-12-12 — Spec 029: review new products and deactivations in the panel (branch `spec/029-review-new-and-deactivation`)

- **Done:** Mario approved spec 029 (decision 054). API: approve a new product (brand picked or created, margin or sell price; part + `create` audit + proposal in one batch), approve a deactivation (`deactivate` audit), reject either, mixed batches; the pending count covers every kind. Screen: "Productos nuevos" and "Bajas" in "Propuestas por revisar" (T2 by `odd:implementador`; the first run was cut by the usage limit and redone). Docs. PR opened.
- **Tests:** 615 pass. Types, Biome and build pass.
- **Security:** `/odd:seguridad`: no critical, high or medium.

**Untested:** the screen in a browser; CA-12 of 027 and 029 by hand after 0.9.0.

**Next:** merge; release 0.9.0 (specs 027, 028, 029; migration `new_and_deactivation_proposals`); CA-12 of 027 and 029.

## 2026-12-12 — Spec 027: new-product and deactivation proposals from Claude (branch `spec/027-mcp-new-and-deactivation-proposals`)

- **Done:** Mario decided 0.8.1 isn't released alone: spec 028 ships with 0.9.0. Spec 027 split (Claude side here, panel review in 029) and approved (decision 053: possible duplicates warned, not blocked). Migration `new_and_deactivation_proposals`; `proponer_alta`, `proponer_baja`, `listar_propuestas` by kind, `bajaPendiente` in `obtener_detalle`; 24-hour limit across kinds. Docs. PR opened.
- **Tests:** 592 pass. Types, Biome and build pass. Migration applied locally.
- **Security:** `/odd:seguridad`: no critical, high or medium.

**Untested:** CA-12 by hand after 0.9.0.

**Next:** merge; spec 029 (review new products and deactivations in the panel); then release 0.9.0 with 027, 028 and 029.

## 2026-12-12 — Version 0.8.0 released; CA-12 of spec 014

- **Release:** tag `v0.8.0` on the merge of PR #58; release run 49023924872 green after Mario's approval. Restore point: D1 bookmark `00000057-00000000-0000513f-427599c37b5fd196fc5a77fc02aba052` (2026-12-12, kept 7 days). No migrations. Health check passed. Verified: catalog 200, `/admin/propuestas` 200, `/api/admin/proposals` without a session 401, `/mcp` without a token 401, HSTS present.
- **CA-12 of spec 014** (Mario, by hand): one Toledo proposal rejected, the other applied; a price by value from Claude also worked.

## 2026-12-12 — Spec 028: visible "Buscar" label, capitalized Claude text (branch `spec/028-panel-text-polish`)

- **Done:** Mario asked, after seeing 0.8.0: "Buscar" visible above the search field of Refacciones (design change, decision 052) and Claude's origin, reason and Bitácora origin text shown with a capital first letter. Mini-spec M approved in chat. PR opened.
- **Tests:** 577 pass. Types, Biome and build pass.
- **Security:** not run (display only).

**Untested:** alignment in a real browser.

**Next:** merge; release 0.8.1 with this; spec 027.

## 2026-12-12 — Spec 014: review and approve price proposals (branch `spec/014-proposal-review`)

- **Done:** Mario chose 014 before 027 and approved it (decision 051). API `GET /api/admin/proposals`, `/count`, approve/reject per proposal and per batch (`services/approval.ts`, `db/approvals.ts`: one D1 batch, guarded by the part's stamp, audited); screen "Propuestas por revisar" with editable sell price, navigation count and banner in Refacciones (T3 by `odd:implementador`). Docs. PR opened.
- **Tests:** 574 pass. Types, Biome and build pass. Checked against the local Worker over HTTP (approve with a typed price, approve twice, reject, Bitácora, public price).
- **Security:** `/odd:seguridad`: no critical, high or medium.

**Untested:** CA-12 by hand after the release (screen in the browser, 390 px).

**Next:** merge; release 0.8.0 (no migration); CA-12 with the Toledo proposals. Then spec 027.

## 2026-12-12 — Version 0.7.0 released (branch `docs/release-0.7.0`)

- **Done:** tag `v0.7.0` on the merge of PR #55; release run 49019396932 green after Mario's approval. Restore point: D1 bookmark `00000054-00000000-0000513f-69b1541cd173395ec5150b03df0c53e6` (2026-12-12, kept 7 days). Migration applied: `20261212194420_proposals.sql`. Health check passed.
- **Verified in production:** catalog 200; `/api/oauth/connections` without a session 401; `POST /mcp` without a token 401; `Strict-Transport-Security` present.
- **CA-12 of spec 019** (Mario, by hand): "raise the Toledo opresores 10 %" → one batch of two sell-price proposals ($25.00 → $30.00, the $5 rounding of decision 011 makes it +20 % on cheap parts); `listar_propuestas` lists them; catalog unchanged. The proposals wait for spec 014 (no panel screen yet).

**Next:** spec 014 (Mario chose it before 027). The $5 rounding on cheap parts is recorded as pending debt P-18.

## 2026-12-12 — Spec 019: MCP price proposals (branch `spec/019-mcp-price-proposals`)

- **Done:** Mario answered P-15 (decision 049: an unknown brand is kept as text) and split 019: price proposals here, new products and deactivations in the new spec 027. Spec 019 approved (decision 050: all or nothing per call, inactive parts refused, 24-hour limit). Migration `proposals` (`proposal_batches`, `price_proposals`), `proponer_cambio_precio`, `listar_propuestas`, pending proposals in `obtener_detalle`; docs. PR opened.
- **Tests:** 538 pass. Types, Biome and build pass. Migration applied locally.
- **Security:** `/odd:seguridad`: no critical, high or medium; one low in Pending (simultaneous calls can pass the daily count).

**Untested:** CA-12 by hand after the release.

**Next:** merge; release 0.7.0 (runs the `proposals` migration); CA-12. Then spec 027, then 014.

## 2026-12-12 — Version 0.6.0 released (branch `docs/release-0.6.0`)

- **Done:** tag `v0.6.0` on the merge of PR #52; release run 49015861750 green after Mario's approval. Restore point: D1 bookmark `0000004e-00000000-0000513f-1c3da6cd5f6b6177344d1189ab9ac2ab` (2026-12-12, kept 7 days). No migrations. Health check passed.
- **Verified in production:** catalog 200; `/api/oauth/connections` without a session 401; `POST /mcp` without a token 401; OAuth metadata and `Strict-Transport-Security` present.
- **CA-12 of spec 018** (Mario, by hand): Claude Desktop found a real part from an abbreviated note ("Opres All 3*3"). One call used **87 ms CPU** (outcome `ok`), far over the free plan's 10 ms; Mario accepts it for now (decision 048; P-07 stays open).

**Next:** spec 019 (proposal tools); it needs P-15 answered.

## 2026-12-12 — Spec 018: MCP read tools (branch `spec/018-mcp-read-tools`)

- **Done:** Mario approved spec 018 (decision 047: tool search tolerant to abbreviations and spelling, at least half of the typed words). `buscar_refaccion` and `obtener_detalle` on `/mcp`, read service `partLookup`, contracts in `shared/mcp.ts`; docs (`funcionamiento.md` §6.2, `mcp-instalacion.md`, `arquitectura.md`, `guia-tecnica.md`). PR opened.
- **Also:** Mario checked the "Conexiones MCP" screen at 390 px: all good (spec 025 has nothing left by hand).
- **Tests:** 515 pass. Types, Biome and build pass. Search CPU measured locally with 1,000 parts: 2–5 ms warm, 5–7 ms first call (P-07).
- **Security:** `/odd:seguridad`: no critical, high or medium; one low in Pending (each search reads the whole `parts` table).

**Untested:** CA-12 by hand after the release (search from Claude Desktop; CPU time of a call in production).

**Next:** merge, release 0.6.0, CA-12; then spec 019 (needs P-15 answered).

## 2026-12-12 — Version 0.5.0 released (branch `docs/release-0.5.0`)

- **Done:** tag `v0.5.0` on the merge of PR #49; release run 48885408378 green after Mario approved the `production` environment. Restore point: D1 bookmark `00000043-00000000-0000513f-e22ff7606154640671027106ada2e96f` (taken 2026-12-12 18:17 UTC, kept 7 days). Migration applied: `20261211195145_admins_password_changed_at.sql`. Health check passed.
- **Verified in production:** catalog home 200; `/api/oauth/connections` without a session 401; OAuth metadata names `/oauth/authorize`, `/token` and `/register`; `POST /mcp` without a token 401 with `WWW-Authenticate`; `Strict-Transport-Security` present.

- **CA-7 of spec 025 passed** (Mario, by hand): the panel listed the Claude Desktop connection; "Desconectar" made Claude ask to sign in again; reconnecting worked and the new connection showed after reloading the screen (the list loads once when the screen opens). Claude finds no tools yet: expected, the first one comes with spec 018.

**Untested:** the panel at 390 px.

**Next:** spec 018 (then 019, which needs P-15, then 014).

## 2026-12-11 — Specs 025 and 026 merged (branch `docs/close-025-026`)

- PR #46 (spec 025) and PR #47 (spec 026) merged; both marked Done. Next: release (migration `admins.password_changed_at` runs in the workflow), then CA-7 of spec 025 by hand, then spec 018.

## 2026-12-11 — Spec 026: the panel opens on Refacciones (branch `spec/026-admin-landing`)

- **Done:** `/odd:cambio` classified it as M. Mario saw the spec 021 placeholder at `/admin` and approved sending `/admin`, the login and the logo to `/admin/refacciones` (decision 046). Placeholder page removed. PR opened.
- **Tests:** 495 pass after merging `main` (spec 025) into the branch; conflicts in `AdminHome.tsx` (imports) and the docs resolved keeping both sides. Types, Biome and build pass.
- **Security:** not run: web routing only.

**Untested:** the redirect in a real browser.

**Next:** merge this PR (PR #46 is merged); release; CA-7 of spec 025.

## 2026-12-11 — Spec 025 implemented (branch `spec/025-mcp-connections`)

- **Done:** T1 (reset ends connections: `password_changed_at`, `connectedAt`, `/mcp` check), T2 (`GET` / `DELETE /api/oauth/connections`, `oauth/grants.ts`), T3 (screen "Conexiones MCP", by `odd:implementador`, reviewed), T4 (docs). PR opened.
- **Tests:** 492 pass. Types, Biome and build pass. Migration applied locally.
- **Security:** `/odd:seguridad`: no critical, high or medium; one low fixed (all-routes 401 test now covers `/api/oauth/*`), one low in Pending (reset timed by the operator's clock).

**Untested:** CA-7 by hand in production; the screen in a real browser and at 390 px.

**Next:** Mario reviews the PR; release (the migration runs in the workflow); CA-7 by hand; then spec 018.

## 2026-12-11 — Spec 025 written and approved (branch `spec/025-mcp-connections`)

- **Done:** spec 025 ("Conexiones MCP") drafted as L (was M in the index: new functionality in MCP OAuth) and approved by Mario with option (a): a password reset ends connections by date (`password_changed_at` vs the grant's `connectedAt`), decision 045 (also the design change for the new screen). Index and `diseno/LEEME.md` updated.
- **Tests:** no code yet.
- **Security:** not run (no code yet).

**Next:** implement spec 025: T1 (migration, reset script, `connectedAt` in props, `/mcp` check), T2 (`oauth/grants.ts` and routes), T3 (screen, `odd:implementador`), T4 (docs, `/odd:seguridad`).

## 2026-12-11 — Release 0.4.0 (`/odd:publicar`, branch `publicar/v0.4.0`)

- **Release 0.4.0:** spec 017 (MCP base with OAuth), decisions 041–044. PR #43, tag `v0.4.0` on `5bbb6b0`, run [48847038590](https://github.com/Luisander2651/refaccionaria-ia-functional-calling/actions/runs/48847038590), approved by Mario.
  - Restore point: `00000019-00000000-0000513e-709c18c7c65d4b285bddd6e321012914` (kept 7 days). No migrations. Worker version `ae0892ce-d1a8-4f8e-ad3f-c97806f6deab`, with `OAUTH_KV` and `RATE_LIMIT_MCP`. Bundle 332 KiB gzip. Health check passed.
  - Verified: OAuth metadata 200 naming `/oauth/authorize`, `/token`, `/register` and S256; resource metadata names `/mcp`; `POST /mcp` without token 401 with `WWW-Authenticate` and HSTS; `/register` with a foreign redirect 400 (decision 044); `/oauth/authorize` 200 (the app); `/api/oauth/request` 401 without session; health, home, `/admin/login` and the catalog 200; `/api/auth/me` 401.

- **CA-11 passed** (Mario): Claude Desktop connected to production with no tools. `mcp-instalacion.md` is no longer a draft. Found while checking the KV keys: revoking needs the grant **and** its `token:` keys, because the library checks an access token by its own key (doc fixed; spec 025 uses the library's `revokeGrant`).

**Untested:** the authorize page at 390 px.

**Next:** spec 025 ("Conexiones MCP": list and revoke connections; revoke all on password reset).
## 2026-12-11 — Spec 017 T6: docs and security review (branch `spec/017-mcp-base`)

- **Done:** `arquitectura.md` (component, flow 4.2 redrawn, KV row), `seguridad.md` (S-10, S-14, S-15), `deploy.md` (one-time step 8: the `OAUTH_KV` namespace; MCP checks after release), `guia-tecnica.md` and `funcionamiento.md` §6.1. `/odd:seguridad`: no critical or high; the medium (a stranger's client could get an approval while the card says "Claude Desktop") fixed with decision 044 (only `claude.ai` / `claude.com` redirects register); one low in Pending (KV writes from many IPs).
- **Tests:** 468 pass. Types, Biome and build pass.

**Untested:** CA-11 (Claude Desktop against production), the authorize page in a real browser and at 390 px.

- **Later the same day:** PR #42 opened. Mario created the production `OAUTH_KV` namespace; its id is in `wrangler.jsonc` (tested). `main` (decision 041) merged into the branch; conflicts in `decisiones.md`, `seguridad.md` (S-10) and `consumo.md` resolved.

**Next:** Mario reviews PR #42; after merge, release and CA-11 by hand. Then spec 025 (Conexiones MCP).

## 2026-12-11 — Spec 017 T2 and T3 (branch `spec/017-mcp-base`)

- **Done:** T2 (`/api/oauth/request`, `approve`, `deny`; consent on the library's helpers) and T3 (the MCP server at `/mcp`: stateless, empty `tools/list`, admin must exist, 60/min per token). New dependency `@modelcontextprotocol/server` 2.4.0. T4 (the page "Conectar Claude Desktop") by `odd:implementador`, reviewed and merged; `redirectTo` limited to http(s) in review.
- **Tests:** 468 pass. Types, Biome and build pass.

**Untested:** the authorize page in a real browser and at 390 px.

**Next:** T6 (docs, `/odd:seguridad`, production KV, CA-11 by hand).

## 2026-12-11 — Spec 017 T1 and T5 (branch `spec/017-mcp-base`)

- **Done:** T1, the OAuth provider as the Worker entry (discovery, `/register`, `/token`, the token check on `/mcp`; `OAUTH_KV`, `RATE_LIMIT_MCP`). T5 by `odd:auxiliar`: install doc draft, `ANTHROPIC_API_KEY` removed. Differences from the plan are in the spec's implementation notes.
- **Decision 043** (Mario): `/register` and `/token` limited to 10/min per IP on the login binding with their own key (done, tested); `POST /api/oauth/deny` and the redirect host on the consent card (for T2 and T4). Spec updated.
- **Tests:** 435 pass. Types and Biome pass (the two known CSS warnings).
- **Security:** not run yet (T6).

**Untested:** everything against real Cloudflare (KV in production, Claude Desktop): CA-11.

**Next:** T2 (`/api/oauth/*`) and T3 (MCP handler), and after them T4 (screen).

## 2026-12-09 — Release 0.3.0 (`/odd:publicar`, branch `publicar/v0.3.0`)

- **Release 0.3.0:** specs 004–010, 022, 023, 024 and fix 002. PR #38, tag `v0.3.0` on `0f3f475`, run [48408718822](https://github.com/Luisander2651/refaccionaria-ia-functional-calling/actions/runs/48408718822), approved by Mario.
  - Restore point: `0000000d-00000000-0000513c-d28de04b0ff87a1e6344cb495591961e` (kept 7 days). Six migrations applied (audit log + triggers, brands, parts, `search_key`, `updated_at` indexes). Worker version `5fc123c1-9a00-4c2f-b25b-861e77b42618`, with the three rate-limit bindings. Health check passed.
  - Verified: home and `/admin/login` 200; `/api/catalog/parts` 200 with an empty list (no brands or parts in production yet) and HSTS; `/api/catalog/brands` empty; unknown part 404; `/pieza/<id>` 200 (the app); `/api/admin/parts` and `/api/auth/me` 401 without a session.
  - **Not confirmed:** the catalog limit (spec 023 CA-1 in production). 35 and then 60 requests from one IP right after the deploy all answered 200, though the deploy log lists `RATE_LIMIT_CATALOG (30 requests/60s)`. Same as release 0.2.0, when the login limit let the first 28 attempts through right after the deploy and worked later (counts are approximate and per Cloudflare location). Retry later; if it still never answers 429, it becomes a fix.

**Untested:** reload CPU and rows read in production (`wrangler tail` and the D1 metrics, needs Mario's Cloudflare login).

**Same day, limits checked again:** with IPv4 forced and Mario's `wrangler tail`, 40 catalog requests in ~22 s all "Ok", no `rate_limit_unavailable`; 135 `/api/health` also passed. Decision 041: the per-minute limits are best effort (Accepted risks); the catalog relies on its cache and the login on the D1 lockout. `wrangler tail --format pretty` doesn't show CPU: check it in the dashboard (Workers → Metrics).

**Next:** Mario loads the real brands and parts in the panel. Then Phase 4: spec 017 (MCP base).
## 2026-12-09 — Spec 024 public catalog cache in the Worker (branch `spec/024-catalog-cache`)

- **Done:** PR #36 (spec 010) merged, marked Done. Spec 024 approved by Mario (his proposal); decision 040: the public catalog is served from a memory copy per Worker instance, reloaded only when `max(updated_at)` of parts or brands changes, or every 60 s; migration with two `updated_at` indexes. CA-5 changed with Mario while coding (no shared loads between requests). Measured with 1,000 parts: reload ~1.5 ms CPU, search ~0.3 ms.
- **Tests:** 419 pass. Types and Biome pass. Local migration applied.
- **Security:** no findings; S-17 leaves Pending.

**Untested:** production rows read and CPU (next release, `wrangler tail`).

**Next:** Mario reviews the PR. Then release 0.3.0 (specs 004–010, 022–024) with `/odd:publicar`, or Phase 4 (spec 017, MCP base).
## 2026-12-09 — Spec 010 product page (branch `spec/010-product-page`)

- **Done:** PR #35 (spec 023) merged and marked Done; branch `spec/009-public-search` deleted (its code was the same as `main`; #34 had merged into it after #33 landed). Spec 010 approved by Mario; decision 039 (design change: brand, name and price only). `GET /api/catalog/parts/:id` and the page `/pieza/<id>`; catalog rows are links. Mario proposed caching the catalog in the Worker's memory, reloaded only when parts or brands change (with a 60 s safety reload): next spec, 024.
- **Tests:** 413 pass. Types, Biome and build pass.
- **Security:** no findings.

**Untested:** 390 px in a real browser.

**Next:** Mario reviews the PR. Then draft spec 024 (Worker cache of the public catalog: version check of one row, full reload only on change, 60 s safety; index migration on `updated_at`).
## 2026-12-09 — Spec 023 catalog request limit 30/min (branch `spec/023-catalog-rate-limit`, on top of 009)

- **Done:** after the S-17 finding, Mario gave the catalog size (500–1,000 parts) and approved spec 023 (M); decision 038 changes 026: `/api/catalog/*` counts on its own binding `RATE_LIMIT_CATALOG`, 30/min per IP. Checked by hand: 30 × 200 then 429, the rest of the API unaffected.
- **Tests:** 398 pass. Types and Biome pass.
- **Security:** no findings.

**Untested:** the third binding in production (next release).

**Next:** merge PR #33 (009), then this PR (it retargets to `main`). Then spec 010.
## 2026-12-09 — Spec 009 public catalog search (branch `spec/009-public-search`)

- **Done:** spec 009 approved by Mario; decision 037 (search ignores accents and needs every word, with a derived `search_key` column; no updated date; no detail panel). `GET /api/catalog/parts` and `/api/catalog/brands` (public, GET only, `PublicPart` allow-list); `search_key` migration with backfill; "Consulta de precios" at `/` (screen by `odd:implementador`). In review: back button, the screen moved out of Vite's static folder `src/web/public/` (it copied sources to `dist`).
- **Tests:** 392 pass. Types, Biome (two known CSS warnings) and build pass. Local migration applied.
- **Security:** one medium, new S-17 (each search scans `parts`; free D1 daily reads); mitigated (one scan per search) and kept in Pending.

**Untested:** 390 px in a real browser (Chrome stays at 1920 px); check in DevTools.

**Next:** Mario reviews the PR and 390 px. Then spec 010 (product page; rows become links).
## 2026-12-08 — Spec 022 login and panel on design system v1 (branch `spec/022-design-system-v1`)

- **Done:** tokens and Barlow fonts; shared components; v2 frame (side bar from 1024 px, tab bar with "Más" on phones); login with "Gutiérrez" and "¡Qué gusto verte!"; Refacciones table and phone cards; part form in two columns; Bitácora by day; Marcas counts in "piezas". T3 and T4 by agents in parallel. CA-12 by hand. `/odd:seguridad`: no findings.
- **Next:** merged (PR #31) and marked Done. Next: spec 009 (public catalog) on design system v1.
- **Untested:** 390 and 1024 px only with a static render of the same markup and CSS (Chrome kept the window at full width; the CSP forbids framing the local site). Open question: Marcas' lead still says "Cada refacción pertenece a una marca…" (panel vocabulary keeps "refacción"; left as is).

## 2026-12-08 — Design v2 ("rotulado") and design system v1 (branch `docs/diseno-2026-12-08`)

- **Done:** `/odd:diseno actualizar` with the prototype's page "Versión 2 (rotulado)": `diseno/prototipo/` now holds the `V2-*` boards (v1 removed; git history keeps it). Wrote `diseno/sistema-de-diseno.md` v1 · Rotulado from the extractor (`scripts/diseno-extraer.ts`) and Mario's answers (principles, vocabulary, two title sizes). Decision 034: v2 is the reference; tab bar on phones; brand "Gutiérrez" and "¡Qué gusto verte!"; the catalog stays public.
- **Adopted** the updated odd plugin (`/odd:init adoptar`, decision 035): design system cited in `CLAUDE.md` and the spec templates; the profile's board-comparison rule replaced by the plugin's design review.
- **Next:** one spec (via `/odd:cambio`) that moves the done screens (login, panel frame, Bitácora, Marcas, Refacciones, part form) to design system v1; then spec 009 against v2.
- **Untested:** nothing built; the boards were read as markup (they need the Claude Design runtime to render).

## 2026-12-08 — Spec 008 parts in the panel ready for PR (branch `spec/008-parts-crud`)

- **Done:** list, quick price edit, part form, deactivate/reactivate, guarded audit (decision 032), on the design's panel pieces after fix 002. CA-12 checked by hand in `bun run dev`: two creations (margin and sell price), quick price edit, rename, brand change, deactivate, reactivate, all six in the Bitácora. `/odd:seguridad`: no findings.
- **Next:** merged (PR #28) and marked Done. Next in the index: spec 009 (public search by name and brand filter), phase 3.
- **Untested:** 390 px only with a static render of the same markup and CSS (Chrome would not narrow the window). `bun run dev` serves the build from its start: after changing screens run `bun run build`.

## 2026-12-08 — Fix 002: panel screens follow the design (branch `fix/002-panel-design`)

- **Done:** Mario saw the panel drift from the design (lists not inside one card, filters loose, text buttons, plain header). Fix 002 builds the design's pieces once (`panel-*` classes in `admin.css`, `Icons.tsx`) and moves the frame, Bitácora and Marcas onto them. Decision 033: header with the design's logo and the brand tag "Refaccionaria Gutiérrez". New rule in `.claude/odd.md`: compare each screen with its board before the PR.
- **Next:** merge the fix; then spec 008 merges `main` and moves Refacciones and the part form onto the same pieces (list bar, icon buttons, quick edit as a yellow row, form section cards, breadcrumb, bottom action bar) before its CA-12 hand check and PR.
- **Untested:** checked with a static render at 1440 px and 390 px; not yet in `bun run dev` with real data.

## 2026-12-08 — Spec 007 brand screen implemented (branch `spec/007-brand-screen`)

- **Done:** spec 006 closed (Done). Spec 007 approved by Mario: routes `/api/admin/brands` (list with part counts, create, rename, delete only without parts) and the "Marcas" screen with its nav link.
- **Tests:** all pass. Types, Biome (two known CSS warnings) and build pass. Flow checked by hand in `wrangler dev`.
- **Security:** no findings.

**Untested:** 390 px and 1440 px of "Marcas" and "Bitácora" (check in DevTools).

**Next:** Mario reviews the PR. Then spec 008 (part CRUD, audited).

## 2026-12-08 — Spec 006 parts and price rules implemented (branch `spec/006-parts`)

- **Done:** spec 005 closed (Done). Spec 006 approved by Mario; decision 031 (integer cents and hundredths of a percent; limits $0.01–$1,000,000, margin 0–1,000 %, changes −90 % to +1,000 %; rounding). `shared/pricing.ts` with every price rule, `shared/parts.ts` (admin and public contracts), table `parts` with database checks and the FK to brands.
- **Tests:** 237 pass. Types, Biome and build pass. Local migration applied.
- **Security:** no findings.

**Next:** Mario reviews the PR. Then spec 007 (brand screen) and 008 (part CRUD), or 009 (public search).

## 2026-12-08 — Spec 005 brands implemented (branch `spec/005-brands`)

- **Done:** spec 004 closed (Done; Mario's 390/1440 px check not confirmed yet). Spec 005 approved by Mario; decision 030: brand names are the same brand ignoring capitals, accents and spaces (unique `name_key`). Table `brands`, migration, brand service (list, get, find by name, create, rename) and contracts. No screen or route yet (spec 007).
- **Tests:** all pass. Types, Biome and build pass. Local migration applied.
- **Security:** no findings.

**Next:** Mario reviews the PR. Then spec 006 (parts and price rules).

## 2026-12-08 — Spec 004 audit log implemented (branch `spec/004-audit-log`)

- **Done:** spec 004 raised to L (audit log is high risk) and approved by Mario; decision 029 (append-only by triggers; design change for "Bitácora": no CSV, Desactivación/Reactivación, "Propuesta de Claude"). Table `audit_log` with two migrations (generated + custom triggers), `auditStatement` for the batches of specs 008 and 014, `GET /api/admin/audit` with filters and pages of 50, "Bitácora" screen and nav link (built by `odd:implementador` in parallel).
- **Tests:** 206 pass. Types, Biome and build pass. Checked by hand in `wrangler dev` with 60 local sample entries.
- **Security:** no findings.

**Untested:** 390 px and 1440 px of the new screen (check in DevTools).

**Next:** Mario reviews the PR and the layouts. Then spec 005 (brands).

## 2026-12-08 — Release 0.2.1; login CPU accepted as a risk (branch `docs/login-cpu-riesgo`)

- **Release 0.2.1** (fix 001 only): PR #21, tag `v0.2.1` on `27b8941`, run [48116664398](https://github.com/Luisander2651/refaccionaria-ia-functional-calling/actions/runs/48116664398), approved by Mario. Restore point `00000007-00000000-0000513b-884468b7612966a95903b4e78fe17b13`; no migrations; Worker version `5ff6e592-7054-442f-ae0f-9e42011634a2`; health check passed.
- **Checked:** the production admin's hash was rehashed to 25,000 at its first login (Mario read `password_iterations` with a read-only `wrangler d1 execute`). With `wrangler tail`: correct logins 14–22 ms of CPU (median 17, 7 samples), `me` 1–3 ms, `logout` 2–4 ms. Halving the iterations didn't lower the login.
- **Decision 028:** the login's CPU over 10 ms is accepted as a low risk (`seguridad.md`, Accepted risks) and watched for "exceeded CPU" (1102) in the Worker logs.

**Next:** spec 004 (audit log) or 005 (brands), per the index. Open low items in Pending: the lockout's IPv6 key (a fix), logins spread over many IPs (to accept or not).

## 2026-12-08 — Release 0.2.0 and fix 001 login CPU (branches `publicar/v0.2.0`, `fix/001-login-cpu`)

- **Release 0.2.0** (`/odd:publicar`): specs 002, 020, 021 and 003. PR #19, tag `v0.2.0` on `71d6718`, run [48108228714](https://github.com/Luisander2651/refaccionaria-ia-functional-calling/actions/runs/48108228714), approved by Mario.
  - Restore point: `00000003-00000000-0000513b-d6e6b4fba7758a6a886a221042cc34d4` (kept 7 days). Migrations `0002_auth.sql` and the Drizzle baseline applied. Worker version `d69804ba-1b31-4a0a-8bc5-f7fea5308bae` with both rate-limit bindings: **the binding works on the free plan**.
  - Verified: health check; `/admin/login` 200 with HSTS and CSP; `/api/auth/me` 401 without a session.
  - Production admin created by Mario with `create-admin --remote` and a temporary D1-only token, deleted afterwards.
  - Spec 003 CA-8: the login limit answers 429 in production (checked by Mario and in `wrangler tail`). The first 28 test logins right after the deploy were not limited (counts are approximate and spread out, or the config hadn't reached every location); they left 28 failed-attempt rows with `verificacion-limite-N@example.com` emails, cleaned up by the 24 h housekeeping.
  - Spec 002 CA-12 **failed**: production logins took 11–18 ms of CPU (limit 10 ms).
- **Fix 001** (full, approved by Mario): PBKDF2 to 25,000 iterations and rehash at login (decision 027). Mario asked about moving to Supabase; recommended staying (the CPU limit is the Worker's, D1 batches are atomic, Supabase free would lose the restore point and may pause); not recorded as an open question.
- **Tests:** 171 pass. Types and Biome pass.
- **Security:** fix 001 review without new findings.

**Untested:** production CPU after the fix, and the one-time rehash login: release 0.2.1 and `wrangler tail`.

**Next:** Mario merges the fix 001 PR; release 0.2.1 with `/odd:publicar`; log in once and check CPU with `wrangler tail`.

## 2026-12-08 — Spec 003 request rate limits implemented (branch `spec/003-rate-limits`)

- **Done:**
  - Spec 003 raised from M to L (new functionality in login, high risk) and approved by Mario. Decision 026 answers P-04: Workers Rate Limiting binding; login 10/min and the rest of `/api` 120/min per IP (IPv6 by /64); `/mcp` 60/min per token in spec 017.
  - Middleware first on `/api/*`: 429 `rate_limited` with `Retry-After: 60` before the Origin check, the body or any service; fail open with one log line without the IP. Login screen message "Demasiados intentos seguidos. Espera un minuto y vuelve a intentarlo."
  - Docs: `arquitectura.md` (§4.1, §5, §7), `seguridad.md` (S-02, S-10, Pending), `guia-tecnica.md` §6, P-04 answered.
- **Tests:** 170 pass. Types, Biome and build pass. Checked by hand in `wrangler dev` (API and screen).
- **Security:** one medium fixed (IPv6 rotation inside a /64); two low in Pending (lockout's IPv6 key; logins from many IPs, for Mario to accept or not).

**Untested:** the bindings on the free plan in production (CA-8): confirmed by the next deploy.

**Next:** Mario reviews the PR. Then release 0.2.0 (specs 002, 020, 021, 003) with `/odd:publicar`; after it, the production admin with `--remote`, CA-12 of spec 002 and CA-8 of this spec.

## 2026-12-08 — Spec 021 closed (XS, branch `docs/close-021`)

- **Done:** PR #15 (close specs 002 and 020) and PR #16 (spec 021) merged. Spec 021 marked Done. After review Mario found the seal above the form between 900 and 950 px; fixed in the same PR (`flex-wrap: nowrap` from 900 px) and checked by him in DevTools, along with the wide layout.

**Next:** spec 003 (request rate limits) before releasing 0.2.0; then the release, the production admin and CA-12 of spec 002.

## 2026-12-08 — Spec 021 login on narrow screens and panel side navigation (branch `spec/021-admin-layout`)

- **Done:** `/odd:cambio` classified it as M (design departure). Spec 021 approved by Mario; decision 025 (design change): no seal on the login below 900 px; the panel's email and "Cerrar sesión" move from the top bar to a side navigation that for now holds only "Ver catálogo público" (each section comes with its spec); on narrow screens the navigation sits above the content. `diseno/LEEME.md` departures updated.
- **Tests:** 155 pass. Types, Biome and build pass.
- **Security:** not run (front end only, no server change).

**Untested:** the wide layout at 1440 px in a real browser (the session's Chrome kept a 219 px viewport); check with DevTools.

**Next:** Mario checks 390 px and 1440 px in DevTools; merge PR #15, then this PR. Then spec 003.

## 2026-12-08 — Spec 002 CA-11 checked by hand in the browser (XS, branch `docs/close-002-020`)

- **Done:** login screen, wrong attempts, lockout, show/hide password, success, `/admin` guard, logout, focus outline and CSP console all pass in Chrome against `wrangler dev`. Details and two UX observations in spec 002, "Untested".

**Untested:** the 390 px layout (window could not be resized); CA-12 after release 0.2.0.

## 2026-12-06 — Specs 002 and 020 closed (XS, branch `docs/close-002-020`)

- **Done:** PR #12 (spec 002) and PR #14 (spec 020) merged; both marked Done in their headers and in the spec index. Consumption tables of the 020 branch and of `diseno actualizar` brought up to date. Spec 002 still has its manual checks: CA-11 (browser clicks) and CA-12 (production CPU, after the 0.2.0 release).

**Next:** recreate local databases (delete `.wrangler/state`, `bun run db:migrate:local`); write spec 003 (rate limits) before releasing 0.2.0.

## 2026-12-04 — Spec 020 Drizzle implemented (branch `spec/020-drizzle`, based on spec 002)

- **Done:**
  - `/odd:cambio` classified Drizzle as L; spec 020 approved by Mario. Decision 024: Drizzle for every query; drizzle-kit generates migrations and wrangler applies them; zod contracts stay hand-written.
  - `db/schema.ts` and `db/client.ts`. The four data access files and `create-admin` (local binding, and the HTTP proxy for remote) rewritten with Drizzle, with no behavior change.
  - Baseline migration that creates nothing, plus the drizzle-kit snapshot; `bun run db:generate`.
  - Migration 0002 aligned (named unique index) in spec 002's PR.
  - New tests: `schema-sync`, `db-rules`, `drizzle-config`; drizzle-orm ≥ 0.45.2 added to the minimum versions.
  - Fixed on the way: database errors no longer log their bound parameters.
- **Tests:** 146 pass. Types, Biome and build pass. Bundle +34 KiB gzip. Checked in `wrangler dev`.
- **Security:** one low finding in Pending (an esbuild dev-server advisory in dev tools).

**Note for local databases:** recreate them (delete `.wrangler/state`, then run `bun run db:migrate:local`), because migration 0002 changed before its release.

**Next:** merge PR #12 (spec 002), then the PR of spec 020 (it retargets to `main`). Then spec 003.

## 2026-12-04 — Spec 002 admin login implemented (branch `spec/002-admin-login`)

- **Done:**
  - Spec 002 approved by Mario. Decision 022 (closes P-02 and P-03):
    - lockout by email + IP;
    - remaining attempts shown the same for any email;
    - 8 h / 1 h sessions;
    - PBKDF2 at 50,000 iterations with generated 24-character passwords;
    - `create-admin` script.
  - Server: migration `0002_auth.sql`; login, logout and `me`; `requireAdmin` on `/api/admin/*` and the session routes; Origin check on every mutating `/api/*` request; `scripts/create-admin.ts` (local and remote).
  - Web: the "Acceso al panel" screen and a minimal `/admin` page with "Cerrar sesión", built by `odd:implementador`.
- **Tests:** 129 pass. Types, Biome and build pass. Checked end to end in `wrangler dev`.
- **Security:** two medium findings.
  - One fixed: the clean-up of old login attempts now runs on every attempt.
  - One in Pending for spec 003: login has no rate limit yet.

- **Same day, new login design:**
  - `/odd:diseno actualizar` brought "Inicio de sesión — Sello pintado" from Claude Design. It was read with the artifacts tool once the session was on the account that owns the design.
  - The other 16 boards are unchanged.
  - Decision 023: the login follows it, keeping the title "Acceso al panel" and showing the tag "Refaccionaria Gutiérrez".
  - New P-17: which brand name goes on the rest of the site.
  - The screen was redone in the PR of spec 002.

**Untested:** the browser clicks of the login screen; the CPU of a production login (CA-12).

**Next:**
- Mario reviews PR and checks the screen in `bun run dev`.
  1. Run `bun run db:migrate:local`.
  2. Run `bun scripts/create-admin.ts <email> --local`.
  3. Log in at `/admin/login`.
- Spec 003 (rate limits), ideally before releasing 0.2.0.
- After that release, create the production admin with `--remote` (`deploy.md`, step 7) and check CA-12 with `wrangler tail`.

## 2026-12-04 — Version 0.1.0 released to production (`/odd:publicar`)

- **Done:**
  - One-time setup finished; checked with `gh api`.
    - Mario created the API token, the `production` environment with its two secrets, `PRODUCTION_URL` (as an environment variable) and the branch protection of `main` with the four CI checks.
    - The session added, with Mario's OK: Mario as the required reviewer of `production`; the deployment rule `v*` changed from branch to **tag** type (a branch-type rule would have refused the tag); the tag ruleset `release tags` (create, update and delete of `refs/tags/v*` limited to admins).
  - PR #10 "Version 0.1.0" merged. Tag `v0.1.0` on `a9df082`.
  - Release run [47433356123](https://github.com/Luisander2651/refaccionaria-ia-functional-calling/actions/runs/47433356123):
    - `checks` passed;
    - `deploy` waited for Mario's approval;
    - restore point recorded; `0001_init.sql` applied; Worker version `eb0f8ccc-4315-4dae-88da-a16696aa703f`;
    - the health check passed.
- **Restore point:** D1 bookmark `00000001-00000000-00005137-c77f79ec89500bd2c54dd9b8cdc3ed93`, before migrating (21:5x UTC). Kept 7 days.
- **Verified by hand at 21:58 UTC:**
  - `GET /api/health` → 200 `{"status":"ok","db":"ok"}` with every security header, HSTS included;
  - home page → 200 with HSTS.
  - The catalog and login checks of `deploy.md` don't apply yet (specs 002 and 009).
- **Spec 016:** all its manual criteria were checked in this release: CA-3 approval, CA-5 summary, CA-6, CA-7 against production, CA-11 setup. CA-1 with a tag off `main` was not tried, so as not to create a throwaway `v*` tag (the ruleset doesn't allow deleting it).

**Next:** specs 002 (admin login) and 003 (rate limits), which spec 017 (MCP) needs.

## 2026-12-04 — Spec 016 Release implemented (branch `spec/016-release`)

- **Done:**
  - PR #8 (MCP redesign) merged.
  - Spec 016 approved by Mario. Decision 021: D1 Time Travel restore point, approval in the GitHub environment `production`, no staging, `workers.dev` with HSTS.
  - New `.github/workflows/release.yml`:
    - `checks` job: the tag must be on `main`; install, types, Biome, tests and build;
    - `deploy` job: approval, restore point, migrations, `wrangler deploy --tag`, then the health check.
  - New `scripts/health-check.ts` with its tests.
  - HSTS added to the shared security headers.
  - `scripts/workflows.test.ts`: release.yml may use only the two Cloudflare secrets; no other workflow may use any.
  - `docs/deploy.md` has the one-time setup, release and revert steps. Also updated: `arquitectura.md` §2, §4.5, §5, §6; `seguridad.md` (new S-16, HSTS leaves Pending); profile.
- **Tests:** 87 pass (19 new). Types and Biome pass.
- **Security:** `/odd:seguridad` found one low issue, fixed: the bookmark format is now validated. `bun audit`: 0 vulnerabilities.

**Untested:** everything that needs Cloudflare and the GitHub settings. It is checked on the first release, `v0.1.0`.

**Next:**
- Done the same day: Mario created the production D1 database; its id is in `wrangler.jsonc`. `wrangler d1 create` had added a `"remote": true` binding pointing at production; it was removed, and `scripts/wrangler-config.test.ts` now guards against it. PR opened.
- After the merge: the rest of the one-time setup, then `/odd:publicar` for `v0.1.0`.
- Then specs 002 and 003.

## 2026-12-04 — AI module redesigned: MCP server for Claude Desktop (branch `docs/ia-mcp`, `/odd:explorar` + `/odd:spec mapa`)

- **Done:**
  - PR #6 (spec 015) was merged; spec 015 marked Done in the index.
  - Explored the AI module again. Decisions 017–020:
    - 017: an MCP server at `/mcp` in the same Worker, used from Claude Desktop with the admin's subscription, replaces the agent on the Anthropic API (no API key, no AI SDK, no model spend).
    - 018: three proposal types (price change single or batch, new product, deactivation), with current/proposed value, reason and origin; batches approved whole or row by row; a new proposal supersedes the pending one; the tool says buy or sell price and the server does the arithmetic. Stock and a supplier-list import tool were asked for and left out.
    - 019: removing a part deactivates it (`active` flag).
    - 020: OAuth with the admin login; 200 lines per call, 1,000 proposals per day per admin.
  - Updated `funcionamiento.md` (§1, §2, §4, §5, §6 rewritten, §7), `arquitectura.md` (overview, components, A-2, A-3, new A-7, flows 4.2–4.4, integrations, deployment), `guia-tecnica.md`, `seguridad.md` (S-01, S-05, S-07, S-10, S-11, S-12 changed; S-09 no longer applies; new S-15), `preguntas-abiertas.md` (P-05, P-06 answered as no longer applying; new P-14, P-15, P-16), profile, `CLAUDE.md` and `diseno/LEEME.md` (the "Agente de notas" screen is not built).
  - Spec map: Phase 4 is now 017 (MCP base + OAuth + install doc), 018 (read tools), 019 (proposal tools), 014 (review and approval); 011–013 no longer apply; 006, 008, 009 and 010 carry the `active` flag.
- **Tests:** docs only.
- **Security:** not run (no code). The threat list was updated for the new design.

**Open:** P-14 (does the admin's Claude plan allow remote connectors with OAuth; which libraries, and do they fit the free plan) is checked in the first task of spec 017. The stash `spec/015-ci consumption tables (odd hooks)` holds the consumption tables written on the 015 branch after its merge; apply it or drop it.

**Next:** Mario reviews this branch's PR. The build order doesn't change: spec 016 (Release) next, then 002 and 003, which 017 needs.

## 2026-12-02 — Spec 015 CI implemented (branch `spec/015-ci`)

- **Done:**
  - Spec 001 closed: Done, merged in PR #5.
  - Spec 015 approved by Mario, who kept decision 008 even though the repo is public (a note was added to 008).
  - New `.github/workflows/ci.yml` with the jobs `quality`, `semgrep`, `gitleaks` and `osv-scanner`.
  - New `.github/dependabot.yml` for bun and github-actions.
  - `scripts/osv-gate.ts` and the workflow tests.
  - Profile and `seguridad.md` (tools table) updated.
- **Tests:** 68 pass. The first CI run is all green with 0 findings. The throwaway PR #7 confirmed that a format error turns `quality` red.
- **Security:** no findings. The known limit (the gate and the tests come from the same PR) is written down in the spec.

**Untested:** gitleaks with a fake key (to keep a key-shaped value out of a public repo). Dependabot appears after the merge.

**Next:**
- Mario merges PR #6 and turns on branch protection with the four checks.
- Then spec 016 (Release).

## 2026-12-02 — Spec 001 scaffolding implemented (branch `spec/001-scaffolding`)

- **Done:**
  - Spec 001 approved by Mario. Decision 015: the fonts are self-hosted. Decision 016: Biome.
  - Implemented in four tasks: T1 and T4 by the main session, T2 by `odd:implementador` and T3 by `odd:auxiliar`, the last two in parallel.
  - Worker with Hono: `GET /api/health` on local D1, a generic 404 and 500, and security headers defined once for the API and for the static files (`_headers`).
  - React app with design tokens and self-hosted fonts.
  - Three tsconfig files, Biome, `.gitattributes` with LF line endings, and the docs (`guia-tecnica.md` §2, §5 and §6; `arquitectura.md`; `README.md`; profile).
- **Tests:** 53 pass. `bun run typecheck` and `bunx biome check .` pass.
- **Security:** `/odd:seguridad` found:
  - a high advisory, fixed with an `overrides` for `ws`;
  - a medium (HSTS), added to Pending for spec 016.

**Untested:** the CSP console check in the browser (CA-7) and the focus outline (CA-12). Mario checks them by hand with `bun run dev`.

**Next:** Mario reviews the PR and the two manual checks; merging it closes 001 (Done). Then spec 015 (CI).

## 2026-12-02 — Consumption measurement (branch `docs/odd-consumo`)

- **Done:** `/odd:init adoptar` with odd 0.2.0. Decision 014: the plugin's hooks record tokens, minutes and estimated USD cost per odd command (`docs/consumo.md`) and per spec or fix branch ("Consumption" section, added to the spec and fix templates). New "Consumption" section in `.claude/odd.md` and `.claude/odd-precios.json` with prices checked on the official Anthropic pricing page today.

**Untested:** the Consumption section of a spec branch (first one with spec 001). The `docs/consumo.md` table for this command was written correctly (~$0.74).

**Next:** `/odd:spec 001`, which confirms the folder names and the Google Fonts / CSP choice.

## 2026-11-29 — Architecture document (branch `docs/odd-arquitectura`)

- **Done:** `/odd:init adoptar` with the updated plugin. Decision 013: new `docs/arquitectura.md` (components, rules A-1 to A-6, four flows in Mermaid, integrations, deployment); "Architecture" section in both spec templates; `CLAUDE.md`, profile and `guia-tecnica.md` point to it. Decisions 011 and 012 hadn't reached `main` (PR #2 was merged before they were pushed); they come in this branch.

**Next:** `/odd:spec 001`, which confirms the folder names and the Google Fonts / CSP choice.

## 2026-11-29 — Margin or sell price, the other is calculated (branch `docs/diseno-2026-11-29`)

- **Done:** decision 012 answers P-12: no promotions; in manual create/edit and in new-product proposals the admin types the margin or the sell price and the other is calculated. No open question blocks or affects spec 008 now.

## 2026-11-29 — Sell price formula decided (branch `docs/diseno-2026-11-29`)

- **Done:** decision 011 answers P-09 and P-10: markup on cost, VAT inside the margin, rounded up to the next $5; the admin can edit the sell price inside proposals (not below the buy price, audited). P-12 narrowed to typing the price from the panel. Spec 006 unblocked: **no spec is blocked now**.

**Next:** `/odd:spec 001` after merging PR #2.

## 2026-11-29 — Parts contract decided (branch `docs/diseno-2026-11-29`)

- **Done:** decision 010 answers P-01 and P-08: a part is only id (UUID), name, brand, buy price, margin % and calculated sell price. Specs 008, 009, 012 and 013 unblocked; 006 still waits for P-09 and P-10. Design departures updated (no codes, synonyms, measurements or photos).

**Next:** answer P-09 (formula) and P-10 (rounding) to unblock spec 006.

## 2026-11-29 — Design imported (branch `docs/diseno-2026-11-29`)

- **Done:** `/odd:diseno importar` from the Claude Design prototype. 9 screens (desktop 1440 + mobile 390) and `canvas.json` copied to `diseno/prototipo/`; `diseno/LEEME.md` has the screen table (mapped to specs), the departures from decisions 004–006, what the design simplifies and the copy history; profile "Diseño" section filled (fonts Baloo 2 + Nunito Sans, color palette).

**Untested:** the `.dc.html` files don't render locally (they need the Claude Design runtime); view the design through the link.

**Next:** items not covered by any decision (CSV export in Bitácora, bulk confirm in Propuestas, remaining-attempts message in Acceso) are settled in their specs. Then `/odd:spec 001`.

## 2026-11-29 — Security list updated (docs only, `/odd:seguridad actualizar`)

- **Done:** decision 009. OWASP Top 10:2025 and ASVS 5.0.0 confirmed; LLM Top 10 moved to 2026 edition and Agentic Top 10 2026 added; new threat S-14 (dependencies) with minimum versions from advisories (hono, zod, ai, wrangler, vite); Cloudflare free-plan limits in P-07 and `guia-tecnica.md` §6. Next review: 2027-02.

**Untested:** ASI01/ASI02 names come from secondary sources.

## 2026-11-29 — Adopted new odd version (docs only)

- **Done:** `/odd:init adoptar` with the updated plugin. Decision 007: release by tag Action; specs 015 (CI with Semgrep) and 016 (Release) added to Phase 0 after 001; new order rule in the spec index; P-13 (second code scanner).

**Next:** ~~answer P-13~~ — answered the same day (decision 008: Semgrep, gitleaks, OSV-Scanner, Dependabot). Spec 015 can be written after 001.

## 2026-11-29 — P-11 answered: no default margin (docs only)

- **Done:** decision 006. Margin required on every part, no default; the admin types it inside the new-product proposal. P-11 moved to "Answered"; spec 013 is still blocked by P-01.

## 2026-11-29 — Machine models removed; parts by brand (docs only)

- **Done:** decision 005. Machine models and compatibility removed; each part belongs to one brand (which is also its category); public search by name plus brand filter. Updated `funcionamiento.md` §4–§6, `guia-tecnica.md` §4, P-11 and specs 005, 006, 007, 009 in the index. Clarified that the margin is per part, never per brand; P-11 assumption is now "no default, admin sets the margin".

**Next:** check the design prototype for machine/system/price filters and record them as design changes when importing it.

## 2026-11-29 — Spec map and blocking questions (docs only)

- **Done:** full spec index by phase in `docs/specs/LEEME.md` (14 specs, phases 0 to 4) and "Blocks" / "Affects (with assumption)" columns in `docs/preguntas-abiertas.md`. Mario decided that P-09 and P-10 block spec 006 and P-11 blocks spec 013; they are answered when those specs come up.
- **Blocked:** 006, 008, 009, 012 and 013 (P-01; also P-09/P-10 for 006 and P-11 for 013).

**Next:** specs 001 to 005 and 007 can be written now, starting with 001.

## 2026-11-29 — Buy price, margin and calculated sell price (lane L, docs only)

- **Done:** decision 004 recorded; `funcionamiento.md`, `guia-tecnica.md`, `seguridad.md` (S-07, S-08, new S-13), `preguntas-abiertas.md` (P-01, P-09 to P-12) and `CLAUDE.md` updated. Classified as L (prices and agent tools are high risk, modules 1–3); no spec yet because nothing is built and P-01 blocks the parts table — it goes into the Module 2 and Module 3 specs.

**Next:** answer P-09 to P-12 together with P-01.

## 2026-11-29 — Start with odd

- **Done:** `/odd:init` generated the profile (`.claude/odd.md`), the workflow section of `CLAUDE.md` and the base documents in `docs/`. `docs/funcionamiento.md` was pre-filled from the project brief (modules 0–3).

**Next:** import the design with `/odd:diseno importar` (link in `.claude/odd.md`); answer the open questions, P-01 (parts table contract) first, once the purchase notes arrive; review the threat list in `docs/seguridad.md` (and confirm the OWASP references with `/odd:seguridad actualizar`); first spec: project scaffolding (Hono + Vite + D1 + wrangler) and Module 0 (login).
