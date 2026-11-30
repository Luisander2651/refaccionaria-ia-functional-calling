# Technical guide

How the system is built in general. Specs cite its sections.

## 1. Stack

- **Runtime:** Cloudflare Workers, free plan.
- **Backend:** Hono + TypeScript.
- **Frontend:** React + Vite (TSX), served as static assets from the same Worker.
- **Database:** Cloudflare D1 (SQLite). Optional file storage: Cloudflare R2.
- **Validation:** zod (shared schemas between Worker and React).
- **Agent:** Vercel AI SDK inside the Worker, with function-calling tools. Model Claude Haiku 5.5 (`claude-haiku-5-5`), retry with Claude Sonnet 5.5 (`claude-sonnet-5-5`).
- **Tooling:** Bun (dependencies, scripts, tests), wrangler (dev and deploy).

## 2. Code structure

<!-- Defined in the scaffolding spec. Proposal: src/worker (Hono routes, agent, db), src/web (React), shared/ (zod contracts), migrations/ (D1). Components, layers and their dependency rules are in docs/arquitectura.md; here only how they look in the folder tree. -->

## 3. Technical rules

- Money is stored as integer cents (MXN); margin as a decimal percentage with two decimals. No floating-point money.
- The sell price is calculated in one shared server function (`ceil(buy_cents × (100 + margin) / 100 / 500) × 500`: markup on cost, rounded up to the next $5 — decision 011) and its inverse for the margin (`(sell − buy) / buy × 100`, two decimals; the typed sell price is kept as typed — decision 012), used by the panel, `calcular_precio_venta`, `proponer_actualizacion` and the confirmation. The model never decides a price.
- Buy price and margin are never returned by public routes.
- D1 queries are always parameterized (`prepare(...).bind(...)`).
- Every input is validated with zod on the server, including agent tool arguments.
- No `dangerouslySetInnerHTML`; agent-extracted text is data, never HTML.
- Responses carry `Content-Security-Policy`, `X-Content-Type-Options: nosniff` and `X-Frame-Options: DENY`.
- Mutating requests check `Origin` in addition to `SameSite=Strict`.
- Agent tools only read or create proposals; only admin confirmation changes the catalog.
- Proposals live in tables separate from the catalog; every change is audited (who, when, old, new, source note).
- Note photos are processed in memory; not stored.
- The model API key is a Worker secret (`wrangler secret put`).
- Infrastructure cost stays at zero.

## 4. Data model

**Parts (decision 010):** `id` (UUID), `name`, `brand_id`, `buy_price` (integer cents), `margin` (percentage, two decimals), `sell_price` (integer cents, calculated), plus technical timestamps (`created_at`, `updated_at`). Nothing else: no codes, part numbers, synonyms, measurements or image.

Expected entities: admins, sessions, login attempts, brands (also act as categories — decision 005), parts, price update proposals (old/new buy price, margin used, old/new sell price), new product proposals, audit log.

## 5. Tests

<!-- `bun test`. Where tests live and how D1 is tested locally: defined in the scaffolding spec. -->

## 6. Environments and limits

- Local: `bunx wrangler dev` with local D1.
- Production: Cloudflare Workers + D1.
- Workers free plan (checked 2026-11-29, [Cloudflare limits](https://developers.cloudflare.com/workers/platform/limits/)): 10 ms CPU per request (waiting on `fetch` doesn't count), 50 subrequests per invocation, 100,000 requests/day, 128 MB memory. D1 free limits: check the D1 docs. Password hashing and the agent loop must fit (P-07).
- Minimum dependency versions from security advisories: see S-14 in `docs/seguridad.md`.

## 7. How to document while coding

- `docs/decisiones.md`: every business or architecture decision, with number and date.
- `docs/progreso.md`: what was done and what is next, at the end of every session.
- `docs/specs/` and `docs/fixes/`: one document per spec or fix, with its index in `LEEME.md`.
- `docs/arquitectura.md`: components, layers and dependency rules, flows with diagrams and integrations. Updated in the same PR that moves a boundary or adds a component.
- `docs/seguridad.md`: threats, tools, accepted risks and pending items.
- `docs/deploy.md` and `docs/versiones.md`: how it is released and what each version brings.
