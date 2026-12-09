# Spec 023 — Public catalog request limit: 30 per minute per IP

- **Status:** Done (PR #35, 2026-12-09)
- **Size:** M (`/odd:cambio`: changes a rule of decision 026, one module, no new functionality in a high-risk domain)
- **Branch:** `spec/023-catalog-rate-limit`
- **Depends on:** specs 003 (rate limits), 009 (public catalog routes)
- **Approved by:** Mario Gutierrez, 2026-12-09 (decision 038)

## Goal

Public catalog requests (`/api/catalog/*`) get their own limit of **30 per minute per IP**, counted apart from the 120/min of the rest of `/api`, so that one IP needs ~3 h instead of ~40 min to use up the free plan's daily D1 reads (S-17; catalog of 500–1,000 parts, Mario 2026-12-09). Changes decision 026 (limits per 60 s).

**Architecture:** API routes' middleware (`src/worker/middleware/rateLimit.ts`) and a third Rate Limiting binding in `wrangler.jsonc` (`RATE_LIMIT_CATALOG`, namespace `1003`); `env.ts`. No new component; respects A-1 to A-7. `arquitectura.md` §4.1/§5 and `guia-tecnica.md` §6 list the new binding.

**Design:** doesn't touch screens. The catalog already shows "**Demasiadas búsquedas seguidas.** Espera un minuto y vuelve a intentarlo." on a 429 (spec 009, CA-10).

## Out of scope

- A full-text index (FTS5) or a cache for the search: later, if traffic grows or many-IP abuse shows up (S-17 in Pending).
- Limits across many IPs (a global limit would let anyone close the catalog to everyone).
- Changing the 350 ms typing pause of the screen. One visit costs 2 requests (parts and brands); each search pause, one more; 30/min leaves room for normal use (assumption, checked by hand).
- Login (10/min) and the rest of `/api` (120/min) stay as they are.

## Acceptance criteria

- **CA-1:** Given an IP, when it makes 30 requests to `/api/catalog/*` inside a minute, then the 31st answers 429 `{ "error": "rate_limited" }` with `Retry-After: 60`, before any service runs.
- **CA-2:** Given an IP over the catalog limit, when it calls the rest of `/api` (for example `/api/health` or `/api/auth/me`), then those are counted only on the API limiter and still answer; and catalog requests never use up the 120/min API count.
- **CA-3:** Given the key rules of spec 003 (`CF-Connecting-IP`, IPv6 by /64), then the catalog limit counts with the same key.
- **CA-4:** Given the catalog binding is missing or fails, then catalog requests go on (fail open) and one log line names `RATE_LIMIT_CATALOG`, without IP.
- **CA-5:** `wrangler.jsonc` has `RATE_LIMIT_CATALOG` with limit 30 and period 60 (and the two existing ones unchanged).

## Tests

| Criterion | Test |
| --------- | ---- |
| CA-1 | `src/worker/middleware/rateLimit.test.ts` (fake limiter that refuses after 30) |
| CA-2 | `src/worker/middleware/rateLimit.test.ts` (each path goes to its own limiter) |
| CA-3 | `src/worker/middleware/rateLimit.test.ts` |
| CA-4 | `src/worker/middleware/rateLimit.test.ts` |
| CA-5 | `scripts/wrangler-config.test.ts` |

## Notes

- Security: S-17 (mitigation), S-02/S-10 (same mechanism as spec 003). `/odd:seguridad` runs before the PR (it touches the server).
- Decision on approval: changes decision 026's limits (adds 30/min for `/api/catalog/*`).
- Untested in production until the release that carries it: the third binding on the free plan (the first two work, release 0.2.0).

## Implementation notes

- **As planned.** `limiterFor(method, path)` in `rateLimit.ts` picks the one limiter each request counts on (login, catalog, rest of `/api`); third binding `RATE_LIMIT_CATALOG` (namespace `1003`, 30/60 s). Spec 009's route test now refuses through the catalog binding.
- **Checked by hand** in `bun run dev`: wrangler lists the three bindings; 32 catalog requests from one client → 30 × 200 and 2 × 429; `/api/health` still 200 right after.
- **Security** (`/odd:seguridad`): no findings. Same key and fail open as spec 003; the log line names only the binding. Paths that only look like the catalog (`/api/catalogue`, `/API/catalog`, a trailing slash) count on the API limiter and answer 404 without reading D1. `bun audit`: only the known esbuild dev advisory.
- **Architecture:** respects A-1 to A-7; `arquitectura.md` §5 and `guia-tecnica.md` §6 list the binding. **Design:** doesn't touch screens.
- **Untested:** the third binding on the free plan in production (next release); normal use near the limit (a visit costs 2 requests, then one per search pause).

### Consumo

<!-- odd-consumo:rama:spec/023-catalog-rate-limit -->
Rama `spec/023-catalog-rate-limit` en este equipo (plugin odd 0.3.0). Lo actualizan solos los hooks de odd al terminar cada respuesta.

| Quién | Modelo | Respuestas | Entrada (sin caché + escritura) | Lectura de caché | Salida | Minutos activos | Costo estimado (USD) |
| ----- | ------ | ---------- | ------------------------------- | ---------------- | ------ | --------------- | -------------------- |
| Sesión principal | claude-opus-5-5 | 20 | 24,063 | 5,203,016 | 17,466 | 5 | $1.51 |
| **Total** | claude-opus-5-5 | 20 | 24,063 | 5,203,016 | 17,466 |  | $1.51 |

**Costo estimado total:** $1.51 (precios del 2026-12-02 de `.claude/odd-precios.json`).
<!-- odd-datos:{"tipo":"rama","rama":"spec/023-catalog-rate-limit","carril":null,"version":"0.3.0","desde":"2026-12-09T19:56:55.367Z","respuestas":20,"entrada":42,"escrituraCache":24021,"lecturaCache":5203016,"salida":17466,"minutos":5,"costo":1.5101962000000002,"porModelo":{"claude-opus-5-5":{"respuestas":20,"entrada":42,"escrituraCache":24021,"lecturaCache":5203016,"salida":17466}}} -->
<!-- /odd-consumo:rama:spec/023-catalog-rate-limit -->
