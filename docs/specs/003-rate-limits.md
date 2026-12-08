# Spec 003 — Request rate limits (429)

- **Status:** Done (PR #18, merged 2026-12-08; CA-8 production part checked after release 0.2.0)
- **Size:** L (the index had it as M; it adds new functionality to login, which is in the high-risk domain "sessions and authentication")
- **Branch:** `spec/003-rate-limits`
- **Depends on:** spec 001 (Worker and middleware); spec 002 (login route and screen)
- **Approved by:** Mario Gutierrez, 2026-12-08

## Goal

Every request to `/api/*` is counted per IP, and over the limit it gets a 429 before any other work is done. Login has a stricter limit, so a single source cannot spend the free plan's CPU (PBKDF2) and D1 writes on login attempts. The login screen tells the admin to wait a minute.

## References

- P-04 (answered by Mario when this spec was drafted, 2026-12-08): counters in the **Workers Rate Limiting binding**; **10 logins per minute per IP**, **120 requests per minute per IP** for the rest of `/api/*`, **60 per minute per token** for `/mcp` (applied in spec 017). Decision 026.
- `seguridad.md`: S-02 (stricter login rate limit, 429), S-10 (request rate limit), and the Pending item "Login has no request rate limit yet" (from the spec 002 review).
- Decision 022 (the email + IP lockout stays as it is); P-07 (free plan limits).
- Cloudflare docs, "Rate Limiting" binding (read 2026-12-08): `ratelimits` in `wrangler.jsonc`, `simple.period` only 10 or 60 s, `limit({ key })` returns `{ success }`; counts are approximate and per Cloudflare location, not global; wrangler ≥ 4.36.0. The page doesn't say which plans include it.
- Design: screen "Inicio de sesión — Sello pintado" (`diseno/prototipo/Acceso.dc.html`). The design has no rate-limit message; this spec adds one in the style of the existing boxes (see Screens).

## Architecture

- **New integration:** the Cloudflare Rate Limiting binding, two namespaces (`RATE_LIMIT_LOGIN`, `RATE_LIMIT_API`). It goes in `arquitectura.md` §5, and the login flow §4.1 replaces "rate limit is spec 003" with the actual step.
- **Touches:** API routes component, middleware (`src/worker/middleware/rateLimit.ts`, new), `app.ts` (order of middleware), `env.ts` (bindings), contracts (`shared/errors.ts`: new error code), web app (login screen and its API client).
- Respects A-1 to A-7: the middleware talks only to the binding, never to D1; services are not touched.

## Scope

- Middleware that takes a limiter binding and a key (the client IP from `CF-Connecting-IP`, `local` when there is none) and answers 429 when `limit()` returns `success: false`.
- On `/api/*`, it runs **first**, before the Origin check, body parsing and any service.
- `POST /api/auth/login` is counted only by `RATE_LIMIT_LOGIN` (10/60 s). Every other `/api/*` request is counted by `RATE_LIMIT_API` (120/60 s).
- The 429 body is `{ "error": "rate_limited" }` with `Retry-After: 60`, and the usual security headers.
- If the binding is missing or `limit()` throws, the request goes on (fail open) and one log line says so, without the IP or the key. The login lockout (decision 022) still protects passwords in that case.
- Login screen and API client: the `rate_limited` answer shows its own message.
- Docs: `arquitectura.md` §4.1 and §5; `seguridad.md` S-02 and S-10 marked as covered and the Pending item updated; P-04 moved to Answered; `guia-tecnica.md` §6 (free-plan limits) with the binding.

## Out of scope

- `/mcp` and its 60 per minute per token: spec 017 adds its own namespace with the same middleware.
- Static files (`/`, `/admin`, assets): Cloudflare serves them without running the Worker (`run_worker_first` is only `/api/*`), so they are not counted.
- A global, exact limit (Durable Objects or D1): the binding is approximate and per location by design (P-04).
- Stopping logins spread over many IPs: a per-IP limit can't. The lockout per email + IP and the free plan's daily request quota remain the bound; this stays written in the Pending item.
- Changes to the lockout (5 failures in 15 min), the session rules or any login text other than the new message.
- The two observations of the spec 002 manual check (no hint at the 5th failure; `/admin/login` with an open session).

## Data

No tables, columns or migrations. Counters live in the binding.

## API

| Method | Route | Permission | Receives | Returns | Errors |
| ------ | ----- | ---------- | -------- | ------- | ------ |
| any | `/api/*` (all current and future routes, except `/mcp`) | as today | as today | as today | **new:** 429 `rate_limited` + `Retry-After: 60`, before 403 (Origin), 400 (zod), 401 and 429 `locked` |

Contract: `shared/errors.ts` `ApiError.error` gains `rate_limited`.

## Screens

- "Acceso al panel": a 429 `rate_limited` answer shows an amber box like the lockout one (same icon and colors, decision 023): **"Demasiados intentos seguidos."** plus **"Espera un minuto y vuelve a intentarlo."** It is not the lockout: it says nothing about 15 minutes and shows no time.
- Not in the design: the design has no rate-limit state. The message reuses the lockout box so no new style appears; it is recorded in decision 026 as a design addition.
- The panel (`/admin`) doesn't get a message: with 120 requests per minute a person won't reach it. If it happens, `me()` fails like any other error and sends to the login.

## Rules the server validates

| Rule | Answer |
| ---- | ------ |
| More than 10 `POST /api/auth/login` from one IP in 60 s (approximate, per location) | 429 `rate_limited`, `Retry-After: 60`; the body isn't read, PBKDF2 doesn't run, nothing is written to D1 |
| More than 120 other `/api/*` requests from one IP in 60 s (approximate, per location) | 429 `rate_limited`, `Retry-After: 60` |
| Limiter missing or failing | The request continues; one log line `rate_limit_unavailable` with the binding name only |

## Security

| Threat | What is required here | Criterion |
| ------ | --------------------- | --------- |
| S-02 | Stricter login rate limit with 429, on top of the lockout | CA-1, CA-4 |
| S-10 | Request rate limit (429) on the API; spends no D1 writes | CA-2, CA-4 |
| S-11 | The 429 carries no internal detail; the log line has no IP or key | CA-4, CA-5 |
| S-14 | wrangler ≥ 4.36.0 (the binding's minimum) is already met (`^4.170.0`) | CA-6 |

## Acceptance criteria

- **CA-1: Login limit.** Given 10 `POST /api/auth/login` from one IP in the same minute, when the 11th arrives (even with the right password), then it answers 429 `{ "error": "rate_limited" }` with `Retry-After: 60`, and the login service is not called (no PBKDF2, no D1 write). Another IP is not affected.
- **CA-2: API limit.** Given 120 requests to other `/api/*` routes from one IP in the same minute, when the 121st arrives, then it answers 429 `rate_limited` with `Retry-After: 60`. Login requests don't count against this limit, and API requests don't count against the login limit.
- **CA-3: Key.** The key is the value of `CF-Connecting-IP`, an IPv6 address counted by its /64 block (an IPv4-mapped one as its IPv4); with no header (local) it is `local`. No other header (such as `X-Forwarded-For`) is used, so a client can't pick its own key.
- **CA-4: Order and body.** The limit runs before the Origin check and before reading the body: a limited request with a wrong Origin or an invalid body still answers 429, not 403 or 400. The 429 has the security headers of every API answer and only the generic body.
- **CA-5: Fail open.** Given the limiter binding is missing or `limit()` throws, when a request arrives, then it is handled normally and one log line `rate_limit_unavailable` names the binding, with no IP or key.
- **CA-6: Configuration.** `wrangler.jsonc` declares `RATE_LIMIT_LOGIN` (limit 10, period 60) and `RATE_LIMIT_API` (limit 120, period 60) with distinct `namespace_id` values, and has no `remote` binding (the existing guard in `scripts/wrangler-config.test.ts` keeps working).
- **CA-7: Login screen.** Given the login answers 429 `rate_limited`, when the form is sent, then the amber box shows "Demasiados intentos seguidos. Espera un minuto y vuelve a intentarlo.", rendered as text; a 429 `locked` still shows the lockout box with its time.
- **CA-8: Runs locally and in production.** In `wrangler dev`, the 11th login in a minute gets the new message (manual). After the release that includes this spec, the deploy accepts the bindings on the free plan and an 11th login in a minute from one IP answers 429 (manual, with `wrangler tail`).

## Tests

| Criterion | Test |
| --------- | ---- |
| CA-1 | `src/worker/middleware/rateLimit.test.ts` (fake limiter: 11th call → 429, header, body) + `src/worker/app.test.ts` (login route with a fake limiter that refuses: the service spy is not called) |
| CA-2 | `app.test.ts` (fake limiters: login and API counted on separate bindings) |
| CA-3 | `rateLimit.test.ts` (key from `CF-Connecting-IP`; `local` without it; `X-Forwarded-For` ignored; IPv6 by /64, rotating inside a /64 hits the limit) |
| CA-4 | `app.test.ts` (refused + wrong Origin → 429; refused + invalid JSON → 429; security headers present) |
| CA-5 | `rateLimit.test.ts` (binding undefined; `limit()` throws → next handler runs; captured `console` line has no IP) |
| CA-6 | `scripts/wrangler-config.test.ts` (both bindings, limits, periods, distinct ids) |
| CA-7 | `src/web/admin/Login.test.tsx` (message, escaping) + `src/web/api/auth.test.ts` (client maps 429 `rate_limited` apart from `locked`) |
| CA-8 | **Manual:** `wrangler dev` (11 logins in a minute); after the release, `wrangler tail` and the deploy log |

## Task plan

Not delegated: the spec is small and its core (login order, the limit itself) is high risk, which the profile keeps in the main session; a cold agent for the login message would cost more than writing it.

| Task | Files | Criteria | Risk | Done by | Depends on |
| ---- | ----- | -------- | ---- | ------- | ---------- |
| T1 | First, check that `wrangler dev` and `getPlatformProxy` load the `ratelimits` bindings (if they don't, stop and decide with Mario) | CA-8 (local part) | High | Main session | — |
| T2 | `shared/errors.ts`, `wrangler.jsonc`, `src/worker/env.ts`, `scripts/wrangler-config.test.ts` | CA-6 | High (contract) | Main session | T1 |
| T3 | `src/worker/middleware/rateLimit.ts` + test, `src/worker/app.ts` + `app.test.ts` | CA-1 to CA-5 | High | Main session | T2 |
| T4 | `src/web/api/auth.ts`, `src/web/admin/Login.tsx` + tests | CA-7 | Medium | Main session | T2 |
| T5 | `arquitectura.md`, `seguridad.md`, `guia-tecnica.md`, `preguntas-abiertas.md` | — | Low | Main session | T3 |

## Open questions that affect it

- **P-04:** answered (see References), decision 026.
- **P-07:** free plan. **Assumption:** the Rate Limiting binding is available on Workers Free at no cost (the Cloudflare page doesn't say). It is confirmed by the deploy of the next release (CA-8). If the deploy refuses it, nothing else has changed in production (this spec has no migration), the previous version keeps running, and the fallback (counters in D1 for login only) needs a new decision.

## Implementation notes

- **T1:** `getPlatformProxy` (wrangler 4.170.0) loads the `ratelimits` bindings: 10 calls pass, the 11th is refused, other keys are counted apart. `wrangler dev` picked up the new config without a restart.
- **As planned:** `middleware/rateLimit.ts` first on `/api/*` in `app.ts`; `RATE_LIMIT_LOGIN` / `RATE_LIMIT_API` in `wrangler.jsonc` and `env.ts` (optional, for fail open); `rate_limited` in `shared/errors.ts`; the login client tells `locked` from `rate_limited`; amber box on the login screen.
- **Changed after the security review:** IPv6 addresses are counted by their /64 block (`addressKey`), and an IPv4-mapped address as its IPv4. Counting the full address let one client skip the limit by changing addresses inside its block. CA-3 and decision 026 updated.
- **Fail-open log:** once per binding and isolate, so a missing binding doesn't write a line per request.
- **Tests' local env:** it now has the real local limiter; existing auth tests already use a new `CF-Connecting-IP` per call, so nothing changed there.
- **Path variants checked:** `%6Cogin` and `./login` count as login; trailing slash, double slash, uppercase and `;x` answer 404. No way to reach the login handler on the API counter.
- **Checked by hand in `wrangler dev`:** after 10 logins in a minute the API answers `{"error":"rate_limited"}` with 429, `/api/health` still answers 200, and the login screen shows "Demasiados intentos seguidos. Espera un minuto y vuelve a intentarlo."
- **Untested:** CA-8 in production (the deploy accepting the bindings on the free plan, and the 429 with `wrangler tail`): after the next release.
- **Architecture:** adds the Rate Limiting integration (`arquitectura.md` §5, §4.1, §7, decision 026); respects A-1 to A-7 (the middleware never touches D1).
- **Security:** `/odd:seguridad`: one medium (IPv6 rotation) fixed in this branch; two low in Pending (the lockout's IPv6 key, a spec 002 rule for a later fix; logins spread over many IPs, for Mario to accept or not). `bun audit`: only the known esbuild advisory.
- **Tests:** 170 pass. Types, Biome and build pass.

### Consumption

<!-- The table is written automatically by odd's hooks at the end of each answer on the spec branch. Below, by hand: -->

- **Parallel tasks:** not delegated.
- **Main-session corrections to delegated work:** none.
- **Rework rounds:** none.

### Consumo

<!-- odd-consumo:rama:spec/003-rate-limits -->
Rama `spec/003-rate-limits` en este equipo (plugin odd 0.2.0). Lo actualizan solos los hooks de odd al terminar cada respuesta.

| Quién | Modelo | Respuestas | Entrada (sin caché + escritura) | Lectura de caché | Salida | Minutos activos | Costo estimado (USD) |
| ----- | ------ | ---------- | ------------------------------- | ---------------- | ------ | --------------- | -------------------- |
| Sesión principal | claude-opus-5-5 | 41 | 56,958 | 9,362,600 | 37,144 | 11 | $2.90 |
| **Total** | claude-opus-5-5 | 41 | 56,958 | 9,362,600 | 37,144 |  | $2.90 |

**Costo estimado total:** $2.90 (precios del 2026-12-02 de `.claude/odd-precios.json`).
<!-- odd-datos:{"tipo":"rama","rama":"spec/003-rate-limits","carril":null,"version":"0.2.0","desde":"2026-12-08T16:12:39.171Z","respuestas":41,"entrada":86,"escrituraCache":56872,"lecturaCache":9362600,"salida":37144,"minutos":11,"costo":2.900104,"porModelo":{"claude-opus-5-5":{"respuestas":41,"entrada":86,"escrituraCache":56872,"lecturaCache":9362600,"salida":37144}}} -->
<!-- /odd-consumo:rama:spec/003-rate-limits -->
