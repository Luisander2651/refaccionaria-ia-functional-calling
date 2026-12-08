# Fix 001 — Login uses more CPU than the free plan allows

- **Status:** Done (PR #20, merged 2026-12-08)
- **Format:** full (from `/odd:cambio`: a bug against CA-12 of spec 002, in the high-risk domain "sessions and authentication")
- **Origin:** spec 002
- **Branch:** `fix/001-login-cpu`
- **Found by:** the session, with `wrangler tail` on production after release 0.2.0, 2026-12-08
- **Approved by:** Mario Gutierrez, 2026-12-08
- **Version:** PATCH
- **Released in:** 0.2.1

## Symptom

CA-12 of spec 002 requires a production login under **10 ms of CPU** (the Workers free plan limit, P-07). After release 0.2.0, `wrangler tail` on 2026-12-08 showed:

| Request | CPU |
| ------- | --- |
| `POST /api/auth/login` → 401 (wrong password or unknown email), 9 requests | 11 to 17 ms |
| `POST /api/auth/login` → 200 (right password), 2 requests | 13 and 18 ms |
| `GET /api/auth/me`, `POST /api/auth/logout` | 1 to 3 ms |
| `POST /api/auth/login` → 429 `rate_limited` | 0 ms |

Cloudflare didn't cut any of them (outcome `ok`), but they are over the plan's limit, so it may start answering with an error at any time.

## How to reproduce it

Not automatable: the CPU time is the production runtime's. By hand: `bunx wrangler tail refacciones-tortilleras --format json` while logging in at the production `/admin/login`; read `cpuTime` of each `POST /api/auth/login`.

The automatic tests pin what the fix changes: `password.test.ts` (the iteration count) and `auth.test.ts` (an admin stored with another count gets rehashed at login). Both fail before the fix.

## Cause

The iteration count was sized from a measurement on the development machine, not on Cloudflare (decision 022: "7 ms at 60,000"). The production runtime derives PBKDF2 more slowly, and the login request also spends CPU outside the hash (zod, Drizzle, JSON, the token's SHA-256), so 50,000 iterations (`src/worker/services/password.ts:6`) land at 11–18 ms. The spec already expected this risk and left the production check to CA-12.

## Where else it happens

- `burnPasswordCheck` (`password.ts:72`, unknown emails) uses the same constant: fixed by the same change.
- `scripts/create-admin.ts` hashes with the default constant: new passwords get the new count.
- The admin already in production was created today with 50,000; its stored hash keeps that count until it is rehashed (below).
- No other code runs PBKDF2.

## Damage

No data is wrong. The production admin's hash (50,000 iterations) is valid; it only costs more to verify.

## Solution

1. `PBKDF2_ITERATIONS` from 50,000 to **25,000** (decision 027, as decision 022 foresaw). Expected: about half the hash CPU, a login around 6–9 ms. With generated 24-character passwords (144 random bits) a leaked hash stays impractical to crack at any of these counts.
2. **Rehash at login** (chosen by Mario): after a correct password, if the stored count isn't the current one, the service hashes the password again with a new salt and the current count and saves it (new `updateAdminPassword` in `src/worker/db/admins.ts`, Drizzle). Sessions are not revoked. The same path works if the count is raised again some day.
3. No migration, no contract change.

**Side effects, once per admin:**
- That first login after the release costs the old verify (50,000) plus the new hash (25,000), about 1.5 times today's: around 20–27 ms, once. Today 18 ms wasn't cut; if that one login were cut, nothing is saved, the admin tries again, and the way out is `create-admin --remote` (which writes a 25,000 hash).
- Until that admin's first login, a wrong password for that email costs the old 50,000 while an unknown email costs the new 25,000, so timing could tell that the email exists. There is one admin and the window closes at the first login.

**Discarded:**
- Resetting the password with the script instead of rehashing: Mario chose the automatic rehash.
- Moving the database or the auth to another provider (Supabase): talked about the same day; it doesn't remove the Worker's CPU limit and loses the free restore point (see the conversation summary in `progreso.md`).
- A slower but cheaper-per-request scheme (spreading the hash over subrequests): more code for the same safety.

## Security

- **S-02** (slow salted hash, same timing for unknown and known emails): the count goes down but stays salted and slow enough for generated passwords; the timing equality holds again once each admin has logged in once (transitional gap above).
- **S-11:** no new log lines; the rehash never logs the password or the hash.

## Tests

| Test | What it proves |
| ---- | -------------- |
| `src/worker/services/password.test.ts` | `PBKDF2_ITERATIONS` is 25,000 and new hashes use it |
| `src/worker/services/auth.test.ts` | an admin stored with another count logs in, and afterwards its row has the current count, a new salt and still verifies; a wrong password doesn't rewrite the row |
| **Manual** after the release | `wrangler tail`: production logins under 10 ms of CPU (CA-12 of spec 002) |

## Fix notes

- **As proposed:** `PBKDF2_ITERATIONS` = 25,000 (`password.ts`); `updateAdminPassword` in `db/admins.ts` (Drizzle, bound parameters); `login` rehashes after a correct password when the stored count differs (`auth.ts`). No contract or migration changes (checked with `git diff main...HEAD -- shared migrations`).
- **Tests:** the two regression tests failed first (commit `ad73a9a`) and pass now. 171 pass; types and Biome pass.
- **Security (`/odd:seguridad` on the diff):** no new findings. The rehash runs only after the password was verified, with a new salt; nothing is logged; two simultaneous logins may both rehash, and either result is a valid hash of the same password. The transitional timing gap of the Solution section stays until the production admin's first login. `bun audit`: only the known esbuild advisory.
- **Checked after release 0.2.1 (2026-12-08):** the rehash worked (the production admin row reads 25,000; its first login took 38 ms, once). **CA-12 still not met:** 7 correct logins took 14–22 ms of CPU (median 17), about the same as at 50,000; `me` 1–3 ms and `logout` 2–4 ms. The iteration count isn't what drives the login's CPU. Accepted as a low risk and watched (decision 028).

### Consumption

<!-- Written automatically by odd's hooks on the fix branch. -->

### Consumo

<!-- odd-consumo:rama:fix/001-login-cpu -->
Rama `fix/001-login-cpu` en este equipo (plugin odd 0.2.0). Lo actualizan solos los hooks de odd al terminar cada respuesta.

| Quién | Modelo | Respuestas | Entrada (sin caché + escritura) | Lectura de caché | Salida | Minutos activos | Costo estimado (USD) |
| ----- | ------ | ---------- | ------------------------------- | ---------------- | ------ | --------------- | -------------------- |
| Sesión principal | claude-opus-5-5 | 9 | 13,825 | 2,744,333 | 11,253 | 4 | $0.84 |
| **Total** | claude-opus-5-5 | 9 | 13,825 | 2,744,333 | 11,253 |  | $0.84 |

**Costo estimado total:** $0.84 (precios del 2026-12-02 de `.claude/odd-precios.json`).
<!-- odd-datos:{"tipo":"rama","rama":"fix/001-login-cpu","carril":null,"version":"0.2.0","desde":"2026-12-08T17:05:47.615Z","respuestas":9,"entrada":18,"escrituraCache":13807,"lecturaCache":2744333,"salida":11253,"minutos":4,"costo":0.8430336,"porModelo":{"claude-opus-5-5":{"respuestas":9,"entrada":18,"escrituraCache":13807,"lecturaCache":2744333,"salida":11253}}} -->
<!-- /odd-consumo:rama:fix/001-login-cpu -->
