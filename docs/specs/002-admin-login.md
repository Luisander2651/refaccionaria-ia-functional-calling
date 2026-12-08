# Spec 002 — Admin login and sessions

- **Status:** Done (PR #12, merged 2026-12-04; CA-11 checked by hand on 2026-12-08 except the 390 px layout; CA-12 production CPU still to check after the release that includes this spec)
- **Size:** L
- **Branch:** `spec/002-admin-login`
- **Depends on:** spec 001
- **Approved by:** Mario Gutierrez, 2026-12-04

## Goal

The admin logs in to the panel with email and password, stays logged in for a work day, and logs out. Every panel route answers 401 without a valid session. Admins are created, and their passwords reset, from the console with a script; there is no sign-up.

## References

- `funcionamiento.md` §2 (roles) and §3 (Module 0 — Login).
- `arquitectura.md` §4.1 (login flow), A-1, A-6.
- `seguridad.md`: S-01, S-02, S-03, S-04, S-05, S-06, S-11.
- Open questions P-02, P-03 and P-07 (answered when this spec is approved, decision 022); P-04 (the login rate limit is spec 003).
- Design: screen "Inicio de sesión" (`diseno/prototipo/Acceso.dc.html`, "Sello pintado" copy of 2026-12-04; login, error with remaining attempts, lockout). Decision 023.

## Architecture

- **API routes:** new `routes/auth.ts`, plus an auth middleware for `/api/admin/*` and the session routes.
- **Services:** new `services/auth.ts` (login, logout, session check, lockout).
- **Data access:** new `db/admins.ts`, `db/sessions.ts` and `db/loginAttempts.ts`.
- **Contracts:** new `shared/auth.ts`.
- **Web app:** login screen and a minimal `/admin` shell.
- Respects A-1 to A-7. The login flow (`arquitectura.md` §4.1) is updated with the lockout and the Origin check.
- **No new components.** The admin script (`scripts/create-admin.ts`) is tooling: it uses the same hashing function and talks to D1 directly (local) or through the D1 HTTP API (remote), always with bound parameters.

## Scope

- **Login:** email and password.
  - The session lasts **8 h at most, or 1 h without use**.
  - The lockout counts by **typed email + IP**: 5 failures in 15 min lock that pair for 15 min.
  - The response says how many attempts are left. It behaves the same for an email that doesn't exist.
- **Logout,** and `GET /api/auth/me` (who is logged in).
- **Auth middleware** for `/api/admin/*`, `/api/auth/me` and `/api/auth/logout`.
- **Origin check** on every mutating request.
- **Password hashing:** PBKDF2-SHA256 with a random salt. The iteration count is stored with each hash.
- **`scripts/create-admin.ts`:** creates an admin, or resets an existing admin's password.
  - It generates a 24-character random password and prints it once.
  - Resetting a password revokes that admin's sessions.
- **Screens:** "Acceso al panel" (`/admin/login`), and a minimal `/admin` page with the admin's email and "Cerrar sesión". The panel's menu and content come with specs 007 and 008.

## Out of scope

- **Request rate limits and their 429** for login, the MCP and public routes: spec 003 (P-04). This spec's 429 is only the lockout.
- **Password recovery by email** (`funcionamiento.md` §7). Resetting is done from the console with the script.
- Several roles; an admin list or admin management in the panel.
- OAuth for Claude Desktop: spec 017. It will reuse this login.
- Measuring the CPU per request in production beyond the manual check of CA-12.

## Data

Migration `0002_auth.sql`. It is backward compatible: it only adds tables.

| Table | Columns | Notes |
| ----- | ------- | ----- |
| `admins` | `id` TEXT PK (UUID), `email` TEXT NOT NULL UNIQUE (stored lowercase), `password_hash` TEXT (hex), `password_salt` TEXT (hex, 16 bytes), `password_iterations` INTEGER, `created_at`, `updated_at` | Email normalized: trimmed, lowercase |
| `sessions` | `token_hash` TEXT PK (SHA-256 hex of the token), `admin_id` TEXT FK → `admins.id`, `created_at`, `last_seen_at`, `expires_at`, `revoked_at` NULL | The token itself is never stored |
| `login_attempts` | `id` INTEGER PK, `email` TEXT (typed, normalized), `ip` TEXT, `attempted_at`, `succeeded` INTEGER (0/1) | Index on (`email`, `ip`, `attempted_at`). Rows older than 24 h are deleted on later logins |

Dates are ISO 8601 UTC text.

## API

Contracts in `shared/auth.ts`. `ApiError` gains `invalid_request`, `invalid_credentials`, `locked`, `unauthorized` and `forbidden`.

| Method | Route | Permission | Receives | Returns | Errors |
| ------ | ----- | ---------- | -------- | ------- | ------ |
| POST | `/api/auth/login` | Public (own Origin) | `{ email, password }` (email ≤ 254, password ≤ 128) | 200 `{ email }` + `Set-Cookie` | 400 `invalid_request`; 401 `invalid_credentials` + `remainingAttempts`; 429 `locked` + `retryAt`; 403 `forbidden` (Origin) |
| POST | `/api/auth/logout` | Session (own Origin) | — | 204 + cookie cleared | 401, 403 |
| GET | `/api/auth/me` | Session | — | 200 `{ email }` | 401 `unauthorized` |
| any | `/api/admin/*` | Session | — | — (routes come with later specs) | 401 `unauthorized` |

**Cookie:** `__Host-session=<token>`, with `HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=28800`.

## Screens

**"Acceso al panel" (`/admin/login`),** following `Acceso.dc.html`, "Sello pintado" copy of 2026-12-04 (decision 023):
- **Layout:**
  - cream background (`#FFFAEB`) with a light grain;
  - left: the painted seal (yellow ring, white center, the arcs "POR SU COLOR Y SABOR" and "SIEMPRE SERÁ LA MEJOR", the checkered cloth and tortillas inside);
  - right: a white card with a 3 px black border, 20 px radius and an 8 px yellow offset shadow;
  - bottom: a blue checkered strip.
  - On mobile (390 px) the seal goes above the card.
- **Card texts:**
  - red brand tag "Refaccionaria Gutiérrez" (the design says "Gutiérrez");
  - title "Acceso al panel" (the design says "¡Qué gusto verte!");
  - "Entra al panel para mantener al día el catálogo de refacciones.";
  - fields "Correo" and "Contraseña", with a button to show or hide the password;
  - red button "Entrar al panel" with an arrow;
  - the note "Tu sesión se cierra sola tras un rato sin uso. ¿Olvidaste tu contraseña? Por ahora la restablece el administrador desde la consola.";
  - outside the card, the link "Volver al catálogo".
- **Error** (red box with icon): "Correo o contraseña incorrectos." plus "Te quedan N intentos antes de un bloqueo de 15 minutos.".
- **Lockout** (amber box with icon): "Acceso bloqueado por 15 minutos." plus "Hubo demasiados intentos fallidos. Podrás intentar de nuevo a las HH:MM." in the browser's local time.
- The design's inline styles become classes, because the CSP blocks inline styles. The seal and the icons are inline SVG with presentation attributes. The design's fonts and colors come from the profile; focus outline as usual.

**`/admin`:**
- with a session, it shows the brand header, the admin's email and "Cerrar sesión";
- without a session (`/api/auth/me` → 401), it goes to `/admin/login`;
- after logging in, it returns to `/admin`.

Differences from the design: only the title and the brand tag (decision 023). The design's sample data ("2 intentos", the "13:05" time) is not copied.

## Rules the server validates

| Rule | Error |
| ---- | ----- |
| Body of login matches the contract (email format, lengths) | 400 `invalid_request` |
| The email + IP pair has ≥ 5 failures in the last 15 min (since its last success) | 429 `locked`, `retryAt` = last failure + 15 min. The password is not checked, not even a correct one |
| Unknown email or wrong password: same body, same status. An unknown email still runs PBKDF2 (with a dummy salt) so the timing is similar | 401 `invalid_credentials`, `remainingAttempts` |
| Session: token hash exists, not revoked, `expires_at` (created + 8 h) not passed, `last_seen_at` + 1 h not passed | 401 `unauthorized` (cookie cleared) |
| `last_seen_at` is updated at most every 5 min (to limit D1 writes) | — |
| POST/PUT/PATCH/DELETE with a missing `Origin`, or one different from the request's own origin | 403 `forbidden` |

## Security

| Threat | What is required here | Criterion |
| ------ | --------------------- | --------- |
| S-01 | One middleware covers `/api/admin/*` and the session routes; a test iterates over every registered route under them, including encoded paths | CA-7 |
| S-02 | Lockout by email + IP; same answer for unknown email and wrong password; slow salted hash; constant-time comparison; generated long passwords | CA-2, CA-3, CA-9, CA-10 |
| S-03 | ≥ 128-bit random token, stored hashed; cookie flags; new token on every login; logout and expiry revoke on the server | CA-1, CA-4, CA-5, CA-6 |
| S-04 | `SameSite=Strict` plus the Origin check on mutating requests | CA-8 |
| S-05 | The login screen renders server messages as text | CA-11 |
| S-06 | Every query uses `prepare().bind()`; `' OR 1=1 --` as password is just a wrong login, and as email it is refused by zod (400) | CA-2 |
| S-11 | Passwords, tokens and hashes never appear in responses or logs; errors are generic | CA-1, CA-9 |

## Acceptance criteria

- **CA-1: Login.** Given an admin with the right password, when `POST /api/auth/login` is called, then:
  - it answers 200 `{ email }` and `Set-Cookie: __Host-session=…; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=28800`;
  - D1 stores the SHA-256 of the token, never the token;
  - the token has at least 128 bits of randomness (32 random bytes, base64url).
- **CA-2: Same answer.** Given an unknown email, a wrong password, or `' OR 1=1 --` as password, then the answer is the same 401 `invalid_credentials` with `remainingAttempts`. The body is identical for an unknown and a known email. `' OR 1=1 --` as email is not an email: 400 `invalid_request`, before any query.
- **CA-3: Lockout** (P-02). Given 5 failures in 15 min for the same email + IP, then the 6th attempt answers 429 `locked` with `retryAt`, **even with the right password**.
  - The same email from another IP can still log in.
  - After `retryAt` the pair can try again.
  - A success resets the count.
- **CA-4: Expiry** (P-03). A session is refused (401) after 8 h from login, or after 1 h without requests. Tested with a controllable clock.
- **CA-5: Logout.** After `POST /api/auth/logout`, the same cookie gets 401: the session is revoked on the server, not only the cookie cleared.
- **CA-6: New token.** Two logins of the same admin give two different tokens, and both sessions are stored.
- **CA-7: Protected routes** (S-01). Without a cookie, with an unknown, expired or revoked token, every route under `/api/admin/*` and the session routes answers 401. This includes encoded paths such as `/api/%61dmin/x` and `/api//admin/x`. Public routes other than GET answer 404 or 405.
- **CA-8: Origin** (S-04). A POST to login or logout with a foreign `Origin`, or without one, answers 403; with the own origin it passes.
- **CA-9: Hash.**
  - The stored hash is not the password.
  - Two admins with the same password have different salts and hashes.
  - Verification uses constant-time comparison.
  - The iteration count stored with the hash is the one used to verify, so it can be raised later without breaking existing passwords.
  - No log line contains the password, the token or the hash.
- **CA-10: Admin script.**
  - `bun scripts/create-admin.ts <email> --local` creates the admin in the local D1. `--remote` creates it in production through the D1 HTTP API with bound parameters, using `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` from the shell.
  - It prints a 24-character random password once.
  - With an existing email, it resets the password and revokes that admin's sessions.
  - An invalid email is refused before touching the database.
- **CA-11: Screens.**
  - `/admin/login` shows the texts of the "Sello pintado" design, with the title "Acceso al panel" and the tag "Refaccionaria Gutiérrez" (decision 023); the password can be shown and hidden.
  - A wrong login shows the error and the remaining attempts; a lockout shows the time to retry.
  - Messages are rendered as text.
  - A successful login goes to `/admin`. `/admin` without a session goes to `/admin/login`. "Cerrar sesión" logs out and returns to `/admin/login`.
- **CA-12: CPU** (P-07, manual). *Failed in production after release 0.2.0 (11–18 ms); corrected by fix 001 (25,000 iterations, rehash at login, decision 027). Still 14–22 ms after 0.2.1: accepted as a low risk and watched (decision 028).*
  - The iteration count starts at **50,000**.
  - After the release that includes this spec, a production login is observed with `wrangler tail`, whose `cpuTime` must be under 10 ms.
  - If it isn't, the count is lowered with a new decision. The generated 24-character passwords keep a leaked hash impractical to crack.

## Tests

| Criterion | Test |
| --------- | ---- |
| CA-1 | `src/worker/routes/auth.test.ts` (cookie flags, D1 row has the hash, token length) |
| CA-2 | `src/worker/routes/auth.test.ts` (unknown vs known email bodies equal; SQL text as email) |
| CA-3 | `src/worker/services/auth.test.ts` (5 failures → locked even with the right password; other IP; after `retryAt`; reset on success) |
| CA-4 | `src/worker/services/auth.test.ts` (clock injected) |
| CA-5, CA-6 | `src/worker/routes/auth.test.ts` |
| CA-7 | `src/worker/middleware/requireAdmin.test.ts` (iterates over registered routes plus encoded variants) |
| CA-8 | `src/worker/middleware/origin.test.ts` |
| CA-9 | `src/worker/services/password.test.ts` + a test that captures `console` during login and finds no secret |
| CA-10 | `scripts/create-admin.test.ts` (local mode against the local D1; remote mode against a fake HTTP API that checks the body has `params` and no values inside `sql`) |
| CA-11 | `src/web/admin/Login.test.tsx` (texts, error and lockout messages, escaping, no inline styles) and `src/web/api/auth.test.ts` (every answer of the API client) + **manual** in `bun run dev`: submit, redirects, logout, 390 px, focus, CSP console |
| CA-12 | **Manual:** `wrangler tail` during a production login after the next release |

## Task plan

Contracts (`shared/auth.ts`, `shared/errors.ts`) and the migration go first, in the main session, and are committed before the agent starts.

| Task | Files | Criteria | Risk | Done by | Depends on |
| ---- | ----- | -------- | ---- | ------- | ---------- |
| T1 | `shared/auth.ts`, `shared/errors.ts`, `migrations/0002_auth.sql` | base of all | High (contracts) | Main session | — |
| T2 | `src/worker/services/password.ts`, `db/admins.ts`, `db/sessions.ts`, `db/loginAttempts.ts`, `services/auth.ts`, `middleware/requireAdmin.ts`, `middleware/origin.ts`, `routes/auth.ts`, `app.ts` and their tests | CA-1 to CA-9 | High (S-01 to S-04, S-06, S-11) | Main session | T1 |
| T3 | `scripts/create-admin.ts` and its test | CA-10 | High (production credentials, hashing) | Main session | T2 (`password.ts`) |
| T4 | `src/web/api/auth.ts`, `src/web/admin/*` (login screen, `/admin` shell), `src/web/App.tsx` routing and their tests | CA-11 | Medium (screens; no server rules) | `odd:implementador`, worktree, in parallel with T2 | T1 |
| T5 | `docs/` (arquitectura, guia-tecnica §2, deploy one-time setup step 7, progress) | — | Low | Main session (small) | T2–T4 |

## Open questions that affect it

- **P-02, P-03:** answered by Mario when he approved the scope (decision 022): lockout by email + IP; 8 h / 1 h.
- **P-07:** hashing fits by measuring (CA-12). The rest of P-07 (MCP batch calls) stays open for specs 017 and 019.
- **P-04:** not here; spec 003.

## Implementation notes

- **Done as planned:** T1 to T3 in the main session; T4 (screens) by `odd:implementador` in a worktree, in parallel with T2; T5 (docs) in the main session.
- **Changes from the plan:**
  - **Lockout rule made precise.** Counting only the failures of the last 15 min would unlock the pair a minute after the 5th failure, once the 1st left the window. The rule implemented: locked while the newest 5 failures since the last success fit in 15 min and 15 min haven't passed since the newest one (`lockedUntil`, tested at minute 18).
  - **CA-2:** `' OR 1=1 --` as email is refused by zod (400) before any query; as password it is a wrong login (401). The criterion was corrected on approval day, before coding.
  - **CA-7:** encoded paths that Hono decodes to a protected route (`/api/%61dmin/x`, `/api/auth/%6de`) answer 401; paths that don't match (`/api//admin/x`, `/api/admin/%2e%2e/x`) answer 404. None reaches a handler without a session (the test accepts 401 or 404 and checks that no handler answered).
  - `/api/admin` has no routes yet: it is a sub-app with `requireAdmin` on `*`, so every path under it needs a session first. Later specs add their routes there.
  - `scripts/create-admin.ts --local` uses the persisted local D1 of `wrangler dev` (`getPlatformProxy` with `persist: true`). `--remote` uses the D1 HTTP API `/query` with `params`.
- **T4 (agent):**
  - It added `src/web/admin/navigate.ts`.
  - The tooling tsconfig gained `DOM` and `vite/client`, so the web tests can render components; documented in `guia-tecnica.md` §2.
  - The first version left out the show-password button and the icons; the redesign above added them.
  - Reviewed in the main session: responses are validated with the shared contracts, no `dangerouslySetInnerHTML`, no inline styles (they would break the CSP), and texts match the design.
- **New login design (2026-12-04, during the PR):**
  - Mario brought a new copy of "Inicio de sesión" ("Sello pintado") with `/odd:diseno actualizar` and asked to adopt it in this spec.
  - Two departures from it: the title "Acceso al panel" and the tag "Refaccionaria Gutiérrez" (decision 023).
  - The screen was redone in the main session: the seal is `src/web/admin/Seal.tsx` (inline SVG, presentation attributes only); icons, the show-password button, grain and the checkered strip are in `admin.css` with classes, because of the CSP.
  - The show-password button and the icons, which T4 had left out, are now in.
  - Checked with headless Chrome screenshots of the build at 1440 px and at a real 390 px width (in an iframe). That check caught an email field shorter than 44 px, fixed.
- **End-to-end check in `wrangler dev` (workerd):**
  - local migration and `create-admin --local`;
  - a wrong password and an unknown email give the same 401 with 4 attempts left; no `Origin` → 403;
  - login → 200 with the `__Host-session` cookie and all its flags; `me` → 200; logout → 204, then `me` → 401;
  - `/admin/login` → 200 with CSP and HSTS.
- **Architecture:** respects A-1 to A-7. Only `db/` runs SQL; routes call services; contracts are in `shared/`. `arquitectura.md` §4.1 is updated; no new components.
- **Security (`/odd:seguridad`):** no critical or high findings.
  - **Medium, fixed:** the clean-up of old login attempts ran only after a successful login, so failed logins could grow the table without limit. Now it runs on every checked attempt (tested).
  - **Medium, in Pending:** login has no request rate limit until spec 003, so many IPs could spend CPU and D1 writes. The email + IP lockout already stops guessing from one place.
  - **Checked without findings:**
    - S-01, S-03, S-04, S-06, S-11;
    - S-02: the same iterations for unknown and known emails;
    - `CF-Connecting-IP` is set by Cloudflare and a client can't spoof it there;
    - the email is normalized before counting, so `Admin@` and `admin@` are the same pair.
  - `bun audit`: 0 vulnerabilities.
- **Tests:** 129 pass (42 new). Types, Biome and build pass.
- **Untested:** the browser interactions of CA-11 (manual, `bun run dev`) and CA-12 (CPU of a production login with `wrangler tail`, after the release that includes this spec).
- **CA-11 manual check (2026-12-08, Chrome against `wrangler dev`, after the merge):**
  - Passed: `/admin` without a session goes to `/admin/login`; the "Sello pintado" texts, title and tag; show/hide password (`type` and `aria-pressed` switch); a wrong login shows "Correo o contraseña incorrectos" with the remaining attempts (4 down to 1); the 6th attempt shows the amber lockout box with the retry time; a correct login (typed by the admin) opens `/admin` with the email and "Cerrar sesión"; "Cerrar sesión" returns to `/admin/login` and `/api/auth/me` then answers 401; the session cookie is not readable from JavaScript (HttpOnly); focus outline visible on email, password, the eye button and the submit button; no console messages (no CSP errors) on load and through the whole flow.
  - Not checked: the 390 px layout (the browser window could not be resized; check it with DevTools device mode).
  - Observations, not defects against the spec: the 5th failure shows only "Correo o contraseña incorrectos." with no hint that the next try is locked (the spec answers `locked` from the 6th, CA-3); `/admin/login` with an open session stays on the login instead of going to `/admin` (not required by the spec).

### Consumption

<!-- Written automatically by odd's hooks on the spec branch. -->

### Consumo

<!-- odd-consumo:rama:spec/002-admin-login -->
Rama `spec/002-admin-login` en este equipo (plugin odd 0.2.0). Lo actualizan solos los hooks de odd al terminar cada respuesta.

| Quién | Modelo | Respuestas | Entrada (sin caché + escritura) | Lectura de caché | Salida | Minutos activos | Costo estimado (USD) |
| ----- | ------ | ---------- | ------------------------------- | ---------------- | ------ | --------------- | -------------------- |
| Sesión principal | claude-opus-5-5 | 96 | 888,056 | 35,678,932 | 93,768 | 41 | $13.45 |
| web-fetch: Read new login design page | claude-haiku-5-5 | 2 | 6,884 | 4,801 | 1,016 | 0 | $0.00 |
| odd:implementador: T4 login screens spec 002 | claude-sonnet-5-5 | 12 | 53,015 | 397,727 | 21,011 | 3 | $0.38 |
| **Total** | claude-opus-5-5 | 96 | 888,056 | 35,678,932 | 93,768 |  | $13.45 |
| **Total** | claude-haiku-5-5 | 2 | 6,884 | 4,801 | 1,016 |  | $0.00 |
| **Total** | claude-sonnet-5-5 | 12 | 53,015 | 397,727 | 21,011 |  | $0.38 |

**Costo estimado total:** $13.84 (precios del 2026-12-02 de `.claude/odd-precios.json`).
<!-- odd-datos:{"tipo":"rama","rama":"spec/002-admin-login","carril":null,"version":"0.2.0","desde":"2026-12-04T22:03:28.682Z","respuestas":110,"entrada":242,"escrituraCache":947713,"lecturaCache":36081460,"salida":115795,"minutos":41,"costo":13.83503701,"porModelo":{"claude-opus-5-5":{"respuestas":96,"entrada":214,"escrituraCache":887842,"lecturaCache":35678932,"salida":93768},"claude-haiku-5-5":{"respuestas":2,"entrada":4,"escrituraCache":6880,"lecturaCache":4801,"salida":1016},"claude-sonnet-5-5":{"respuestas":12,"entrada":24,"escrituraCache":52991,"lecturaCache":397727,"salida":21011}}} -->
<!-- /odd-consumo:rama:spec/002-admin-login -->
