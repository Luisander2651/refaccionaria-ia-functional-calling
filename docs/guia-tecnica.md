# Technical guide

How the system is built in general. Specs cite its sections.

## 1. Stack

- **Runtime:** Cloudflare Workers, free plan.
- **Backend:** Hono + TypeScript.
- **Frontend:** React + Vite (TSX), served as static assets from the same Worker.
- **Database:** Cloudflare D1 (SQLite). Optional file storage: Cloudflare R2.
- **Validation:** zod (shared schemas between Worker and React).
- **Data access:** Drizzle ORM (`drizzle-orm`, D1 driver) with the schema in `src/worker/db/schema.ts`; drizzle-kit generates the migrations, wrangler applies them (decision 024).
- **AI:** an MCP server inside the Worker at `/mcp` (Streamable HTTP, stateless), used from the admin's Claude Desktop as a custom connector, with OAuth (decisions 017 and 020). The MCP and OAuth libraries are chosen in spec 017 (candidates: the official `@modelcontextprotocol/sdk` and Cloudflare's `workers-oauth-provider`; P-14). No model API, no AI SDK, no model key. *(Until 2026-12-04: Vercel AI SDK with Claude Haiku/Sonnet — decision 002.)*
- **OAuth storage:** Cloudflare KV (free plan), only if the chosen OAuth library needs it (P-14).
- **Tooling:** Bun (dependencies, scripts, tests), wrangler (dev and deploy).

## 2. Code structure

Components, layers and their dependency rules are in `docs/arquitectura.md`; this section only shows how they look in the folder tree (decided in spec 001).

```text
wrangler.jsonc          Worker entry, D1 binding DB, static assets from dist/
package.json            scripts: dev, build, test, typecheck, lint, format, db:migrate:local
vite.config.ts          builds src/web into dist/ and writes dist/_headers
biome.json              lint and format (decision 016)
tsconfig.json           only references the three tsconfig files below
tsconfig.base.json      strict options shared by all three
tsconfig.worker.json    Worker code: Cloudflare Worker types and Bun types, no DOM
tsconfig.web.json       React app: DOM and Vite client types, no Node or Bun types
tsconfig.node.json      tooling (vite.config.ts and web tests): Bun types; DOM and vite/client too, since spec 002, because web tests render components that use window and CSS imports
.dev.vars.example       names of the local secrets; copied to .dev.vars (never committed)
shared/                 zod contracts and shared constants, imported by Worker and web app
  errors.ts             generic API error body
  health.ts             HealthResponse
  securityHeaders.ts    security headers, defined once (see below)
migrations/             D1 migrations, applied in file-name order
  0001_init.sql         empty on purpose; tables start in 0002
src/
  worker/               the Cloudflare Worker (Hono)
    index.ts            Worker entry: exports the app built by createApp()
    app.ts              createApp(): middleware, routes, 404 and error handlers
    env.ts              Env type: the bindings from wrangler.jsonc (DB)
    routes/             one file per route group: health.ts, auth.ts (login, logout, me; /api/admin behind requireAdmin)
    services/           use cases: health.ts, auth.ts (login, lockout, sessions), password.ts (PBKDF2, tokens)
    db/                 parameterized D1 access: health.ts, admins.ts, sessions.ts, loginAttempts.ts
    middleware/         security headers (securityHeaders.ts) and errors (errors.ts)
    testing/            createLocalEnv() (the local D1 used by tests) and insertTestAdmin()
  web/                  React app, built by Vite
    index.html
    main.tsx, App.tsx   home page and routing by pathname (no router library): /admin/login, /admin
    api/                fetch clients validated with the shared contracts (health.ts, auth.ts)
    admin/              login screen, admin shell (AdminHome.tsx) and admin.css
    styles/tokens.css   design colors and fonts as CSS variables
    fonts               Baloo 2 and Nunito Sans, self-hosted through @fontsource (decision 015)
```

Planned by decision 017 (created by spec 017): `src/worker/mcp/` (MCP endpoint and one file per tool, each calling a service) and `src/worker/oauth/` (OAuth endpoints). `src/worker/agent/` is no longer planned.

