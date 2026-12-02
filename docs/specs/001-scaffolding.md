# Spec 001 — Scaffolding

- **Status:** Done (PR #5, merged 2026-12-02; manual checks CA-7 and CA-12 done by Mario before merging)
- **Size:** L
- **Branch:** `spec/001-scaffolding`
- **Depends on:** none
- **Approved by:** Mario Gutierrez, 2026-12-02

## Goal

The repo has the skeleton every other spec builds on. One Worker with Hono serves an empty React + Vite app and a health route, using a local D1 database, zod contracts shared by both sides, `bun test` and security headers on every response. `bunx wrangler dev` starts it with no extra steps.

## References

- `guia-tecnica.md` §1 (stack), §3 (technical rules: headers, parameterized queries, zod, secrets), §6 (environments and limits). This spec writes §2 (code structure) and §5 (tests).
- Decision 002 (stack and architecture).
- `arquitectura.md` §2 (components), §3 (rules A-1 and A-6), §5 (integrations) and §6 (local environment).
- Design: the "Colors and font" section of the profile (`.claude/odd.md`). Only the tokens are used here; no screen from `diseno/prototipo/` is built.

## Architecture

- **Components:** creates the empty shells of Web app, API routes, Services, Data access, Contracts and D1 database (`arquitectura.md` §2). Their folder names are confirmed (below), and the "to be confirmed" notes in `arquitectura.md` §2 are removed.
- **Rules:** respects A-1 (the health route reaches D1 only through the data access layer) and A-6 (the health response schema lives in `shared/`). A-2 to A-5 don't apply yet.
- **Integrations:** the fonts are self-hosted (decision 015), so Google Fonts leaves the integrations table and the overview diagram of `arquitectura.md`.

Proposed structure (written to `guia-tecnica.md` §2):

```text
src/
  worker/
    index.ts          Hono app, Worker entry
    routes/           one file per route group (health.ts now)
    services/         use cases (health.ts now)
    db/               parameterized D1 access (health.ts now)
    middleware/       security headers, error handler
  web/
    index.html
    main.tsx, App.tsx
    styles/tokens.css design colors and fonts as CSS variables
shared/               zod contracts and shared constants (security headers)
migrations/           D1 migrations (wrangler)
public/_headers       security headers for static assets (generated, see CA-6)
wrangler.jsonc
```

Tests sit next to the code as `*.test.ts`.

## Scope

- Dependencies: Hono, zod, React, React DOM, Vite and its React plugin, wrangler, `@cloudflare/workers-types`, `@fontsource/baloo-2`, `@fontsource/nunito-sans` and Biome (decision 016), at or above the minimum versions in S-14. The AI SDK is not installed yet (spec 011).
- `wrangler.jsonc`:
  - Worker entry and a D1 binding `DB`;
  - static assets from Vite's output, with `not_found_handling: "single-page-application"`;
  - Worker-first routing for `/api/*` only, so static files don't count against Worker requests.
- Hono app with:
  - `GET /api/health`;
  - a 404 handler for unknown `/api/*` routes;
  - a generic error handler;
  - a security-headers middleware.
- Security headers defined once in `shared/` and applied to:
  - API responses (middleware);
  - static assets, through a `_headers` file generated from the same constant at build time.
- React app with an empty home page that loads the design fonts (self-hosted, decision 015) and the color tokens.
- Biome configured for lint and format (`biome.json`), and the whole repo formatted with it (decision 016).
- An empty first migration (`0001_init.sql`). `bunx wrangler d1 migrations apply DB --local` runs cleanly.
- `package.json` scripts: `dev`, `build`, `test`, `typecheck`, `lint`, `format`, `db:migrate:local`.
- `.gitignore`:
  - adds `.dev.vars`, `.wrangler/`, `dist/` and `.claude/settings.local.json`;
  - `.dev.vars.example` lists `ANTHROPIC_API_KEY=` with no value.
- Removes Bun's sample `index.ts`.
- Docs:
  - `guia-tecnica.md` §2 and §5;
  - `arquitectura.md` §2 and §5;
  - `.claude/odd.md` (commands; contracts and migrations no longer "not created yet");
  - "Run locally" in `README.md`.

## Out of scope

- Login, sessions, auth middleware and the `Origin` check (spec 002).
- Rate limits (003), audit log (004), tables for brands and parts (005, 006).
- Public header, footer and any real screen from the design (they come with 009 and the panel specs).
- CI workflows (015) and release, environments and deploy secrets (016).
- Running Biome in CI (spec 015).

## Data

There are no tables. `migrations/0001_init.sql` holds only a comment, so later specs start from migration 0002 and the migration chain is already tested. This is backward compatible.

## API

| Method | Route | Permission | Receives | Returns | Errors |
| ------ | ----- | ---------- | -------- | ------- | ------ |
| GET | `/api/health` | Public | — | `{ status: "ok", db: "ok" }` (`HealthResponse` in `shared/`) | 500 with a generic body if D1 doesn't answer |
| any | `/api/*` (unknown) | — | — | — | 404 `{ error: "not_found" }` |

## Screens

- Empty home page titled "Refacciones Tortilleras".
- It uses the design tokens from the profile's "Colors and font" section as CSS variables in `tokens.css`:
  - background `#FFFAEB` and text `#1B1B1B`;
  - Baloo 2 for titles and Nunito Sans for text;
  - focus outline 3 px `#1B1B1B`.
- No other part of the design is built.

## Rules the server validates

- Unknown `/api/*` routes return 404 JSON, never the React app.
- An unhandled error returns 500 `{ error: "internal_error" }`, with no stack trace, SQL or error message.
- The health check reaches D1 through the data access layer with a prepared statement.

## Security

| Threat | What is required here | Criterion |
| ------ | --------------------- | --------- |
| S-05 | CSP without `unsafe-inline` scripts, `X-Content-Type-Options: nosniff` and `X-Frame-Options: DENY` on every API response and static asset | CA-5, CA-6, CA-7 |
| S-06 | The only query (health) uses `prepare(...).bind(...)` through the data access layer | CA-8 |
| S-11 | `.dev.vars` ignored and never in the bundle; errors are generic | CA-4, CA-10 |
| S-14 | Minimum versions from the advisories, installed with `--frozen-lockfile` | CA-1, CA-11 |

S-01 to S-04, S-07 to S-10, S-12 and S-13 don't apply: this spec has no session, mutating route, agent, upload, catalog data or audit log.

## Acceptance criteria

- **CA-1:** Given a fresh clone, when `bun install --frozen-lockfile` and `bunx tsc --noEmit` run, then both pass with no errors.
- **CA-2:** Given `bunx wrangler dev` with the local migrations applied, when `GET /` is requested, then the React app's HTML is served. When `GET /api/health` is requested, then the response is 200 and its body passes `HealthResponse.parse`.
- **CA-3:** Given the running Worker:
  - when an unknown `/api/nope` is requested, then the response is 404 `{ error: "not_found" }` in JSON;
  - when an unknown non-API path like `/marcas/abc` is requested, then the React app's `index.html` is served (deep links work).
- **CA-4:** Given a route that throws an error containing text like `SQLITE_ERROR: no such table`, when it is requested, then the response is 500 `{ error: "internal_error" }`, and the body contains neither the message nor a stack trace.
- **CA-5:** Given any API response (200, 404 or 500), then it carries the headers from `shared/securityHeaders`:
  - `Content-Security-Policy`;
  - `X-Content-Type-Options: nosniff`;
  - `X-Frame-Options: DENY`;
  - `Referrer-Policy: strict-origin-when-cross-origin`.
- **CA-6:** Given a build, then `_headers` in the build output is generated from the same `shared/securityHeaders` constant, a test compares them, and it applies to every static path (`/*`).
- **CA-7:** The CSP has:
  - `default-src 'self'`;
  - `script-src 'self'`, with no `unsafe-inline` or `unsafe-eval`;
  - `object-src 'none'` and `frame-ancestors 'none'`;
  - `font-src 'self'` and `style-src 'self'`; no Google Fonts or other third-party origin (decision 015).

  Given a production build, the home page loads with no CSP violation in the browser console. That last check is manual, and the spec says so in the test table.
- **CA-8:** Given the health route, then the D1 access is in `src/worker/db/` and uses `prepare(...).bind(...)` or `prepare(...)` with no input. A test confirms that no file in `src/worker/routes/` uses `env.DB` (A-1).
- **CA-9:** Given the `HealthResponse` schema in `shared/`, then both the Worker and the web app import it from `shared/`, and no copy of the type exists elsewhere (A-6; checked by `tsc` and a grep test).
- **CA-10:**
  - `.gitignore` contains `.dev.vars`, `.wrangler/` and `.claude/settings.local.json`;
  - `.dev.vars.example` has no secret value;
  - given a production build with a fake `ANTHROPIC_API_KEY` in `.dev.vars`, then neither the key value nor the name `ANTHROPIC_API_KEY` appears in the built frontend.
- **CA-11:** A test reads the installed versions of `hono`, `zod`, `wrangler` and `vite`, and fails if any is below the minimums of S-14.
- **CA-12:** Given the home page:
  - `tokens.css` defines the profile's colors and fonts as CSS variables;
  - the page uses them for background, text and titles;
  - interactive elements have the 3 px `#1B1B1B` focus outline;
  - Baloo 2 and Nunito Sans load from the site's own origin.
- **CA-13:** Given the repo, when `bunx biome lint .` and `bunx biome format .` run, then both pass with no errors or changes (decision 016).

## Tests

| Criterion | Test |
| --------- | ---- |
| CA-1 | Run in CI by spec 015; locally, the commands themselves |
| CA-2 | `src/worker/routes/health.test.ts` (Hono `app.request` with local D1); `GET /` checked manually with `wrangler dev` |
| CA-3 | `src/worker/index.test.ts` (API 404); SPA fallback checked manually with `wrangler dev`, since static assets are served by Cloudflare and not by Hono |
| CA-4 | `src/worker/middleware/errors.test.ts` |
| CA-5 | `src/worker/middleware/securityHeaders.test.ts` |
| CA-6 | `shared/securityHeaders.test.ts` (generated `_headers` equals the constant) |
| CA-7 | `shared/securityHeaders.test.ts` (CSP directives); browser console checked manually |
| CA-8 | `src/worker/architecture.test.ts` (no `env.DB` in routes) + health test |
| CA-9 | `tsc` + `src/worker/architecture.test.ts` (`HealthResponse` imported by `src/worker/routes/health.ts` and `src/web/api/health.ts`) |
| CA-10 | `scripts/check-bundle.test.ts` (searches `dist/`) + `.gitignore` check |
| CA-11 | `scripts/min-versions.test.ts` |
| CA-12 | `src/web/styles/tokens.test.ts` (variables present, `@font-face` from own origin); focus outline checked manually |
| CA-13 | The commands themselves (run in CI by spec 015) |

## Task plan

Approved by Mario Gutierrez, 2026-12-02.

| Task | Files | Criteria | Risk | Done by | Depends on |
| ---- | ----- | -------- | ---- | ------- | ---------- |
| T1 | Dependencies, `wrangler.jsonc`, `tsconfig*`, `biome.json`, `.gitignore`, `.dev.vars.example`, `shared/`, `src/worker/` (app, middleware, health route/service/db), `migrations/0001_init.sql`, `_headers` generation in `vite.config.ts` | CA-1 to CA-9, CA-10 (config) | High | Main session | — |
| T2 | `src/web/` (index.html, main.tsx, App.tsx, styles/tokens.css, fonts) and `tokens.test.ts` | CA-12 | Medium | `odd:implementador` (worktree) | T1 |
| T3 | `guia-tecnica.md` §2 and §5, `arquitectura.md` §2, `README.md`, `.claude/odd.md` | — | Low | `odd:auxiliar` (worktree, parallel to T2) | T1 |
| T4 | `src/worker/architecture.test.ts`, `scripts/min-versions.test.ts`, `scripts/check-bundle.test.ts`, Biome over the repo, final review | CA-9 to CA-11, CA-13 | High | Main session | T1, T2 |

## Open questions that affect it

- **P-07 (free plan limits):** the skeleton does no heavy CPU work. The assumption stays "measure in the first spec of each module": the PBKDF2 measurement belongs to 002 and the agent loop to 011. Here we only record the bundle size of the Worker.

## Implementation notes

- **Changes from the plan:**
  - Three tsconfig files (`tsconfig.worker.json`, `tsconfig.web.json` and `tsconfig.node.json`, sharing `tsconfig.base.json`), because Worker types, DOM types and Bun types clash in one config. `bun run typecheck` runs all three, and the profile's Types command now points to it.
  - The web app gets `src/web/api/health.ts` (`fetchHealth`), so the app really imports `HealthResponse` from `shared/` (CA-9). Nothing calls it yet.
  - `.gitattributes` forces LF line endings. With `core.autocrlf=true` on Windows, Biome was rewriting every file.
  - `.claude/worktrees/` goes into `.gitignore`.
  - `package.json` gets an `overrides` entry for `ws` (see Security).
- **Tests:** D1 tests use `createLocalEnv()`, which wraps wrangler's `getPlatformProxy` in `bun test`, with an in-memory D1 and the migrations applied. 53 tests pass. `bun run typecheck` and `bunx biome check .` pass too.
- **Manual checks with `bunx wrangler dev`** (`curl`):
  - `/api/health` → 200 `{status:"ok",db:"ok"}`;
  - `/api/nope` → 404 JSON;
  - `/` and `/marcas/abc` → the app's `index.html`;
  - all four carry the security headers, and `/_headers` isn't served.
- **Left untested (manual):** the browser console with no CSP violation (CA-7) and the focus outline (CA-12). The Chrome extension wasn't connected, so Mario checks them with `bun run dev`.
- **Architecture:** respects A-1 and A-6; A-2 to A-5 don't apply yet. `arquitectura.md` §1, §2 and §5 are updated: folders confirmed and Google Fonts removed.
- **P-07:** the Worker bundle is 832 KiB (136 KiB gzip), mostly zod, well under the 3 MiB free limit. The frontend JS is 219 KiB.
- **Security (`/odd:seguridad`):**
  - Found a **high** advisory: `ws` 8.21.0 (GHSA-37g9-w4hg-h9qr), pulled in by wrangler → miniflare. It only affects local dev and tests. Fixed with `overrides: { ws: "^8.23.0" }`, and `bun audit` is now clean.
  - Found a **medium**: there is no `Strict-Transport-Security` header. It was added to Pending in `seguridad.md` for spec 016, which sets the domain.
  - S-05, S-06, S-11 and S-14 were checked without findings. Semgrep, gitleaks and OSV-Scanner don't run yet (spec 015).
- **Agents:**
  - T2 (`odd:implementador`): built the web app shell. It reported that `tsconfig.web.json` type-checked `shared/` tests (a T1 bug), and that was fixed in T4.
  - T3 (`odd:auxiliar`): wrote the docs. Its §6 of `guia-tecnica.md` split a bullet list in two; fixed when merging. It signed its commit with its own model (Haiku 5.5) instead of the trailer in the brief, which is correct.

### Consumption

<!-- The table is written automatically by odd's hooks at the end of each answer on the spec branch (tokens per model and per who, active minutes and, since .claude/odd-precios.json exists, estimated cost). If work was done on another computer, that computer's table is added at merge time. Below, by hand: -->

- **Parallel tasks:** T2 and T3 in parallel, in separate worktrees: T2 took 2.4 min and T3 1.8 min, against 4.2 min for the two in sequence.
- **Main-session corrections to delegated work:** 2. The list split in `guia-tecnica.md` §6 (T3) and the "arrives with T4" note (T3). T2 needed none; the tsconfig fix was a T1 bug it reported.
- **Rework rounds:** 0.

### Consumo

<!-- odd-consumo:rama:spec/001-scaffolding -->
Rama `spec/001-scaffolding` en este equipo (plugin odd 0.2.0). Lo actualizan solos los hooks de odd al terminar cada respuesta.

| Quién | Modelo | Respuestas | Entrada (sin caché + escritura) | Lectura de caché | Salida | Minutos activos | Costo estimado (USD) |
| ----- | ------ | ---------- | ------------------------------- | ---------------- | ------ | --------------- | -------------------- |
| Sesión principal | claude-opus-5-5 | 59 | 311,393 | 12,809,534 | 50,078 | 23 | $5.12 |
| odd:implementador: T2 web app shell | claude-sonnet-5-5 | 10 | 31,194 | 223,003 | 8,453 | 2 | $0.18 |
| odd:auxiliar: T3 docs for spec 001 | claude-haiku-5-5 | 19 | 49,896 | 685,628 | 13,034 | 2 | $0.02 |
| **Total** | claude-opus-5-5 | 59 | 311,393 | 12,809,534 | 50,078 |  | $5.12 |
| **Total** | claude-sonnet-5-5 | 10 | 31,194 | 223,003 | 8,453 |  | $0.18 |
| **Total** | claude-haiku-5-5 | 19 | 49,896 | 685,628 | 13,034 |  | $0.02 |

**Costo estimado total:** $5.32 (precios del 2026-12-02 de `.claude/odd-precios.json`).
<!-- odd-datos:{"tipo":"rama","rama":"spec/001-scaffolding","carril":null,"version":"0.2.0","desde":"2026-12-02T23:11:31.722Z","respuestas":88,"entrada":188,"escrituraCache":392295,"lecturaCache":13718165,"salida":71565,"minutos":23,"costo":5.32471643,"porModelo":{"claude-opus-5-5":{"respuestas":59,"entrada":130,"escrituraCache":311263,"lecturaCache":12809534,"salida":50078},"claude-sonnet-5-5":{"respuestas":10,"entrada":20,"escrituraCache":31174,"lecturaCache":223003,"salida":8453},"claude-haiku-5-5":{"respuestas":19,"entrada":38,"escrituraCache":49858,"lecturaCache":685628,"salida":13034}}} -->
<!-- /odd-consumo:rama:spec/001-scaffolding -->
