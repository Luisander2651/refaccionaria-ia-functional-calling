# Spec 014 — Review and approve price proposals in the panel

- **Status:** Done (PR #57, 2026-12-12; released in 0.8.0; CA-12 checked by Mario, 2026-12-12)
- **Size:** L
- **Branch:** `spec/014-proposal-review`
- **Depends on:** specs 004, 008, 019
- **Approved by:** Mario Gutierrez, 2026-12-12

## Goal

The admin sees the price proposals Claude created, grouped by batch, and approves or rejects them whole or row by row, optionally typing another sell price before approving. Approving is the only way a proposal changes the catalog, and every approved change is in the Bitácora. New products and deactivations join this screen in spec 027.

## References

- `funcionamiento.md` §6.7 (review), §6.8 (approve and reject), §6.9 (rules).
- Decisions 011 (sell price formula; the proposed sell price is editable before approving), 012 (sell price typed, margin derived), 018 (batch whole or row by row; superseded), 029 (audit entry with origin "proposal"), 032 (guarded write with the part's stamp), 040 (public catalog cache reloads when `updated_at` changes), 050 (proposals from Claude).
- Decision 051: the rules below marked "decision 051", and the design changes.
- Specs 019 (the proposals), 008 (part writes, stamp guard), 004 (audit log, Bitácora), 022 (panel frame).
- Design: "Propuestas por revisar" (`diseno/prototipo/V2-Propuestas.dc.html`); the proposals banner of "Refacciones" (`V2-Refacciones.dc.html`); departures already listed in `diseno/LEEME.md` (batches, origin instead of "Ver conversación", buy → margin → sell).
- Design system v1: buttons (primary, success "Confirmar", danger outline "Rechazar"), badge, input, card (`box`), panel frame and side navigation; tokens only.

## Architecture

- **API routes** `src/worker/routes/proposals.ts` (new) under `/api/admin/proposals`, behind `requireAdmin`; POSTs behind `requireSameOrigin`.
- **New approval service** `src/worker/services/approval.ts`: reads the proposal and the part, recalculates with `changePrice` (A-2), and writes the part, its audit entry and the proposal state in **one D1 batch** (A-4). It is the only new code that writes the catalog, and it is called only from admin routes (never from `src/worker/mcp/`; the A-3 static check covers it).
- **Data access** `src/worker/db/proposals.ts` gains the review reads and the guarded writes.
- **Web** `src/web/admin/Propuestas.tsx` (new), the side navigation item with the pending count, and the banner in `Refacciones.tsx`.
- Respects A-1 to A-7. `arquitectura.md`: flow 4.4 updated with the real routes.

## Scope

- **Screen "Propuestas"** (`/admin/propuestas`):
  - Title "Propuestas por revisar" and lead "Solo al confirmar cambia el precio." (design, without "o se crea el producto" until spec 027).
  - One card per **batch** that has at least one pending row, newest first: origin text (Claude's, plain text), the stamp ("Claude · <admin email> · <date and time>") and its actions **"Confirmar lote"** and **"Rechazar lote"**.
  - One row per price proposal: part name and brand, which price ("Compra" or "Venta"), reason, and **buy → buy, margin, sell → sell** (current → proposed) with the change in percent of the sell price. A **"Precio de venta"** field holds the proposed sell price; the admin may change it (decision 011), and the margin shown follows it. Row actions **"Confirmar"** and **"Rechazar"**.
  - Rows that are no longer pending show their state as a badge ("Confirmada", "Rechazada", "Reemplazada") and no actions.
  - **Outdated** rows (the part changed after the proposal: its `updated_at` differs from the stored one) show the badge "Desactualizada" and their prices **recalculated from the current values** with the same change (percentage or value). An inactive part shows "Refacción inactiva" and only "Rechazar".
  - Empty state: "No hay propuestas por revisar."
  - After an action, the screen reloads the list from the server and says what happened ("Precio actualizado.", "Propuesta rechazada.", "Lote confirmado: 12 precios actualizados.").
- **Side navigation:** item "Propuestas" (after "Refacciones") with a badge of the pending count; on phones under "Más" like the other sections.
- **Banner in "Refacciones":** "Tienes N propuestas por revisar." with a link "Revisar", only when N > 0.
- **Approve one** (`POST /api/admin/proposals/:id/approve`, body `{ sellCents? }`):
  - The server re-reads the proposal (must be `pending`) and the part (must exist and be active), recalculates the price with `changePrice` from the **current** part and the stored change (S-08). If `sellCents` is given, it replaces the sell price: > 0, ≥ the buy price, within range; the margin is derived (decision 012).
  - One D1 batch: the audit entry (kind `price`, origin `proposal`, the proposal id and the batch's origin text; guarded by the part's stamp), the part update (guarded by the same stamp, new `updated_at`), and the proposal `approved` with `decided_by` and `decided_at` (guarded by `state = 'pending'`). If the part changed in between, nothing is written and the answer is `stale` (reload).
  - If the recalculated price equals the current one, the proposal is marked approved with no catalog change and no audit entry (decision 051).
- **Reject one** (`POST /api/admin/proposals/:id/reject`): only `pending` → `rejected` with who and when; nothing else changes; no audit entry (the catalog didn't change).
- **Batch** (`POST /api/admin/proposal-batches/:id/approve` with optional `{ sellCents: { <proposalId>: cents } }`, and `…/reject`): every **pending** row of the batch, with the same rules; rows of inactive parts are left pending and reported. Whole batches of up to 200 rows are written with a fixed number of statements (`json_each`, like spec 019), and each row keeps its own stamp guard: a row whose part changed in the meantime stays pending and is reported (decision 051).
- **Idempotent:** approving or rejecting a proposal that is no longer pending changes nothing and answers `already` with its state.
- Docs: `funcionamiento.md` §6.7–6.8 (decision 051), `arquitectura.md` flow 4.4, `diseno/LEEME.md` (departures, spec 014), `guia-tecnica.md` if it lists routes.

## Out of scope

- New-product and deactivation proposals (spec 027 adds them to this screen).
- Approving by match level ("Confirmar las de coincidencia alta", design; decision 018 decided batch and row only).
- Selecting rows with checkboxes and "Confirmar seleccionados" (design): batch and row actions cover it (design change, decision 051).
- Editing the buy price or the margin before approving: only the sell price is editable (decision 011).
- A history screen of decided proposals (Claude's `listar_propuestas` lists them; the Bitácora shows the applied changes).
- A different rounding for cheap parts (P-18, pending debt).

## Data

No migration: `price_proposals.decided_by` / `decided_at` and `audit_log.proposal_id` / `origin_text` exist (specs 019 and 004).

## API

All under `requireAdmin` (session); POSTs also `requireSameOrigin`. Bodies strict (zod). Ids are UUIDs.

| Method | Route | Receives | Returns | Errors |
| ------ | ----- | -------- | ------- | ------ |
| GET | `/api/admin/proposals` | — | `{ batches: [{ id, origin, channel, adminEmail, createdAt, rows: [{ id, partId, partName, brandName, field, reason, state, current: Price, proposed: Price, outdated, partActive }] }], pending }` (`proposed` already recalculated for outdated rows) | 401 |
| GET | `/api/admin/proposals/count` | — | `{ pending }` | 401 |
| POST | `/api/admin/proposals/:id/approve` | `{ sellCents? }` | `{ state: 'approved', changed }` | 400 `invalid_price` (reason), 404, 409 `already` (state) / `stale` / `inactive` |
| POST | `/api/admin/proposals/:id/reject` | `{}` | `{ state: 'rejected' }` | 404, 409 `already` |
| POST | `/api/admin/proposal-batches/:id/approve` | `{ sellCents?: Record<uuid, int> }` | `{ approved, unchanged, left: [{ id, reason: 'stale' \| 'inactive' }] }` | 400, 404 |
| POST | `/api/admin/proposal-batches/:id/reject` | `{}` | `{ rejected }` | 404 |

## Screens

"Propuestas por revisar" as in Scope, on the panel frame of spec 022 (side navigation on desktop, "Más" on phones). Texts from Claude (origin, reason) are plain text. Money in `formatPesos`, margin in `formatPercent`. "Confirmar" uses the success button, "Rechazar" the danger outline button; "Confirmar lote" primary. Inline confirm before "Rechazar lote" and "Confirmar lote" ("¿Confirmar los 12 precios de este lote?" / "Sí, confirmar" · "Cancelar"), like "Desconectar" in spec 025.

## Rules the server validates

- **R-1:** only an admin session approves or rejects; the admin is the session's, never from the body.
- **R-2:** only `pending` proposals change state; approving recalculates from the current part with `changePrice`; the client sends at most a sell price, validated like a typed one (> 0, ≥ buy, range).
- **R-3:** the part update, its audit entry and the proposal state go in one D1 batch, guarded by the part's stamp and `state = 'pending'` (decision 032).
- **R-4:** an inactive part's proposal can't be approved.
- **R-5:** text from Claude is returned as data (JSON) and rendered as text.

## Security

| Threat | What is required here | Criterion |
| ------ | --------------------- | --------- |
| S-08 | Approve takes only the proposal id (and an optional sell price); the server re-reads, checks pending, recalculates, validates the typed sell price, writes in one batch; idempotent; a tampered stored price is not used | CA-2, CA-3, CA-4, CA-7 |
| S-12 | One audit entry per applied change, in the same batch, with origin `proposal`, the proposal id and the origin text | CA-2, CA-6 |
| S-01 | Every route needs an admin session; POSTs need the same Origin; covered by the all-routes 401 test | CA-9 |
| S-07 | Claude's text (origin, reason) shown as plain text; Claude can't approve (no MCP tool reaches `approval.ts`) | CA-9, CA-10 |

## Acceptance criteria

- **CA-1:** Given two batches with pending price proposals, when the admin opens `GET /api/admin/proposals`, then the batches come newest first with origin, admin email and date, and each row has part, brand, which price, reason, state, current and proposed buy / margin / sell; batches without pending rows are left out; `count` answers the pending total.
- **CA-2:** Given a pending proposal (buy $1,237.00, 35 %, sell $1,670.00 → buy +10 %), when the admin approves it, then the part has buy $1,360.70, margin 35 %, sell $1,840.00 with a new `updated_at`; one audit entry `price` with origin `proposal`, the proposal id and the batch origin text; the proposal is `approved` with the admin and the time; all in one D1 batch; the public catalog shows the new price on the next request.
- **CA-3:** Given the same proposal, when the admin approves with `sellCents: 185000`, then buy is $1,360.70, sell $1,850.00 and the margin is derived (35.96 %); with `sellCents` below the buy price or 0, the answer is 400 `invalid_price` and nothing changes.
- **CA-4:** Given a proposal "buy +10 %" created at buy $1,237.00, when the part's buy price is edited by hand to $1,300.00 before approving, then the list marks it `outdated` with proposed buy $1,430.00, and approving applies $1,430.00 (not the stored $1,360.70); a stored proposed price changed directly in D1 is ignored.
- **CA-5:** When the admin rejects a pending proposal, then it is `rejected` with who and when, and the part and the audit log don't change.
- **CA-6:** Given a batch of 3 pending rows and 1 superseded, when the admin approves the batch, then the 3 parts change with 3 audit entries and the superseded row stays superseded; a row whose part was deactivated stays pending and is reported as `inactive`; rejecting a batch rejects only its pending rows. A 200-row batch is written with a bounded number of D1 calls (counted in the test).
- **CA-7:** Approving twice changes the price once and writes one audit entry (the second answers 409 `already`); approving a rejected or superseded proposal answers 409 `already` and changes nothing.
- **CA-8:** Given a proposal whose part is inactive, approving answers 409 `inactive`; rejecting works.
- **CA-9:** Every new route answers 401 without a session (all-routes test); the POSTs answer 403 with another Origin; bodies with other fields (`buyCents`, `marginBp`, `adminId`) answer 400; a non-UUID id answers 400.
- **CA-10:** The "Propuestas" screen renders batches and rows as described, with origin and reason as plain text (HTML shown as text), the "Desactualizada", "Refacción inactiva" and state badges, the sell price field, and the empty state; the side navigation shows "Propuestas" with the pending count, and "Refacciones" shows the banner only when there are pending proposals.
- **CA-11:** In the screen, changing "Precio de venta" updates the margin shown, and a value below the buy price shows an error and keeps "Confirmar" disabled; "Confirmar lote" and "Rechazar lote" ask for confirmation inline.
- **CA-12:** (by hand) In production after the release, Mario confirms one of the Toledo proposals from spec 019 (adjusting the sell price) and rejects the other; the catalog and the Bitácora show the change; the screen works at 390 px.

## Tests

| Criterion | Test |
| --------- | ---- |
| CA-1, CA-9 | `routes/proposals.test.ts`; `middleware/requireAdmin.test.ts` (all routes) |
| CA-2 to CA-8 | `services/approval.test.ts` and `routes/proposals.test.ts` |
| CA-10, CA-11 | `web/admin/Propuestas.test.tsx`, `AdminHome.test.tsx`, `Refacciones.test.tsx` |
| CA-12 | By hand, production: passed 2026-12-12 (v0.8.0) |

## Task plan

| Task | Files | Criteria | Risk | Done by | Depends on |
| ---- | ----- | -------- | ---- | ------- | ---------- |
| T1 | `shared/proposals.ts` (contracts), `db/proposals.ts` (review reads), `db/approvals.ts` (guarded writes) | CA-1 to CA-8 | High (S-08, S-12) | Main session | — |
| T2 | `services/approval.ts`, `routes/proposals.ts`, tests, all-routes and A-3 checks | CA-1 to CA-9 | High | Main session | T1 |
| T3 | `src/web/api/proposals.ts`, `src/web/admin/Propuestas.tsx`, navigation, banner, tests | CA-10, CA-11 | Medium | `odd:implementador` (worktree) | T2 |
| T4 | Docs, `/odd:seguridad`, local check against the running Worker | — | Low | Main session | T3 |

## Open questions that affect it

- **P-18** (rounding on cheap parts, pending debt): the rule stays; the editable sell price is the workaround.
- **P-07** (free plan): batch approval uses a fixed number of statements; CPU is accepted for now (decision 048).

## Implementation notes

- **As planned**, with these details:
  - The approval writes live in a new `db/approvals.ts`, not in `db/proposals.ts`: spec 019's static check keeps `db/proposals.ts` (used by the MCP tools) from writing `parts` or `audit_log`. The A-3 checks now also forbid `mcp/`, `partLookup` and `proposals` from importing `services/approval` or `db/approvals`.
  - One write path for one row and for a batch: `writeApprovals` takes any number of rows as one JSON value and runs 3 statements (audit insert-select, parts update, proposals update) in one D1 batch, plus one for "no change" rows. A single approval costs 3 D1 calls (read, batch, read back); a 200-row batch 3 (counted in the test).
  - Drizzle's `db.run(sql)` can't go in a D1 batch; the audit insert uses `insert().select()` like spec 004.
  - `services/audit.ts` exports `auditRow` (the validated row) so bulk inserts keep the same validation as `auditStatement`.
  - The all-routes 401 test now spreads its requests over addresses: with the new routes it passed the 120/min limit of one IP (429s).
  - **T3 (by `odd:implementador`, reviewed):** on phones "Propuestas" lives under "Más" (the tab bar keeps 4 slots; `SECTIONS`/`MORE_SECTIONS` became one list with a `tab` flag); the count badge shows in the side bar and in the "Más" list; `AdminShell` fetches the pending count itself when a page doesn't pass it. "Confirmar lote" counts rows that can be approved; "Rechazar lote" all pending rows. Reused `IconInbox`. No correction needed in review.
- **Checked against the running Worker (local, HTTP):** login, list (origin with HTML returned as data), approve with a typed sell price ($1,500.00, margin derived 36.36 %), approve again → 409 `already`, reject, pending count 0, Bitácora entry with origin `proposal` and the proposal id, public catalog shows the new price. The screen itself was not opened in a browser (the Chrome extension was not connected).
- **Tests:** 574 pass. Types, Biome and build pass.
- **Architecture:** respects A-1 to A-7; `arquitectura.md` flow 4.4 and Services row updated.
- **Design:** respects the system v1 (tokens and shared classes; badges with text); departures recorded in decision 051 and `diseno/LEEME.md`.
- **Security (`/odd:seguridad`):** no critical, high or medium. S-08 (re-read, pending check, recalculation, typed price validated, idempotent, tampered stored price ignored), S-12 (audit in the same batch, guarded), S-01 (all-routes 401, Origin), S-07 (Claude's text as data; no MCP path to approval) reviewed with their tests. `bun audit`: only the known esbuild dev advisory.
- **CA-12 (production, 2026-12-12, Mario):** of the two Toledo proposals, one was rejected and the other applied; asking Claude for a new price by value instead of a percentage also worked. Found while checking: the search label of Refacciones and lowercase text from Claude (spec 028).
- **Untested:** the stateful part of the screen (fetch, reload, messages) has no automated test; it worked in CA-12.

### Consumo

<!-- odd-consumo:rama:spec/014-proposal-review -->
Rama `spec/014-proposal-review` en este equipo (plugin odd 0.4.0). Lo actualizan solos los hooks de odd al terminar cada respuesta.

| Quién | Modelo | Respuestas | Entrada (sin caché + escritura) | Lectura de caché | Salida | Minutos activos | Costo estimado (USD) |
| ----- | ------ | ---------- | ------------------------------- | ---------------- | ------ | --------------- | -------------------- |
| Sesión principal | claude-opus-5-5 | 67 | 82,960 | 24,240,444 | 62,380 | 25 | $6.51 |
| odd:implementador: Spec 014 T3 proposals screen | claude-sonnet-5-5 | 18 | 77,890 | 881,036 | 26,992 | 4 | $0.55 |
| **Total** | claude-opus-5-5 | 67 | 82,960 | 24,240,444 | 62,380 |  | $6.51 |
| **Total** | claude-sonnet-5-5 | 18 | 77,890 | 881,036 | 26,992 |  | $0.55 |

**Costo estimado total:** $7.06 (precios del 2026-12-02 de `.claude/odd-precios.json`).
<!-- odd-datos:{"tipo":"rama","rama":"spec/014-proposal-review","carril":null,"version":"0.4.0","desde":"2026-12-12T20:15:05.341Z","respuestas":85,"entrada":180,"escrituraCache":160670,"lecturaCache":25121480,"salida":89372,"minutos":25,"costo":7.063075400000001,"porModelo":{"claude-opus-5-5":{"respuestas":67,"entrada":144,"escrituraCache":82816,"lecturaCache":24240444,"salida":62380},"claude-sonnet-5-5":{"respuestas":18,"entrada":36,"escrituraCache":77854,"lecturaCache":881036,"salida":26992}}} -->
<!-- /odd-consumo:rama:spec/014-proposal-review -->
