# Spec 019 — MCP price proposals: `proponer_cambio_precio` and `listar_propuestas`

- **Status:** Done (PR #54, 2026-12-12; released in 0.7.0; CA-12 checked by Mario, 2026-12-12)
- **Size:** L
- **Branch:** `spec/019-mcp-price-proposals`
- **Depends on:** specs 004, 006, 018
- **Approved by:** Mario Gutierrez, 2026-12-12 (decision 050; inactive parts refused)

## Goal

From Claude Desktop, the admin can propose price changes for one part or a batch of parts ("raise brand X rollers 10% on the buy price", a supplier's note) and list the proposals. Nothing in the catalog changes: proposals wait for the admin's approval in the panel (spec 014). This spec also builds what every proposal shares (batches, origin, server stamp, limits), which spec 027 reuses for new products and deactivations.

## References

- `funcionamiento.md` §6.2 (tools), §6.3 (what a proposal stores), §6.4 (price change), §6.9 (rules).
- Decisions 004 and 011 (sell price from buy price and margin, rounded up to $5), 012 (sell price typed, margin derived), 017 (AI through MCP), 018 (proposal types, batch, origin, superseding), 020 (OAuth; 200 lines per call, 1,000 a day per admin), 031 (price limits), 047 (tool search).
- Decision 050: the details below marked "decision 050".
- Specs 018 (read tools; the same `/mcp` server and `shared/mcp.ts`), 014 (approval, later), 027 (new product and deactivation, next).
- Design: none here (the review screen is spec 014).

## Architecture

- **MCP server** (`src/worker/mcp/`): registers the two tools; they call the new **proposal service**.
- **New proposal service** `src/worker/services/proposals.ts`: validates the lines, reads the current prices, computes the proposed prices with the shared price rules (`shared/pricing.ts` `changePrice`, A-2) and writes the proposal rows. It never writes `parts`, `brands` or `audit_log` (A-3, A-4).
- **Data access** `src/worker/db/proposals.ts` (new) and the tables below.
- **Contracts** in `shared/mcp.ts` (tool input and output) and `shared/proposals.ts` (proposal states and shapes the panel will reuse in spec 014).
- The static A-3 check (`architecture.test.ts`) is extended: `src/worker/mcp/` may import `services/proposals`, and `services/proposals.ts` must not import `db/parts` write statements nor `services/parts`, `brands` or `audit`.
- Respects A-1 to A-7. `arquitectura.md`: Services row (proposals), data row (new tables), flow 4.2 unchanged.

## Scope

- **`proponer_cambio_precio`**: one call has an `origen` (≤ 200 chars) and 1 to 200 `lineas`; each line has `id` (part), `precio` (`compra` or `venta`), **either** `porcentaje` (−90 to +1,000, up to two decimals) **or** `valor` (pesos, up to two decimals), and `motivo` (1–500 chars).
  - **Buy price:** by percentage rounded to the cent, or the value as given; the sell price is recalculated from the part's margin, rounded up to $5; the margin stays (decision 011).
  - **Sell price:** by percentage rounded up to the next $5, or the value as given; the buy price stays and the margin is derived (decision 012). A sell price below the buy price is a line error.
  - The server reads the part's current buy price, margin, sell price and `updated_at` and stores them with the proposal (never sent by Claude). The proposed prices go through `changePrice` and `checkPrice` (decision 031).
  - A line whose proposed prices equal the current ones creates nothing and is answered as "sin cambio".
  - Every call that creates at least one proposal creates **one batch** with the `origen` text and the server stamp: channel `mcp`, the token's admin and the time (decision 018). A call with one line is a batch of one.
  - **All or nothing (decision 050):** if any line is invalid (unknown part, inactive part, the same part twice, out of range, sell below buy), the call creates nothing and the answer lists each bad line by its number and reason, so Claude can fix them and call again.
  - **Inactive parts are refused (decision 050):** their prices are not shown anywhere; reactivate the part first.
  - **Superseding (decision 018):** a new price proposal for a part marks every pending price proposal of that part as `superseded` (buy or sell); approved and rejected ones are untouched.
  - **Limits (decision 020):** more than 200 lines is refused by the schema. At most 1,000 new proposals per admin in the **last 24 hours** (decision 050; counts every proposal type once spec 027 adds them); a call that would pass it creates nothing and says how many are left.
  - The tool description tells Claude to ask which price (buy or sell) when the admin's order doesn't say (`funcionamiento.md` §6.4.3).
- **`listar_propuestas`**: filters `estado` (`pendiente`, `aprobada`, `rechazada`, `reemplazada`), `lote` (batch id) and `id` (part), each optional; `limite` 1–100 (50 by default); newest first. Each row: proposal id, batch id, part id and name, brand, which price, current and proposed buy price, margin and sell price (cents and text), reason, origin text, channel, created at, state, decided at. No admin data (S-07). Lists every admin's proposals (the catalog is shared).
- **`obtener_detalle`** (spec 018) gains `propuestasPendientes`: the part's pending price proposals (id, which price, proposed prices, created at), up to 20.
- Docs: `funcionamiento.md` §6.3–6.4 (decision 050 details), `mcp-instalacion.md` (the new tools), `arquitectura.md`, `guia-tecnica.md` if it lists modules.

## Out of scope

- `proponer_alta` and `proponer_baja` (spec 027) and their tables.
- Approving, rejecting, "outdated" rows and the panel's proposals screen and banner (spec 014).
- Editing or cancelling a proposal from Claude: a new proposal supersedes the old one; the admin rejects in the panel.
- A separate price-list import tool (decision 018).

## Data

Migration `proposals` (backward compatible: new tables only).

- **`proposal_batches`**: `id` (UUID, PK), `admin_id` (FK `admins`, not null), `channel` (text, `'mcp'`), `origin` (text ≤ 200, not null), `created_at` (ISO text). Index `(admin_id, created_at)`.
- **`price_proposals`**: `id` (UUID, PK), `batch_id` (FK `proposal_batches`), `part_id` (FK `parts`), `field` (`'buy'` | `'sell'`), `change_percent_bp` (integer, null) or `change_value_cents` (integer, null) — exactly one (CHECK), `current_buy_cents`, `current_margin_bp`, `current_sell_cents`, `current_part_updated_at`, `proposed_buy_cents`, `proposed_margin_bp`, `proposed_sell_cents` (integers / text, not null), `reason` (text ≤ 500), `state` (`'pending'` | `'approved'` | `'rejected'` | `'superseded'`, CHECK), `decided_by` (FK `admins`, null), `decided_at` (null), `created_at`. Indexes `(part_id, state)`, `(batch_id)`, `(state, created_at)`.
- **Bounded queries per call (P-07):** D1 on the free plan allows 50 queries per request and 100 bound values per statement, so a 200-line call can't insert row by row. The call reads the parts with one query (`id IN (SELECT value FROM json_each(?))`), counts the last 24 hours with one, and writes with **one D1 batch** of three statements: the batch row, the proposals as one `INSERT … SELECT … FROM json_each(?)` and the superseding `UPDATE … WHERE part_id IN (SELECT … FROM json_each(?))`. One JSON value is bound per statement, through Drizzle's `sql` tag (decision 024; no `sql.raw`).

## API

MCP tools on `POST /mcp` (OAuth, A-7; 60 requests a minute per token). Results as JSON text and `structuredContent`; errors with `isError: true` and readable text.

| Tool | Receives | Returns | Errors |
| ---- | -------- | ------- | ------ |
| `proponer_cambio_precio` | `origen`, `lineas[1..200]` of `{ id, precio: 'compra' \| 'venta', porcentaje? \| valor?, motivo }`; strict | `{ lote, creadas: [{ linea, propuesta (id), id, nombre, precio, actual: {compra, margen, venta, in text and cents}, nuevo: {…}, reemplazo: [ids] }], sinCambio: [{ linea, id, nombre }] }`; `lote` null when nothing was created | Invalid arguments; `lineas` with errors: `[{ linea, motivo }]`; daily limit: how many are left |
| `listar_propuestas` | `estado?`, `lote?` (UUID), `id?` (UUID), `limite?` (1–100); strict | `{ propuestas: [...], total }` (allow-list above) | Invalid arguments |
| `obtener_detalle` (changed) | as in spec 018 | adds `propuestasPendientes` | as in spec 018 |

## Screens

None (spec 014).

## Rules the server validates

- **R-1:** arguments parsed with strict zod schemas; percentages and values are integers after converting to hundredths/cents (more than two decimals refused); strings and arrays bounded.
- **R-2:** every line's part exists and is active; no part twice in one call; the result passes `checkPrice`.
- **R-3:** the model never sends a computed price: the schema has no field for the resulting buy price, sell price or margin; the server computes them with `changePrice`.
- **R-4:** all or nothing per call; writes in one D1 batch; the tools never write `parts`, `brands` or `audit_log`.
- **R-5:** 1,000 new proposals per admin in the last 24 hours; the admin id comes from the token (A-7), never from an argument.
- **R-6:** results are parsed with allow-list schemas before they leave.

## Security

| Threat | What is required here | Criterion |
| ------ | --------------------- | --------- |
| S-07 | Arguments bounded and strict; prices computed by the server; no catalog or audit write; limits per call and per day cap an injected order; results allow-listed (no admin data); static A-3 check | CA-2, CA-6, CA-7, CA-10, CA-11 |
| S-10 | The 200-line and 1,000-a-day limits; bounded D1 work per call | CA-7, CA-11 |
| S-08 | Not here: the stored proposed prices are a suggestion; spec 014 recalculates on approval | — |
| S-12 | Not touched: proposals are not catalog changes; the audit entry is written on approval (spec 014) | — |
| S-15 / A-7 | Unchanged; the stamp's admin comes from the token | CA-4 |

## Acceptance criteria

- **CA-1:** Given a valid token, `tools/list` has `buscar_refaccion`, `obtener_detalle`, `proponer_cambio_precio` and `listar_propuestas`; the description of `proponer_cambio_precio` tells Claude to ask buy or sell when the order doesn't say.
- **CA-2:** Given a part at buy $1,237.00, margin 35 %, sell $1,670.00, when a line asks `compra` +10 %, then the proposal stores current $1,237.00 / 35 % / $1,670.00 and proposed $1,360.70 / 35 % / $1,840.00; `compra` with `valor` 1300 → $1,300.00 / 35 % / $1,755.00; the part in `parts` is unchanged.
- **CA-3:** Given the same part, `venta` +10 % → sell $1,840.00 (rounded up to $5), buy unchanged, margin derived; `venta` with `valor` 1700 → $1,700.00 exactly, margin 37.43 %; `venta` with `valor` 1000 (below buy) → line error.
- **CA-4:** Given three valid lines, when the call runs, then one batch exists with the `origen` text, channel `mcp`, the token's admin and the time, and three pending proposals point to it; the answer lists them with their ids.
- **CA-5:** Given a line whose result equals the current prices, it creates nothing and comes back in `sinCambio`; a call where every line is "sin cambio" creates no batch (`lote: null`).
- **CA-6:** Given a call with one bad line (unknown id, inactive part, a part twice, `porcentaje` and `valor` both or neither, −95 %, more than two decimals), then nothing is created and the answer lists each bad line by number with its reason.
- **CA-7:** 201 lines is refused; given an admin with 990 proposals in the last 24 hours, a call with 11 lines creates nothing and says 10 are left, and 10 lines go through; proposals older than 24 hours don't count.
- **CA-8:** Given a pending price proposal for a part, a new price proposal for it (buy or sell) marks the old one `superseded` and returns its id in `reemplazo`; an approved or rejected one is untouched (set by hand in the test).
- **CA-9:** `listar_propuestas` filters by state, batch and part, newest first, 50 by default, up to 100, `total` counts all matches; `obtener_detalle` shows the part's pending proposals.
- **CA-10:** Malicious arguments (computed fields such as `ventaCents` or `margen`, an `adminId`, a 501-char `motivo`, HTML in `motivo` and `origen`) are refused or stored as plain text; `parts`, `brands` and `audit_log` never change; every result's keys are the allow-list; the static A-3 check passes with the new service.
- **CA-11:** A 200-line call makes at most 5 D1 calls (counted in the test) and writes in one batch; if the write fails, no row of the call exists.
- **CA-12:** (by hand, production, after the release) Mario asks Claude "raise brand X rollers 10%"; Claude asks buy or sell, finds the parts and creates one batch; `listar_propuestas` shows it; the CPU time of the call is recorded (P-07, decision 048).

## Tests

| Criterion | Test |
| --------- | ---- |
| CA-1 | `mcp/mcp.test.ts` |
| CA-2, CA-3, CA-5, CA-6, CA-8 | `services/proposals.test.ts` |
| CA-4, CA-7, CA-9, CA-10 | `services/proposals.test.ts` and `mcp/proposals.test.ts` (through `/mcp`) |
| CA-10 (A-3) | `architecture.test.ts` |
| CA-11 | `services/proposals.test.ts` (D1 wrapper that counts calls; a failing batch) |
| CA-12 | By hand, production: passed 2026-12-12 (v0.7.0) |

## Task plan

Not delegated: every code task covers S-07 or S-10 (high risk), and the migration is small.

| Task | Files | Criteria | Risk | Done by | Depends on |
| ---- | ----- | -------- | ---- | ------- | ---------- |
| T1 | `db/schema.ts`, migration `proposals`, `shared/mcp.ts` (contracts) | CA-10, CA-11 | High | Main session | — |
| T2 | `db/proposals.ts`, `services/proposals.ts` and tests | CA-2 to CA-9, CA-11 | High | Main session | T1 |
| T3 | `mcp/tools.ts`, `mcp/handler.ts`, `services/partLookup.ts` (pending in the detail), `mcp/proposals.test.ts`, `architecture.test.ts` | CA-1, CA-4, CA-9, CA-10 | High | Main session | T2 |
| T4 | Docs, `/odd:seguridad` | — | Low | Main session | T3 |

## Open questions that affect it

- **P-07** (free plan): one call is bounded to 5 D1 queries and one JSON value per statement. CPU over 10 ms was accepted for now (decision 048); CA-12 records it.

## Implementation notes

- **As planned**, with these details:
  - The answer of a call that creates nothing because of bad lines is an `isError` text with the lines as JSON (`{"lineas":[{"linea":1,"motivo":"…"}]}`), so Claude reads which line to fix.
  - A call costs **4 D1 calls** (parts, 24-hour count, pending to supersede, one write batch); CA-11 counts them with a wrapped binding and checks that a failing batch leaves no row.
  - `shared/proposals.ts` was not needed: the states live in `db/schema.ts` (CHECK) and the tool's Spanish states in `shared/mcp.ts`. Spec 014 can add a shared panel schema when it needs one.
  - `/mcp` passes the token's admin into the tools (`buildMcpServer(env, adminId)`); no tool argument carries an admin (A-7).
  - `obtener_detalle` gains `propuestasPendientes`; spec 018's allow-list test was updated.
  - The static A-3 check got a second test: `partLookup`, `proposals` and `db/proposals.ts` never import the catalog-writing services or write `parts`, `brands` or `audit_log`.
- **Tests:** 538 pass. Types (`bun run typecheck`, which includes the tests; the first push failed CI because only `tsc -p .` had been run), Biome and build pass. Migration applied locally.
- **Architecture:** respects A-1 to A-7; `arquitectura.md` Services row and flow 4.3 updated.
- **Design:** no screens.
- **Security (`/odd:seguridad`):** no critical, high or medium. One low in Pending: two simultaneous calls can both pass the 1,000-a-day count and go over it by up to 199. `bun audit`: only the known esbuild dev advisory. S-07 and S-10 reviewed against CA-2 to CA-11.
- **CA-12 (production, 2026-12-12):** Mario asked Claude to raise the Toledo opresores 10 %; Claude created one batch of two sell-price proposals ($25.00 → $30.00) and `listar_propuestas` showed them pending; the catalog was unchanged. CPU time of the call not recorded.
- **Observed:** on cheap parts the $5 rounding of a sell price by percentage (decision 011) turns +10 % into +20 % ($27.50 → $30.00). Claude explained it and suggested rejecting in the panel if not wanted; the admin can also adjust the sell price when approving (spec 014, decision 011).

### Consumo

<!-- odd-consumo:rama:spec/019-mcp-price-proposals -->
Rama `spec/019-mcp-price-proposals` en este equipo (plugin odd 0.4.0). Lo actualizan solos los hooks de odd al terminar cada respuesta.

| Quién | Modelo | Respuestas | Entrada (sin caché + escritura) | Lectura de caché | Salida | Minutos activos | Costo estimado (USD) |
| ----- | ------ | ---------- | ------------------------------- | ---------------- | ------ | --------------- | -------------------- |
| Sesión principal | claude-opus-5-5 | 13 | 6,287 | 3,648,880 | 5,466 | 6 | $0.87 |
| **Total** | claude-opus-5-5 | 13 | 6,287 | 3,648,880 | 5,466 |  | $0.87 |

**Costo estimado total:** $0.87 (precios del 2026-12-02 de `.claude/odd-precios.json`).
<!-- odd-datos:{"tipo":"rama","rama":"spec/019-mcp-price-proposals","carril":null,"version":"0.4.0","desde":"2026-12-12T19:50:50.824Z","respuestas":13,"entrada":30,"escrituraCache":6257,"lecturaCache":3648880,"salida":5466,"minutos":6,"costo":0.870501,"porModelo":{"claude-opus-5-5":{"respuestas":13,"entrada":30,"escrituraCache":6257,"lecturaCache":3648880,"salida":5466}}} -->
<!-- /odd-consumo:rama:spec/019-mcp-price-proposals -->