`scripts/` holds repo-wide checks that are not tied to one module (`check-bundle.test.ts`: no secret in the built frontend, `_headers`, no third-party URLs; `min-versions.test.ts`: S-14 minimum versions) and tools (`create-admin.ts`: creates an admin or resets its password, locally or in production — spec 002; `health-check.ts`: the release check — spec 016).

What goes where:

- **Routes** (`routes/`) receive and answer HTTP. They validate input with zod, call a service and return a contract from `shared/`. They never query D1 (A-1; `docs/arquitectura.md` §3). A test checks it.
- **Services** (`services/`) hold the use cases. They call `db/` and, later, the price rules and the agent.
- **Data access** (`db/`) is the only place that runs SQL, always with `prepare(...).bind(...)` (S-06).
- **Middleware** (`middleware/`) applies to every request: the security headers, and the generic JSON 404 and 500 responses (S-11).
- **Contracts** (`shared/`) are the zod schemas that both the Worker and the web app import. No copy of a type lives anywhere else (A-6).
- **Security headers** are defined once, in `shared/securityHeaders.ts`. The Worker middleware applies them to every `/api/*` response. The build (`vite.config.ts`) writes the same constant to `dist/_headers`, so static files get them too (CA-6).
- **Routing:** `wrangler.jsonc` sets `run_worker_first` to `/api/*`. Only API requests start the Worker; static files and the single-page-app fallback (unknown paths return `index.html`, so deep links work) are served by Cloudflare. Static files therefore don't count against the Worker's request quota.
- **Three tsconfig files** because the code runs in three places with different globals: the Worker (Cloudflare types, no DOM), the browser app (DOM, no Node), and the tooling (Bun and Node, no DOM). `tsconfig.base.json` holds the options they share. `bun run typecheck` checks all three.

## 3. Technical rules

- Money is stored as integer cents (MXN); margin as a decimal percentage with two decimals. No floating-point money.
- The sell price is calculated in one shared server function (`ceil(buy_cents × (100 + margin) / 100 / 500) × 500`: markup on cost, rounded up to the next $5 — decision 011) and its inverse for the margin (`(sell − buy) / buy × 100`, two decimals; the typed sell price is kept as typed — decision 012), used by the panel, the proposal services behind the MCP tools and the approval. A percentage change (decision 018) is applied by the same price rules: buy price rounded to the cent, sell price rounded up to $5. The model never decides a price.
- Buy price and margin are never returned by public routes.
- D1 queries go through Drizzle's query builder in `src/worker/db/` (decision 024). Raw SQL only with Drizzle's `sql` tag, which binds values as parameters; never `sql.raw()`, `sql.identifier()` or SQL built from strings with input. Nothing outside `db/` (and the admin script) imports `drizzle-orm` or touches `env.DB`.
- Every input is validated with zod on the server, including MCP tool arguments (every string and array bounded; at most 200 lines per batch call).
- No `dangerouslySetInnerHTML`; text that comes from Claude through the MCP tools (names, reasons, origins) is data, never HTML.
- Responses carry `Content-Security-Policy`, `X-Content-Type-Options: nosniff` and `X-Frame-Options: DENY`.
- Mutating requests check `Origin` in addition to `SameSite=Strict`.
- MCP tools only read or create proposals; only an admin approval in the panel changes the catalog (A-3).
- The MCP endpoint requires a valid OAuth token; the admin comes from the token, never from a tool argument (A-7). OAuth tokens are stored hashed.
- Proposals live in tables separate from the catalog; every change is audited (who, when, old, new, origin).
- Note photos never reach the server: they stay in Claude Desktop (decision 017).
- There is no model API key. Any OAuth signing secret is a Worker secret (`wrangler secret put`).
- Infrastructure cost stays at zero.

## 4. Data model

**Parts (decision 010):** `id` (UUID), `name`, `brand_id`, `buy_price` (integer cents), `margin` (percentage, two decimals), `sell_price` (integer cents, calculated), plus technical timestamps (`created_at`, `updated_at`). Nothing else: no codes, part numbers, synonyms, measurements or image.

