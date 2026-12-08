# Spec 004 — Audit log

- **Status:** Done (PR #23, merged 2026-12-08; the 390 px and 1440 px check is not confirmed yet)
- **Size:** L (the index had it as M; the audit log is a high-risk domain in the profile)
- **Branch:** `spec/004-audit-log`
- **Depends on:** spec 001; spec 002 (admins, `requireAdmin`); spec 021 (side navigation)
- **Approved by:** Mario Gutierrez, 2026-12-08

## Goal

Every change to the catalog leaves a permanent entry (who, when, which part, old value, new value, origin), written in the same D1 batch as the change, and the admin reads them in the "Bitácora" screen of the panel. This spec builds the log, the function the catalog and approval specs (008, 014) call to write it, and the screen; nothing writes entries yet, because the catalog doesn't exist until specs 006 and 008.

## References

- `funcionamiento.md` §5 (manual edits, deactivation and reactivation are audited) and §6.7 (approving writes its audit entry in the same batch).
- `seguridad.md` S-12 (required and tested); `arquitectura.md` A-4 (each catalog write goes in the same D1 batch as its audit entry).
- Decisions 004 (buy price, margin, sell price), 010 (a part is id, name, brand, prices), 017–019 (origin is a proposal from Claude Desktop; deactivation instead of deletion), 024 (Drizzle).
- Design: screen "Bitácora" (`diseno/prototipo/Bitacora.dc.html`). Departures under "Screens".
- Mario, 2026-12-08: "Exportar CSV" stays out of this spec.

## Architecture

- **Touches:** data access (new table and its functions in `src/worker/db/audit.ts`), services (`src/worker/services/audit.ts`), API routes (`/api/admin/audit` under `adminRoutes`), contracts (`shared/audit.ts`), web app (new screen and its nav link).
- **No new component or integration.** Respects A-1 to A-7. A-4 is made concrete: the audit service returns a Drizzle statement that the caller puts in its own `db.batch([...])` with the catalog write; it never runs on its own.
- `arquitectura.md` §2 (data access already lists "audit log") and §4.4 need no change; §7 gains the decision of this spec if one comes out of approval.

## Scope

- Table `audit_log`, its migration, and database triggers that refuse any `UPDATE` or `DELETE` on it.
- `auditStatement(entry)`: validates an entry with zod and returns the insert statement for the caller's batch.
- `GET /api/admin/audit`: entries newest first, 50 per page, with filters.
- Screen "Bitácora" at `/admin/bitacora` and its "Bitácora" link in the side navigation.

## Out of scope

- **Writing entries for real changes:** specs 008 (manual CRUD, deactivate, reactivate) and 014 (approving proposals) call `auditStatement`.
- **"Exportar CSV"** (Mario, 2026-12-08); it can come later through `/odd:cambio`, escaping formula cells.
- Logging logins, sessions or rejections: a rejection is recorded on the proposal (S-12, spec 014), logins in `login_attempts` (spec 002).
- Deleting or archiving old entries: they are kept forever (a few hundred bytes each; D1 free has 5 GB).
- A foreign key to `parts`: that table comes in spec 006, and SQLite can't add a foreign key to an existing table without rebuilding it. The entry keeps the part id and a snapshot of its name.

## Data

New table `audit_log` (Drizzle schema in `src/worker/db/schema.ts`; migration generated with `bun run db:generate`, backward compatible: it only adds a table, indexes and triggers):

| Column | Type | Notes |
| ------ | ---- | ----- |
| `id` | integer, primary key | autoincrement; also the page cursor |
| `at` | text, not null | ISO 8601 UTC |
| `admin_id` | text, not null, FK `admins.id` | who made or approved the change |
| `admin_email` | text, not null | snapshot, so the entry reads the same if the email changes |
| `kind` | text, not null | `price`, `create`, `edit`, `deactivate`, `reactivate` |
| `part_id` | text, not null | UUID of the part (no FK, see Out of scope) |
| `part_name` | text, not null | snapshot of the name at the time |
| `old_value` | text, null | JSON; null for `create` |
| `new_value` | text, not null | JSON |
| `origin` | text, not null | `manual` or `proposal` |
| `proposal_id` | text, null | required when `origin` is `proposal`, null for `manual` |
| `origin_text` | text, null | origin as Claude wrote it on the proposal (≤ 500 characters), only for `proposal` |

Indexes: `audit_log_at` (`at`), `audit_log_kind_at` (`kind`, `at`).

Values (`old_value` / `new_value`) are JSON objects with only these keys, validated by a zod contract in `shared/audit.ts`: `name` (text), `brand` (brand name, text), `buy_cents` (integer), `margin_bp` (margin in hundredths of a percent, integer: 35.5 % → 3550), `sell_cents` (integer), `active` (boolean). Each kind has its required keys: `price` → the three price keys; `create` → all but `active` (new only); `edit` → `name` and/or `brand`; `deactivate`/`reactivate` → `active`.

**Immutability:** a second migration created with `drizzle-kit generate --custom` (two files, written by one task, the only migration step of this spec) adds `BEFORE UPDATE` and `BEFORE DELETE` triggers on `audit_log` that `RAISE(ABORT, 'audit_log is append-only')`. Drizzle's schema can't express triggers, so `--custom` is drizzle-kit's way of adding hand-written SQL; generated files are still never edited by hand.

## API

| Method | Route | Permission | Receives | Returns | Errors |
| ------ | ----- | ---------- | -------- | ------- | ------ |
| GET | `/api/admin/audit` | admin session (`requireAdmin`) | query: `kind?` (one of the five), `origin?` (`manual`/`proposal`), `since?` (ISO date-time), `q?` (≤ 100 characters, part name contains), `before?` (id cursor) | 200 `{ entries: AuditEntry[], nextBefore: number \| null }`, newest first, at most 50 | 401 `unauthorized`; 400 `invalid_request`; 429 `rate_limited` (spec 003) |

Contracts in `shared/audit.ts`: `AuditKind`, `AuditOrigin`, `AuditValue`, `AuditEntry` (all columns, values parsed), `AuditQuery`, `AuditPage`. The service-side input `NewAuditEntry` (without `id`).

## Screens

"Bitácora" (`/admin/bitacora`), inside the panel frame of spec 021 (top bar with the store name; side navigation with "Bitácora" marked as the current page):

- Title **"Bitácora de cambios"** and the line **"Cada cambio de precio, alta, edición, desactivación y reactivación, con quién, cuándo y de dónde salió."**
- Filters: **Buscar** (part name), **Tipo de cambio** (Todos · Precio · Alta · Edición · Desactivación · Reactivación), **Origen** (Todos · Manual · Propuesta de Claude), **Periodo** (Últimos 30 días, the default · Últimos 7 días · Este año · Todo).
- Each entry: date and time in the browser's local time ("28 nov 2026, 12:41"), admin email, kind label, part name, old value → new value, origin ("Manual", or "Propuesta de Claude" with the origin text below it).
- Values are formatted: money `$1,850.00`, margin `35.5 %`, `active` → "Activa" / "Desactivada"; a price entry shows buy, margin and sell, the ones that changed in bold.
- **"Cargar más"** while `nextBefore` isn't null. Empty state: **"Todavía no hay cambios registrados."**; with filters and no results: **"No hay cambios con estos filtros."**
- `/admin/bitacora` without a session goes to `/admin/login`.

Departures from the design (decision 029):
- No "Exportar CSV" button (Mario, 2026-12-08).
- Kinds: "Eliminación" becomes "Desactivación" and "Reactivación" is added (decision 019).
- Origin "Nota de compra" becomes "Propuesta de Claude" with its origin text (decisions 017, 018).
- No part codes (decision 010) and the admin is shown by email (admins have no name, spec 002).

## Rules the server validates

| Rule | Answer |
| ---- | ------ |
| `auditStatement` with an unknown kind, a value with keys outside the list or missing the kind's required keys, `origin` `proposal` without `proposal_id`, or `manual` with one | Throws before any statement is built (a programming error in the calling spec, caught by its tests) |
| Any `UPDATE` or `DELETE` on `audit_log` | The database refuses it (trigger) |
| Query parameter out of the contract (unknown kind, `q` > 100 characters, `before` not a positive integer, `since` not a date-time) | 400 `invalid_request` |
| `q` with `%` or `_` | Matched literally (escaped `LIKE ... ESCAPE`), case-insensitive |

## Security

| Threat | What is required here | Criterion |
| ------ | --------------------- | --------- |
| S-12 | Entry written in the same batch as the change; no route, tool or data function updates or deletes entries; the database itself refuses it | CA-2, CA-3, CA-4 |
| S-01 | The audit route needs an admin session | CA-5 |
| S-06 | Filters go through Drizzle with bound parameters; `LIKE` wildcards escaped | CA-6 |
| S-07 | The origin text (written by Claude) is rendered as text, never HTML | CA-8 |
| S-11 | Errors are the generic ones; no SQL or values in answers or logs | CA-6 |

## Acceptance criteria

- **CA-1: Table.** The migration creates `audit_log` with the columns and indexes above; it only adds (backward compatible), and `scripts/schema-sync.test.ts` keeps the schema and the migrations in step.
- **CA-2: Append-only in the database.** Given an entry in `audit_log`, when any `UPDATE` or `DELETE` runs on it (even straight SQL), then D1 refuses it and the row is unchanged.
- **CA-3: No code path changes entries.** No file under `src/` updates or deletes `audit_log`, and no route accepts `PUT`, `PATCH` or `DELETE` under `/api/admin/audit` (architecture test).
- **CA-4: Same batch as the change.** Given a batch with a change and its `auditStatement`, when the batch succeeds both are written; when another statement of the batch fails, neither the change nor the entry is written. `auditStatement` refuses the invalid entries of "Rules" before building anything.
- **CA-5: Admin only.** `GET /api/admin/audit` without a session answers 401; with one, 200.
- **CA-6: Read and filter.** Entries come newest first, 50 per page, with `nextBefore` for the next page; `kind`, `origin`, `since` and `q` filter as described (`q` matches `%` and `_` literally, case-insensitive); invalid parameters answer 400 `invalid_request`.
- **CA-7: Values.** The response parses with `AuditPage`; old and new values come as objects, not as JSON text.
- **CA-8: Screen.** `/admin/bitacora` shows the texts, filters and entries described, with the formatted values and labels, "Cargar más" and the two empty states; the origin text and the part name are escaped (`<script>` shows as text); no inline styles.
- **CA-9: Navigation.** The side navigation has "Bitácora" before "Ver catálogo público", with `aria-current="page"` on its page; `/admin/bitacora` without a session goes to the login.
- **CA-10: Manual check.** In `bun run dev`, with entries inserted by a test script: filters, "Cargar más", 390 px and 1440 px, focus outline.

## Tests

| Criterion | Test |
| --------- | ---- |
| CA-1 | `scripts/schema-sync.test.ts` (existing) + `scripts/audit-log.test.ts` (columns exist on the local D1) |
| CA-2 | `scripts/audit-log.test.ts` (raw `UPDATE` and `DELETE` throw; the row is unchanged) |
| CA-3 | `src/worker/architecture.test.ts` (no `update(auditLog)` / `delete(auditLog)` / `UPDATE audit_log` / `DELETE FROM audit_log` under `src/`; the route answers 404 to `PUT`/`PATCH`/`DELETE`) |
| CA-4 | `src/worker/services/audit.test.ts` (batch with a fake change table: success writes both; a failing statement leaves neither; invalid entries throw) |
| CA-5 | `src/worker/routes/audit.test.ts` |
| CA-6 | `src/worker/routes/audit.test.ts` (order, page size, cursor, each filter, `%`/`_`, 400 cases) |
| CA-7 | `src/worker/routes/audit.test.ts` (`AuditPage.parse` on the body) |
| CA-8 | `src/web/admin/Bitacora.test.tsx` + `src/web/api/audit.test.ts` |
| CA-9 | `src/web/admin/AdminHome.test.tsx` (nav order, `aria-current`) |
| CA-10 | **Manual** |

## Task plan

| Task | Files | Criteria | Risk | Done by | Depends on |
| ---- | ----- | -------- | ---- | ------- | ---------- |
| T1 | `shared/audit.ts`, `src/worker/db/schema.ts`, the two migrations | CA-1, CA-2 | High (contract, migration, audit) | Main session | — |
| T2 | `src/worker/db/audit.ts`, `src/worker/services/audit.ts`, `src/worker/routes/audit.ts`, `app.ts`/`adminRoutes`, tests, `architecture.test.ts` | CA-3 to CA-7 | High (audit domain) | Main session | T1 |
| T3 | `src/web/api/audit.ts`, `src/web/admin/Bitacora.tsx`, `AdminHome.tsx` (nav), `App.tsx` (route), `admin.css`, tests | CA-8, CA-9 | Medium | `odd:implementador`, in a worktree, in parallel with T2 | T1 |
| T4 | `seguridad.md` (S-12 coverage), `guia-tecnica.md` (custom migrations for triggers), `diseno/LEEME.md`, `progreso.md` | — | Low | Main session | T2, T3 |

## Open questions that affect it

- None in the index. **Assumption:** the value keys (`buy_cents`, `margin_bp`, `sell_cents`, `brand` as the brand name) match how spec 006 stores parts. If 006 decides otherwise (for example the margin with another precision), 006 adjusts `shared/audit.ts`; no entries exist before then.

## Implementation notes

- **T1 (main session):** `shared/audit.ts` (contracts, with the per-kind value rules in `valuesFitKind`), `audit_log` in `schema.ts`, migration `20261208175254_audit_log.sql` (generated) and `20261208175255_audit_log_append_only.sql` (custom, the two triggers). `testing/localEnv.ts` now splits drizzle-kit files on `--> statement-breakpoint` (trigger bodies contain `;`); hand-written files still split on `;` after removing comments. Wrangler applies both locally without changes.
- **T2 (main session):** `db/audit.ts` (`insertAuditEntry` returns the unexecuted insert; `listAuditEntries` with `LIKE ... ESCAPE ''` through Drizzle's `sql` tag), `services/audit.ts` (`auditStatement`, `readAudit`), `routes/audit.ts` mounted under `adminRoutes`. Timestamps must be UTC (`Z`); an offset is refused.
  - The CA-1/CA-2 test lives in `scripts/audit-log.test.ts`, not in `src/worker/db/`: it needs raw `prepare()` to prove the triggers, and `scripts/db-rules.test.ts` forbids `prepare()` under `db/`.
  - A route test first "found" the route open without a session; the bug was in the test (an explicit `undefined` took the default cookie). The real app answers 401, checked separately.
- **T3 (`odd:implementador`, worktree, in parallel with T2):** `api/audit.ts`, `admin/Bitacora.tsx` (pure `BitacoraView` + stateful page with a 300 ms search debounce and an error box "No se pudo cargar la bitácora. Intenta de nuevo."), `AdminShell` with `current` and `children`, the nav link, the route, CSS. **Corrected in review:** the empty state treated the default 30 days as "no filter", so it could say "Todavía no hay cambios registrados." while older entries existed; now only "Todo" with nothing else set counts as no filter.
- **Checked by hand in `wrangler dev`** (60 local sample entries): formatting, "—" on create, `<script>` shown as text, "Bitácora" marked in the nav, "Todo" → 50 + "Cargar más" → 60, kind filter, search with no results. The order is by id (insertion), which matches time in real use; the sample script inserted newest first, so it looked reversed.
- **Untested:** the 390 px and 1440 px layouts (the session's browser window is fixed); the stateful page's effects have no automatic test. Biome reports one warning (`noDescendingSpecificity`) in `admin.css`, not an error.
- **Architecture:** respects A-1 to A-7; A-4 is concrete in `auditStatement`. No new component or integration.
- **Security:** `/odd:seguridad`: no findings. Session required (test); filters bound and `LIKE` escaped; origin text rendered as text (test and by hand); entries can't change (triggers + architecture test + no route); errors generic. `bun audit`: only the known esbuild advisory.
- **Tests:** 206 pass. Types, Biome and build pass.

### Consumption

<!-- The table is written automatically by odd's hooks on the spec branch. Below, by hand: -->

- **Parallel tasks:** T3 (agent, ~4 min) in parallel with T2 (main session).
- **Main-session corrections to delegated work:** one (empty-state rule).
- **Rework rounds:** none.

### Consumo

<!-- odd-consumo:rama:spec/004-audit-log -->
Rama `spec/004-audit-log` en este equipo (plugin odd 0.2.0). Lo actualizan solos los hooks de odd al terminar cada respuesta.

| Quién | Modelo | Respuestas | Entrada (sin caché + escritura) | Lectura de caché | Salida | Minutos activos | Costo estimado (USD) |
| ----- | ------ | ---------- | ------------------------------- | ---------------- | ------ | --------------- | -------------------- |
| Sesión principal | claude-opus-5-5 | 59 | 72,392 | 23,159,720 | 52,329 | 23 | $6.04 |
| odd:implementador: Spec 004 T3: Bitácora screen | claude-sonnet-5-5 | 13 | 53,309 | 476,138 | 20,199 | 3 | $0.38 |
| **Total** | claude-opus-5-5 | 59 | 72,392 | 23,159,720 | 52,329 |  | $6.04 |
| **Total** | claude-sonnet-5-5 | 13 | 53,309 | 476,138 | 20,199 |  | $0.38 |

**Costo estimado total:** $6.42 (precios del 2026-12-02 de `.claude/odd-precios.json`).
<!-- odd-datos:{"tipo":"rama","rama":"spec/004-audit-log","carril":null,"version":"0.2.0","desde":"2026-12-08T17:43:27.383Z","respuestas":72,"entrada":148,"escrituraCache":125553,"lecturaCache":23635858,"salida":72528,"minutos":23,"costo":6.4232253,"porModelo":{"claude-opus-5-5":{"respuestas":59,"entrada":122,"escrituraCache":72270,"lecturaCache":23159720,"salida":52329},"claude-sonnet-5-5":{"respuestas":13,"entrada":26,"escrituraCache":53283,"lecturaCache":476138,"salida":20199}}} -->
<!-- /odd-consumo:rama:spec/004-audit-log -->
