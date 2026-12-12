# Spec 029 — Review new-product and deactivation proposals in the panel

- **Status:** Done (PR #61, 2026-12-12; released in 0.9.0; CA-12 checked by Mario, 2026-12-12)
- **Size:** L
- **Branch:** `spec/029-review-new-and-deactivation`
- **Depends on:** specs 014, 027, 005, 008
- **Approved by:** Mario Gutierrez, 2026-12-12

## Goal

In "Propuestas por revisar", the admin also reviews the new products and deactivations Claude proposed (spec 027): confirming a new product creates the part (the admin picks or creates the brand and types the margin or the sell price), confirming a deactivation deactivates the part, and either can be rejected. Every change goes to the Bitácora. With this, 0.9.0 ships 027, 028 and 029.

## References

- `funcionamiento.md` §6.5 (new product), §6.6 (deactivation), §6.7–6.8 (review, approve, reject).
- Decisions 006 (no default margin; the admin types it in the proposal), 011 and 012 (sell price from margin, rounded up to $5; or sell typed and margin derived), 019 (deactivating; reactivation from the panel), 030 (brand naming), 032 (guarded writes), 049 (unknown brand kept as text; chosen or created when approving), 051 (approval rules of spec 014), 053 (possible duplicates).
- Decision 054: the details marked "decision 054".
- Specs 014 (screen and approval service), 027 (the proposals), 005 (brands), 008 (part create and deactivate with audit).
- Design: "Propuestas por revisar", section "Productos nuevos" (`V2-Propuestas.dc.html`); departures in `diseno/LEEME.md` ("possible new products": name, buy price, suggested brand, **margin %** field, "needs margin"). Design system v1: inputs, select, badge, buttons.

## Architecture

- **Approval service** `services/approval.ts` and **data access** `db/approvals.ts` gain the two kinds (still the only proposal code that writes the catalog; called only from admin routes, A-3).
- **Routes** `routes/proposals.ts`: the same approve and reject routes serve every kind (the id is looked up in the three tables); the approve body gains the new-product fields.
- **Web** `src/web/admin/Propuestas.tsx` and `src/web/api/proposals.ts`: rows of the two kinds; the brand list comes from the existing brands route.
- Respects A-1 to A-7. `arquitectura.md` flow 4.4 updated.

## Scope

- **Review list** (`GET /api/admin/proposals`): each batch lists its rows of every kind, each with `kind` (`price`, `new`, `deactivation`).
  - **New product:** name, buy price, the brand Claude sent (text) and the matched brand id if any, the possible duplicate (part id, name, active flag; recomputed now, decision 053), reason, state.
  - **Deactivation:** part id, name, brand, whether it is still active, reason, state.
  - The pending count (`/count`, navigation badge, "Refacciones" banner) counts every kind.
- **Approve a new product** (`POST /api/admin/proposals/:id/approve`, body `{ marginBp } | { sellCents }` plus `{ brandId } | { newBrand }`):
  - **Price (decisions 006, 012):** exactly one of margin or sell price, validated like the part form (`priceFromInput`): margin → sell price rounded up to $5; sell price → kept, margin derived; sell ≥ buy. Neither or both → 400.
  - **Brand (decision 049):** `brandId` of an existing brand, or `newBrand` (a name validated like the brands screen: `BrandName`, decision 030). If a brand with that key already exists, it is used instead of creating a duplicate. The screen preselects the matched brand, or offers to create the one Claude sent.
  - One D1 batch: the brand (if new), the part (name and buy price **from the proposal**, never from the body; `search_key`), the audit entry `create` with origin `proposal`, the proposal id and the batch origin text, and the proposal `approved` with `created_part_id` (guarded by `state = 'pending'`).
  - A possible duplicate does not block (decision 053); the screen shows it.
- **Approve a deactivation** (same route, body `{}`): the part must still be active (else 409 `inactive`). One D1 batch: the audit entry `deactivate` with origin `proposal` and the part update `active = false` with a new `updated_at`, both guarded by the part being active and the proposal pending (decision 054: a price or name edit since the proposal doesn't block a deactivation).
- **Reject** either kind: pending → rejected; nothing else changes.
- **Batch approve** (`/proposal-batches/:id/approve`): applies price and deactivation rows as in spec 014; a new product is applied only when the body carries its price and brand (`newProducts: { <id>: { marginBp | sellCents, brandId | newBrand } }`); without them it stays pending and is reported `needs_margin` (decision 054).
- **Idempotent:** a proposal that is no longer pending answers 409 `already`; approving twice creates one part.
- **Screen** (spec 014's "Propuestas por revisar"):
  - Lead: "Solo al confirmar cambia el precio, se crea el producto o se desactiva la pieza."
  - **New-product row:** name, buy price, "Marca" select (existing brands, with the matched one preselected, plus "Crear marca «<text>»" when none matched), "Margen %" and "Precio de venta" fields (typing one fills the other as a preview, decision 012), badge "Necesita margen" and "Confirmar" disabled until one is valid, badge "Posible duplicado: <name>" (with "(inactiva)" when so) linking to that part's edit page, reason, "Crear producto" and "Rechazar".
  - **Deactivation row:** part name and brand, reason, "Desactivar" and "Rechazar"; "Ya está inactiva" and only "Rechazar" when the part is inactive.
  - Messages: "Producto creado.", "Refacción desactivada.", "Propuesta rechazada."; batch: "Lote confirmado: N cambios aplicados." plus "M productos nuevos necesitan margen." when so.
- Docs: `funcionamiento.md` §6.7–6.8, `arquitectura.md` flow 4.4, `diseno/LEEME.md`, `mcp-instalacion.md` (review in the panel).

## Out of scope

- Editing a new product's name or buy price before creating it (reject and ask Claude for a new proposal, or edit the part after creating it).
- Merging a possible duplicate into the existing part (the admin can reject the new product and propose a price change).
- Reactivating parts from a proposal (reactivation stays manual, decision 019).
- P-18 (rounding on cheap parts).

## Data

No migration: `new_product_proposals.created_part_id`, `decided_by`, `decided_at` and `deactivation_proposals.decided_*` exist (spec 027).

## API

Same routes as spec 014 (session; POSTs same Origin; strict bodies).

| Method | Route | Receives | Returns | Errors |
| ------ | ----- | -------- | ------- | ------ |
| GET | `/api/admin/proposals` | — | rows of every kind (`kind`) | 401 |
| POST | `/api/admin/proposals/:id/approve` | price: `{ sellCents? }`; new: `{ marginBp \| sellCents, brandId \| newBrand }`; deactivation: `{}` | `{ state: 'approved', changed, partId? }` | 400 `invalid_price` / `needs_margin` / `invalid_brand`, 404 (proposal or brand), 409 `already` / `stale` / `inactive` |
| POST | `/api/admin/proposals/:id/reject` | `{}` | `{ state: 'rejected' }` | 404, 409 |
| POST | `/api/admin/proposal-batches/:id/approve` | `{ sellCents?, newProducts? }` | `{ approved, unchanged, left: [{ id, reason }] }` (`needs_margin` added) | 400, 404 |

## Screens

As in Scope, inside spec 014's screen; the brand list from `GET /api/admin/brands`.

## Rules the server validates

- **R-1:** the part's name and buy price come from the proposal; the body brings only the margin or sell price and the brand.
- **R-2:** exactly one of margin or sell price; price rules of decisions 011, 012 and 031.
- **R-3:** brand by id (must exist) or by name (validated; an existing key is reused).
- **R-4:** one D1 batch per approval with its audit entry; guarded by `state = 'pending'` (and, for a deactivation, the part being active).
- **R-5:** only pending proposals change state; inactive parts can't be deactivated again.

## Security

| Threat | What is required here | Criterion |
| ------ | --------------------- | --------- |
| S-08 | The client can't change what is created (name, buy price come from the proposal) or which part is deactivated; pending check; idempotent | CA-2, CA-5, CA-6, CA-8 |
| S-12 | Audit `create` / `deactivate` with origin `proposal` in the same batch | CA-2, CA-5 |
| S-01 | Session and Origin; strict bodies | CA-8 |
| S-07 | Claude's text (name, brand text, reason) shown as text | CA-9 |

## Acceptance criteria

- **CA-1:** `GET /api/admin/proposals` returns new-product and deactivation rows in their batches with `kind` and their fields (matched brand, possible duplicate with name and active flag, part active flag); `/count` counts every kind.
- **CA-2:** Approving a new product "Resorte tensor" (buy $12.50) with `marginBp: 4000` and the matched brand creates a part with that name, brand and buy price and sell $20.00 (rounded up to $5), one audit entry `create` with origin `proposal` and the origin text, and the proposal `approved` with `created_part_id`; the public catalog shows it.
- **CA-3:** With `sellCents: 2200` the margin is derived (76 %); neither or both of margin and sell → 400 `needs_margin` / `invalid_request`; sell below buy → 400 `invalid_price`; nothing is created.
- **CA-4:** With `newBrand: "Marca Nueva"` the brand and the part are created in one batch; with `newBrand: "toledo"` the existing Toledo is used (no duplicate brand); an unknown `brandId` → 404; an invalid brand name → 400; nothing is created on error.
- **CA-5:** Approving a deactivation sets the part inactive with a new `updated_at` and writes one audit entry `deactivate` with origin `proposal`; if the part is already inactive → 409 `inactive`; a price edit made after the proposal doesn't block it.
- **CA-6:** Approving or rejecting a decided proposal of either kind → 409 `already`; approving a new product twice creates one part; rejecting changes nothing in the catalog.
- **CA-7:** A batch with a price row, a deactivation and two new products (one with its price and brand in the body, one without) applies the first three and leaves the last pending as `needs_margin`.
- **CA-8:** Bodies with `name`, `buyCents`, `partId` or other unknown fields → 400; no session → 401; another Origin → 403.
- **CA-9:** The screen renders new-product rows (brand select with the matched brand preselected or "Crear marca «…»", margin and sell fields with preview, "Necesita margen", "Posible duplicado") and deactivation rows ("Desactivar", "Ya está inactiva"), with Claude's text escaped.
- **CA-10:** In the screen, "Crear producto" stays disabled until the margin or the sell price is valid and a brand is chosen; typing a margin fills the sell price preview and vice versa.
- **CA-11:** The navigation count and the "Refacciones" banner count every kind of pending proposal.
- **CA-12:** (by hand, production, after 0.9.0) Mario has Claude propose a new product and a deactivation, creates the product (choosing the margin) and deactivates the part from the panel; the catalog and the Bitácora show both.

## Tests

| Criterion | Test |
| --------- | ---- |
| CA-1 to CA-7 | `services/approval-029.test.ts`, `routes/proposals.test.ts` |
| CA-8 | `routes/proposals.test.ts` |
| CA-9, CA-10, CA-11 | `web/admin/Propuestas.test.tsx`, `web/api/proposals.test.ts`, `AdminHome.test.tsx` |
| CA-12 | By hand, production: passed 2026-12-12 (v0.9.x) |

## Task plan

| Task | Files | Criteria | Risk | Done by | Depends on |
| ---- | ----- | -------- | ---- | ------- | ---------- |
| T1 | `shared/proposals.ts`, `db/proposals.ts` (review reads), `db/approvals.ts` (writes), `services/approval.ts`, `routes/proposals.ts`, tests | CA-1 to CA-8 | High (S-08, S-12) | Main session | — |
| T2 | `src/web/api/proposals.ts`, `src/web/admin/Propuestas.tsx`, `admin.css`, tests | CA-9 to CA-11 | Medium | `odd:implementador` (worktree) | T1 |
| T3 | Docs, `/odd:seguridad` | — | Low | Main session | T2 |

## Open questions that affect it

- None. P-18 stays as pending debt.

## Implementation notes

- **As planned**, with these details:
  - `ReviewBatch` keeps `rows` (price, spec 014) and gains `newProducts` and `deactivations`, so the spec 014 screen kept working while T2 was built.
  - One approval path for every kind: `writeApprovals` takes price changes, new brands, new products and deactivations as JSON values and writes them in one D1 batch with a fixed number of statements (brands, parts, `create` audits, proposals; deactivation audits, parts, proposals). A batch of any size costs 6 D1 calls (the CA-6 bound of spec 014 moved from 4 to 6: the batch and its three kinds are read first).
  - The possible duplicate is recomputed when listing (a part with the name key now, active first).
  - A new product with no brand chosen uses the brand matched when proposing; with none matched it is `invalid_brand`.
  - The tests found a bug in the first version: rejecting a decided proposal answered "ok"; fixed (the pending check comes first again).
  - **T2 (by `odd:implementador`, reviewed):** the first agent was stopped by the usage limit before saving anything; a second run built the screen. Departures: "Confirmar lote" skips new-product rows without valid decisions instead of blocking; "Rechazar lote" counts every pending row; the design's older "Productos nuevos" layout (checkboxes, note lines) is not followed (decision 054). Review: two unused `biome-ignore` comments and an unused import removed.
- **Tests:** 615 pass. Types, Biome and build pass.
- **Architecture:** respects A-1 to A-7 (`services/approval.ts` + `db/approvals.ts` stay the only proposal code that writes the catalog; the A-3 checks still forbid them from `mcp/`).
- **Design:** system v1 (tokens and shared classes); departures in decision 054 and `diseno/LEEME.md`.
- **Security (`/odd:seguridad`):** no critical, high or medium. S-08 (name and buy price from the proposal, client sends only margin or sell price and brand, pending check, idempotent), S-12 (audit in the same batch), S-01 (session, Origin, strict bodies) and S-07 (Claude's text as text) reviewed with their tests. `bun audit`: only the known esbuild dev advisory.
- **CA-12 (production, 2026-12-12, Mario):** all good: the product created from the panel and the deactivation reviewed, with their Bitácora entries. Two screen details found on the way became fixes 003 and 004 (0.9.1, 0.9.2).

### Consumo

<!-- odd-consumo:rama:spec/029-review-new-and-deactivation -->
Rama `spec/029-review-new-and-deactivation` en este equipo (plugin odd 0.4.0). Lo actualizan solos los hooks de odd al terminar cada respuesta.

| Quién | Modelo | Respuestas | Entrada (sin caché + escritura) | Lectura de caché | Salida | Minutos activos | Costo estimado (USD) |
| ----- | ------ | ---------- | ------------------------------- | ---------------- | ------ | --------------- | -------------------- |
| Sesión principal | claude-opus-5-5 | 41 | 62,209 | 20,922,611 | 50,397 | 18 | $5.50 |
| odd:implementador: Spec 029 T2 review screen rows | claude-sonnet-5-5 | 13 | 74,850 | 597,167 | 20,258 | 3 | $0.45 |
| odd:implementador: Spec 029 T2 review screen rows | claude-sonnet-5-5 | 1 | 16,045 | 0 | 208 | 0 | $0.04 |
| **Total** | claude-opus-5-5 | 41 | 62,209 | 20,922,611 | 50,397 |  | $5.50 |
| **Total** | claude-sonnet-5-5 | 14 | 90,895 | 597,167 | 20,466 |  | $0.49 |

**Costo estimado total:** $6.00 (precios del 2026-12-02 de `.claude/odd-precios.json`).
<!-- odd-datos:{"tipo":"rama","rama":"spec/029-review-new-and-deactivation","carril":null,"version":"0.4.0","desde":"2026-12-12T21:23:58.422Z","respuestas":55,"entrada":114,"escrituraCache":152990,"lecturaCache":21519778,"salida":70863,"minutos":18,"costo":5.9950214,"porModelo":{"claude-opus-5-5":{"respuestas":41,"entrada":86,"escrituraCache":62123,"lecturaCache":20922611,"salida":50397},"claude-sonnet-5-5":{"respuestas":14,"entrada":28,"escrituraCache":90867,"lecturaCache":597167,"salida":20466}}} -->
<!-- /odd-consumo:rama:spec/029-review-new-and-deactivation -->