Parts also carry the technical flag `active` (decision 019); inactive parts are never public.

Expected entities: admins, sessions, login attempts, OAuth grants (KV or D1, spec 017), brands (also act as categories — decision 005), parts, **proposal batches** (id, origin text, server stamp: channel, admin, timestamp), **proposals** (decision 018: type — price change, new product, deactivation; part id or proposed name and suggested brand; current and proposed values — for price changes, old/new buy price, margin used, old/new sell price and which price was given; reason; origin; state — pending, approved, rejected, superseded; who and when decided), audit log.

## 5. Tests

- Run all tests with `bun test` (or `bun run test`).
- Tests sit next to the code they check, as `*.test.ts` (for example `src/worker/routes/health.test.ts` next to `health.ts`).
- Worker routes are tested without starting a server: Hono's `app.request(path, init, env)` builds the request, runs the app and returns the `Response`. Pass the bindings as the third argument.
- Tests that need D1 use `createLocalEnv()` from `src/worker/testing/localEnv.ts`. It starts wrangler's `getPlatformProxy` with an in-memory D1, applies every file in `migrations/` in order and returns `env` and `dispose()`. Call `dispose()` when the tests of that file finish, for example in `afterAll`.
- Each spec has a test table (see "Tests" in the spec) that maps every acceptance criterion to a test file. Whatever can't run automatically is listed there as a manual check: for example, the CSP violations in the browser console, or the single-page-app fallback with `wrangler dev`, where Cloudflare serves the static files and Hono doesn't see them.

## 6. Environments and limits

- Local: `bun run dev`, which builds the web app with Vite and starts `wrangler dev` with a local D1.
- Production: Cloudflare Workers + D1.
- Workers free plan (checked 2026-11-29, [Cloudflare limits](https://developers.cloudflare.com/workers/platform/limits/)): 10 ms CPU per request (waiting on `fetch` doesn't count), 50 subrequests per invocation, 100,000 requests/day, 128 MB memory. D1 free limits: check the D1 docs. Password hashing and a 200-line batch proposal call must fit (P-07).
- Minimum dependency versions from security advisories: see S-14 in `docs/seguridad.md`.

Local commands (from the root of the repo, after `bun install`):

- `bun run dev`: builds the web app, then starts `wrangler dev` (the Worker, the static files and a local D1). Open the URL that wrangler prints.
- `bun run db:migrate:local`: applies the migrations in `migrations/` to the local D1. Run it once after cloning, and again after pulling a new migration.
- `bun scripts/create-admin.ts <email> --local`: creates a local admin (or resets its password) and prints the generated password once. Then log in at `/admin/login` in `bun run dev`.
- `bun run build`: builds only the web app into `dist/` (and `dist/_headers`).
- `bun test`, `bun run typecheck`, `bun run lint`, `bunx biome format .`: the checks described in `README.md`.

Local secrets go in `.dev.vars`, which is a copy of `.dev.vars.example`: `cp .dev.vars.example .dev.vars`, then fill in the values. Wrangler reads it when `wrangler dev` starts. `.dev.vars` is git-ignored and never committed; today `.dev.vars.example` still lists the model key (`ANTHROPIC_API_KEY`), which decision 017 removes; spec 017 takes it out and adds the OAuth secret if one is needed. Production secrets are set with `bunx wrangler secret put` (see `docs/deploy.md`).

## 7. How to document while coding

- `docs/decisiones.md`: every business or architecture decision, with number and date.
- `docs/progreso.md`: what was done and what is next, at the end of every session.
- `docs/specs/` and `docs/fixes/`: one document per spec or fix, with its index in `LEEME.md`.
- `docs/arquitectura.md`: components, layers and dependency rules, flows with diagrams and integrations. Updated in the same PR that moves a boundary or adds a component.
- `docs/seguridad.md`: threats, tools, accepted risks and pending items.
- `docs/deploy.md` and `docs/versiones.md`: how it is released and what each version brings.
