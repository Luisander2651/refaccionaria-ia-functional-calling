# Spec 027 — MCP new-product and deactivation proposals: `proponer_alta` and `proponer_baja`

- **Status:** Done (PR #60, 2026-12-12; released in 0.9.0; CA-12 checked by Mario, 2026-12-12)
- **Size:** L
- **Branch:** `spec/027-mcp-new-and-deactivation-proposals`
- **Depends on:** specs 019, 014
- **Approved by:** Mario Gutierrez, 2026-12-12

## Goal

From Claude Desktop, the admin can propose new products (from a supplier's note: name, buy price, brand) and the deactivation of parts. Nothing in the catalog changes: the proposals wait for review in the panel, which comes in spec 029. `listar_propuestas` lists every kind.

## References

- `funcionamiento.md` §6.2 (tools), §6.3 (what a proposal stores), §6.5 (new product), §6.6 (deactivation), §6.9 (rules).
- Decisions 006 (no margin in a new-product proposal), 010 (part contract: supplier and note stay on the proposal), 018 (proposal types, batch, superseding), 019 (removing deactivates), 020 (limits), 030 (brand naming: same brand ignoring capitals, accents and spaces), 049 (unknown brand kept as text), 050 (all or nothing, 24-hour limit).
- Decision 053: the details marked "decision 053".
- Specs 019 (batches, origin, stamp, limits, `listar_propuestas`), 014 (review screen; price only), 029 (review of these kinds, next).
- Design: none here (the review rows come in 029).

## Architecture

- **MCP server:** registers `proponer_alta` and `proponer_baja`; they call the proposal service.
- **Proposal service** `services/proposals.ts` and **data access** `db/proposals.ts` gain the two kinds. Still no write to `parts`, `brands` or `audit_log` (A-3, A-4; the static checks of spec 019 keep covering both files).
- **Contracts** in `shared/mcp.ts`.
- Respects A-1 to A-7. `arquitectura.md`: data row (new tables), flow 4.3 note.

## Scope

- **`proponer_alta`**: `origen` (≤ 200) and 1 to 200 `productos`, each `{ nombre (1–200), compra (pesos, > 0, up to two decimals), marca (1–60), motivo (1–500) }`. **No margin and no sell price** (decision 006): the schema has no field for them.
  - The name is stored tidied (`tidyPartName`) with its search key; the buy price in cents.
  - **Brand:** if a brand with the same key exists (`brandKey`, decision 030), the proposal stores its id; otherwise it keeps the text (decision 049). The answer says which (`marcaExiste`).
  - **Possible duplicate (decision 053):** if a part (active or inactive) has the same search key as the name, the proposal is still created and the answer includes `posibleDuplicado: { id, nombre, activa }`, so Claude can tell the admin it may be a price change instead.
  - **Superseding (decision 018):** a pending new-product proposal with the same name key becomes `superseded`.
  - All or nothing per call (decision 050): an empty or too long name or brand, a buy price out of range or with more than two decimals, or the same name twice in the call → nothing is created and every bad line is listed.
- **`proponer_baja`**: `origen` and 1 to 200 `refacciones`, each `{ id, motivo }`.
  - The part must exist and be **active**; an inactive part is a line error ("ya está inactiva") (`funcionamiento.md` §6.6). The same part twice is an error. All or nothing.
  - The server stores the part's `updated_at` at that moment (for spec 029's outdated check).
  - **Superseding:** a pending deactivation of the same part becomes `superseded`.
- **Limits:** 200 lines per call; the 1,000 proposals per admin in the last 24 hours now count **every kind** (price, new product, deactivation) (decision 050).
- **`listar_propuestas`** gains the filter `tipo` (`precio`, `alta`, `baja`); each row has `tipo` and the fields of its kind (allow-list per kind). The `estado` and `lote` filters apply to every kind; `id` (part) filters price and deactivation proposals (a new product has no part yet).
- **`obtener_detalle`** gains `bajaPendiente` (the part's pending deactivation: proposal id, reason, created at) or null.
- Each call costs a bounded number of D1 calls (≤ 5) whatever its size, with one write batch (as spec 019).
- Docs: `funcionamiento.md` §6.5–6.6 (decision 053), `mcp-instalacion.md` (the two tools), `arquitectura.md`.

## Out of scope

- Reviewing, approving and rejecting new products and deactivations in the panel (spec 029). Until then they wait as pending and are visible only through Claude (`listar_propuestas`); the panel's pending count and "Propuestas" screen keep showing price proposals only.
- Creating brands from a proposal (spec 029, when approving).
- A margin or sell price for new products (decision 006: the admin types it when approving, spec 029).
- Supplier codes or note references as part fields (decision 010; they live in `origen` and `motivo`).

## Data

Migration `new_and_deactivation_proposals` (new tables only; backward compatible).

- **`new_product_proposals`**: `id` (UUID PK), `batch_id` (FK `proposal_batches`), `name` (≤ 200), `name_key`, `buy_cents` (> 0, CHECK), `brand_text` (≤ 60), `brand_id` (FK `brands`, null), `duplicate_part_id` (FK `parts`, null), `reason` (≤ 500), `state` (CHECK, as `price_proposals`), `decided_by` (FK `admins`, null), `decided_at`, `created_part_id` (FK `parts`, null; set by spec 029), `created_at`. Indexes `(name_key, state)`, `(batch_id)`, `(state, created_at)`.
- **`deactivation_proposals`**: `id` (UUID PK), `batch_id`, `part_id` (FK `parts`), `current_part_updated_at`, `reason`, `state`, `decided_by`, `decided_at`, `created_at`. Indexes `(part_id, state)`, `(batch_id)`, `(state, created_at)`.

## API

MCP tools on `POST /mcp` (OAuth, A-7; 60 a minute per token). Results as JSON text and `structuredContent`; errors with `isError`.

| Tool | Receives | Returns | Errors |
| ---- | -------- | ------- | ------ |
| `proponer_alta` | `origen`, `productos[1..200]` of `{ nombre, compra, marca, motivo }`; strict | `{ lote, creadas: [{ linea, propuesta, nombre, compra, compraCents, marca, marcaExiste, posibleDuplicado, reemplazo }] }` | Invalid arguments; bad lines `[{ linea, motivo }]`; daily limit |
| `proponer_baja` | `origen`, `refacciones[1..200]` of `{ id, motivo }`; strict | `{ lote, creadas: [{ linea, propuesta, id, nombre, marca, reemplazo }] }` | Same |
| `listar_propuestas` (changed) | adds `tipo?` | rows with `tipo` and the fields of their kind | as before |
| `obtener_detalle` (changed) | — | adds `bajaPendiente` | as before |

## Screens

None (spec 029).

## Rules the server validates

- **R-1:** strict zod schemas; strings and arrays bounded; buy prices in cents after checking two decimals and the price range (decision 031).
- **R-2:** all or nothing per call; one write batch; never writes `parts`, `brands` or `audit_log`.
- **R-3:** the admin comes from the token (A-7); the 24-hour limit counts every kind.
- **R-4:** results parsed with allow-list schemas.

## Security

| Threat | What is required here | Criterion |
| ------ | --------------------- | --------- |
| S-07 | Strict, bounded arguments; no margin or sell price accepted; no catalog or audit write; limits cap an injected order ("deactivate every part" is at most 200 pending proposals per call and 1,000 a day, all waiting for approval); allow-listed results; static A-3 checks | CA-1, CA-5, CA-6, CA-9, CA-10 |
| S-10 | 200 lines per call; 1,000 a day across kinds; bounded D1 work | CA-7, CA-10 |
| S-15 / A-7 | Unchanged; stamp from the token | CA-2 |

## Acceptance criteria

- **CA-1:** `tools/list` has the six tools of `funcionamiento.md` §6.2; the description of `proponer_alta` says there is no margin (the admin sets it when approving) and mentions `posibleDuplicado`.
- **CA-2:** Given brand "Toledo", when `proponer_alta` gets `{ nombre: " Opresor  Allem 1/2 ", compra: 3.5, marca: "toledo", … }`, then one batch (origin, channel `mcp`, the token's admin) and one pending proposal exist with name "Opresor Allem 1/2", buy 350 cents, `brand_id` of Toledo and `marcaExiste: true`; with `marca: "Marca Nueva"` the text is kept, `brand_id` is null and `marcaExiste: false`.
- **CA-3:** Given a part "Opresor Allem 1/2", when `proponer_alta` proposes "opresor allem 1/2", then the proposal is created and the answer has `posibleDuplicado` with that part's id, name and active flag.
- **CA-4:** A new `proponer_alta` for the same name key marks the pending one `superseded` and returns its id in `reemplazo`; the same name twice in one call is a line error.
- **CA-5:** Bad lines (empty name, 201-char name, `compra` 0 or 10.123 or above the maximum, empty or 61-char brand, extra fields such as `margen` or `venta`) → nothing is created, every bad line listed (or the call refused by the schema for unknown fields).
- **CA-6:** `proponer_baja` creates pending deactivations for active parts with the part's current `updated_at`; an inactive part, an unknown id or the same part twice is a line error and nothing is created; a new deactivation of a part supersedes its pending one; `parts` stays unchanged.
- **CA-7:** The 1,000-in-24-hours limit counts price, new-product and deactivation proposals together: with 995 recent price proposals, a `proponer_alta` of 6 creates nothing and says 5 are left.
- **CA-8:** `listar_propuestas` with `tipo: "alta"` / `"baja"` / `"precio"` lists only that kind, each row with `tipo` and its allow-listed fields; without `tipo` it lists every kind newest first with the right `total`; `obtener_detalle` shows `bajaPendiente`.
- **CA-9:** Malicious arguments (an `adminId`, `margen`, HTML in `nombre`, `marca`, `motivo`) are refused or stored as plain text; `parts`, `brands` and `audit_log` never change; result keys are the allow-list; the static A-3 checks pass.
- **CA-10:** A 200-line `proponer_alta` and a 200-line `proponer_baja` each make at most 5 D1 calls and write in one batch; a failing write leaves nothing.
- **CA-11:** The migration only creates tables and indexes (backward compatible, `docs/deploy.md`); price proposals and the spec 014 screen keep working (existing tests pass).
- **CA-12:** (by hand, production, after the release) From a note, Claude proposes one new product (warned as a possible duplicate if it is) and one deactivation; `listar_propuestas` shows both pending; the catalog is unchanged.

## Tests

| Criterion | Test |
| --------- | ---- |
| CA-1 | `mcp/mcp.test.ts`, `mcp/tools.test.ts` |
| CA-2 to CA-7, CA-10 | `services/proposals.test.ts` |
| CA-8, CA-9 | `services/proposals.test.ts`, `mcp/proposals.test.ts` |
| CA-9 (A-3) | `architecture.test.ts` |
| CA-11 | the whole suite over the migrated local D1 |
| CA-12 | By hand, production: passed 2026-12-12 (v0.9.x) |

## Task plan

Not delegated: every code task covers S-07 or S-10 (high risk).

| Task | Files | Criteria | Risk | Done by | Depends on |
| ---- | ----- | -------- | ---- | ------- | ---------- |
| T1 | `db/schema.ts`, migration, `shared/mcp.ts` | CA-9, CA-11 | High | Main session | — |
| T2 | `db/proposals.ts`, `services/proposals.ts`, `services/partLookup.ts`, tests | CA-2 to CA-8, CA-10 | High | Main session | T1 |
| T3 | `mcp/tools.ts`, MCP tests | CA-1, CA-9 | High | Main session | T2 |
| T4 | Docs, `/odd:seguridad` | — | Low | Main session | T3 |

## Open questions that affect it

- **P-07** (free plan): bounded D1 calls per call; CPU accepted for now (decision 048).

## Implementation notes

- **As planned**, with these details:
  - `listar_propuestas` rows are a discriminated union on `tipo`; price rows gained `tipo: "precio"` (the allow-list tests of specs 018 and 019 were updated). Listing every kind reads each table with the limit and merges by date; `total` adds the three counts.
  - New-product rows list `posibleDuplicado` as the part id (the full id, name and active flag come in `proponer_alta`'s answer).
  - The 24-hour count is one query adding the three kinds through the admin's batches.
  - Name and brand lengths are bounded by the schema (the call is refused); empty names or brands after tidying are line errors.
  - The JSON entry types in `db/proposals.ts` are named `…Entry`: `scripts/db-rules.test.ts` forbids hand-written `…Row` types in `db/`.
  - Each call costs 4 D1 calls (counted in CA-10).
- **Tests:** 592 pass. Types, Biome and build pass. Migration applied locally.
- **Architecture:** respects A-1 to A-7; the static checks of spec 019 still cover `services/proposals.ts` and `db/proposals.ts` (no writes to `parts`, `brands` or `audit_log`).
- **Design:** no screens.
- **Security (`/odd:seguridad`):** no critical, high or medium. S-07 (strict bounded arguments, no margin or price accepted, no catalog writes, allow-listed results, "deactivate everything" capped at 200 pending proposals per call and 1,000 a day, all waiting for approval) and S-10 reviewed with their tests. The daily-limit race of spec 019 (Pending, low) applies to the new kinds too. `bun audit`: only the known esbuild dev advisory.
- **CA-12 (production, 2026-12-12, Mario):** Claude proposed a new product ("Resorte tensor 3/8", Toledo, $12.50) and a deactivation ("Balero 7210B"); both were listed and reviewed in the panel.

### Consumo

<!-- odd-consumo:rama:spec/027-mcp-new-and-deactivation-proposals -->
Rama `spec/027-mcp-new-and-deactivation-proposals` en este equipo (plugin odd 0.4.0). Lo actualizan solos los hooks de odd al terminar cada respuesta.

| Quién | Modelo | Respuestas | Entrada (sin caché + escritura) | Lectura de caché | Salida | Minutos activos | Costo estimado (USD) |
| ----- | ------ | ---------- | ------------------------------- | ---------------- | ------ | --------------- | -------------------- |
| Sesión principal | claude-opus-5-5 | 22 | 43,497 | 9,917,161 | 39,543 | 10 | $2.99 |
| **Total** | claude-opus-5-5 | 22 | 43,497 | 9,917,161 | 39,543 |  | $2.99 |

**Costo estimado total:** $2.99 (precios del 2026-12-02 de `.claude/odd-precios.json`).
<!-- odd-datos:{"tipo":"rama","rama":"spec/027-mcp-new-and-deactivation-proposals","carril":null,"version":"0.4.0","desde":"2026-12-12T21:03:16.886Z","respuestas":22,"entrada":46,"escrituraCache":43451,"lecturaCache":9917161,"salida":39543,"minutos":10,"costo":2.9917312000000003,"porModelo":{"claude-opus-5-5":{"respuestas":22,"entrada":46,"escrituraCache":43451,"lecturaCache":9917161,"salida":39543}}} -->
<!-- /odd-consumo:rama:spec/027-mcp-new-and-deactivation-proposals -->
