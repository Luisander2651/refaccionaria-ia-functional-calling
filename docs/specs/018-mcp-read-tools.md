# Spec 018 — MCP read tools: `buscar_refaccion` and `obtener_detalle`

- **Status:** Done (PR #51, 2026-12-12; released in 0.6.0; CA-12 checked by Mario, CPU over the free-plan figure accepted for now, decision 048)
- **Size:** L
- **Branch:** `spec/018-mcp-read-tools`
- **Depends on:** specs 006, 017, 025
- **Approved by:** Mario Gutierrez, 2026-12-12

## Goal

From Claude Desktop, the admin can find parts by name and/or brand (tolerant to abbreviations and spelling mistakes, as they come in a supplier's note) and read one part with its buy price, margin, sell price and active flag. These are the tools the proposal tools of spec 019 rely on to find the part to propose a change for.

## References

- `funcionamiento.md` §6.1 (connection) and §6.2 (tools).
- Decisions 004 (sell price from buy price and margin), 010 (part contract), 017 (AI through MCP), 019 (deactivation, `active`), 020 (OAuth, admin from the token), 037 (accent-insensitive search key), 042 (MCP base).
- Decision 047: how the tool search scores a match.
- Specs 017 (the `/mcp` server, empty `tools/list`), 025 (connections), 009 (public search, which stays as it is).
- Design: none (no screens).

## Architecture

- **MCP server** (`src/worker/mcp/`): registers the two tools. Each tool parses its arguments with zod, calls a read service and parses its answer with an allow-list schema from `shared/` (A-6).
- **New read service** `src/worker/services/partLookup.ts`: admin search and detail over all parts (active and inactive). It only reads. It is a new module so the tools never import `services/parts.ts`, which writes the catalog (A-3, checked by `architecture.test.ts`).
- **Data access** `src/worker/db/parts.ts`: one new read-only query (every part with its brand and prices); the detail reuses `findPartRow`.
- **Contracts** `shared/mcp.ts` (new): tool input and output schemas.
- Respects A-1 to A-7. `arquitectura.md`: the Services row gets `partLookup` and flow 4.2 names the two tools.

## Scope

- `buscar_refaccion` and `obtener_detalle`, registered on the existing `/mcp` server with names, descriptions (in Spanish, for Claude) and input schemas.
- The tool search (decision 047):
  - Text is normalized like the public search (`searchKey`: no capitals, no accents) and punctuation is dropped ("rod." → "rod").
  - Each typed word is compared with each word of the part's name: same word **1.0**; a name word that starts with it, typed word of 2+ letters (abbreviation: "rod" → "rodillo") **0.9**; contained in a name word **0.8**; one letter wrong, missing or extra for words of 4–6 letters, up to two for 7+ letters (spelling: "rodiyo" → "rodillo") **0.7**; otherwise 0. A word takes its best score.
  - A part's score is the average of its words' scores. It is a result when at least half of the typed words (rounded up) match. Results are ordered by score, then name.
  - The brand, if given, filters by the same word rules: every word of the typed brand must match a word of the brand's name.
- Inactive parts are included, with `active: false` (`funcionamiento.md` §6.2).
- Prices go both as integer cents and as text in pesos (`"$1,234.50"`), and the margin as basis points and as text (`"35 %"`, the panel's format), so Claude doesn't misread cents.
- `MCP_SERVER_VERSION` follows the app version.
- Docs: `funcionamiento.md` §6.2 (search rules; detail without proposals until 019), `mcp-instalacion.md` (what the tools do and a first test), `arquitectura.md`, `guia-tecnica.md` if it lists modules.

## Out of scope

- Pending proposals in `obtener_detalle`: the proposals tables don't exist yet; spec 019 adds the `pendingProposals` field.
- `listar_propuestas` and the proposal tools (spec 019).
- Changing the public search (spec 009 stays word-exact; decision 037).
- A full-text index or an in-memory copy for the admin search: each call reads the parts table (≤ 1,000 rows, Mario 2026-12-09), at most 60 calls a minute per token.
- Part history (audit entries) in the detail: the panel shows it.

## Data

No changes and no migration.

## API

MCP tools on `POST /mcp` (OAuth token bound to an admin, A-7; 60 requests a minute per token). Results go as JSON text and as `structuredContent`.

| Tool | Receives | Returns | Errors (`isError: true`, readable text) |
| ---- | -------- | ------- | --------------------------------------- |
| `buscar_refaccion` | `consulta?` (≤ 100 chars, ≤ 8 words), `marca?` (≤ 100 chars), `limite?` (1–50, default 20); at least one of `consulta` or `marca`; no other fields | `{ resultados: [{ id, nombre, marca, compra, compraCents, margen, margenBp, venta, ventaCents, activa, coincidencia }], total }`; `coincidencia` 0–1 (always 1 with brand only); `total` counts every match | Invalid arguments; neither `consulta` nor `marca` |
| `obtener_detalle` | `id` (UUID); no other fields | `{ refaccion: { id, nombre, marca, compra, compraCents, margen, margenBp, venta, ventaCents, activa, actualizada } }` | Invalid arguments; `No existe una refacción con ese id.` |

## Screens

None.

## Rules the server validates

- **R-1:** every argument is parsed with the tool's zod schema (strict: unknown fields refused); an invalid call reads nothing and answers an error Claude can read.
- **R-2:** `buscar_refaccion` needs `consulta` or `marca`; a `consulta` with no words after normalizing counts as missing.
- **R-3:** every tool result is parsed with its allow-list schema before it leaves; fields not in the schema are dropped.
- **R-4:** the tools only read: no write to any table, no audit entry.

## Security

| Threat | What is required here | Criterion |
| ------ | --------------------- | --------- |
| S-07 | Only the tools of `funcionamiento.md` §6.2 (here two); arguments bounded and validated; read tools return only the fields the admin needs (allow-list: no admin data, sessions, tokens or internal columns such as `search_key` or `brand_id`); no import of `db/` or catalog-writing services from `mcp/` | CA-1, CA-8, CA-9, CA-10 |
| S-15 / A-7 | Unchanged: the tools run only after the token check of spec 017 and 025 | CA-11 |
| S-13 | Not touched: buy price and margin go only to the authenticated admin's Claude, never to a public route; the public routes keep their schemas | — |
| S-01 | Not touched: no new HTTP route | — |

## Acceptance criteria

- **CA-1:** Given a valid token, when Claude calls `tools/list`, then it gets exactly `buscar_refaccion` and `obtener_detalle`, each with a description and its input schema.
- **CA-2:** Given parts "Rodillo superior", "Cámara de gas" and an inactive "Rodillo inferior", when `buscar_refaccion` gets `consulta: "rodillo"`, then both rodillos come back with name, brand, buy price, margin and sell price (cents and text), `activa` (false for the inactive one) and `coincidencia`; "camara DE gas" finds "Cámara de gas" (no accents, capitals or word order).
- **CA-3:** Given "Rodillo superior", when the search is `"rod sup"` or `"rod. sup."`, then it is found (abbreviations).
- **CA-4:** Given "Rodillo superior", when the search is `"rodiyo superior"` or `"rodilo"`, then it is found, and an exact match scores higher than a misspelled one in the same results (spelling; order by score, then name).
- **CA-5:** Given parts of brands "Verástegui" and "Celorio", when `marca: "verastegui"` is given with or without `consulta`, then only that brand's parts come back; with neither `consulta` nor `marca`, the tool answers an error.
- **CA-6:** Given 30 matching parts, when `limite` is not given, then 20 come back and `total` is 30; `limite: 50` returns up to 50; `limite: 0` or `51` is an error.
- **CA-7:** Given a part, when `obtener_detalle` gets its id, then it returns its name, brand, prices and margin (cents and text), `activa` and `actualizada`; given an unknown UUID, it answers "No existe una refacción con ese id." with `isError`.
- **CA-8:** Given malicious arguments (a 101-character `consulta`, 9 words, an extra field such as `adminId`, a non-UUID id, HTML in `consulta`), when a tool is called, then it answers an error or a plain search, and no table changes (S-07).
- **CA-9:** Given any result of either tool, then its keys are exactly the allow-list of the API table (no `search_key`, `brand_id`, `created_at` or admin data), and a part name with HTML comes back as the same plain text (S-07).
- **CA-10:** The static check of spec 017 still passes: nothing under `src/worker/mcp/` imports `db/` or `services/parts`, `brands` or `audit`; the tools reach the data only through `services/partLookup.ts` (A-3).
- **CA-11:** Given a token whose connection was revoked (spec 025), when Claude calls either tool, then `/mcp` answers 401 and the tool doesn't run.
- **CA-12:** (by hand, production, after the release) From Claude Desktop, Mario finds a real part with an abbreviation and opens its detail; the CPU time of a `buscar_refaccion` call (Cloudflare dashboard or `wrangler tail`) is recorded against the 10 ms limit (P-07).

## Tests

| Criterion | Test |
| --------- | ---- |
| CA-1 | `mcp/mcp.test.ts`: `tools/list` over the handler |
| CA-2 to CA-6 | `services/partLookup.test.ts` (scoring and filters) and `mcp/tools.test.ts` (through `/mcp`) |
| CA-7 | `mcp/tools.test.ts` |
| CA-8, CA-9 | `mcp/tools.test.ts` (row counts before and after; result keys against the allow-list) |
| CA-10 | `architecture.test.ts` (existing) |
| CA-11 | `mcp/mcp.test.ts` |
| CA-12 | By hand, production: passed 2026-12-12 (v0.6.0); one call used 87 ms CPU, accepted (decision 048) |

## Task plan

Filled when implementation starts.

Not delegated: every code task covers S-07 (high risk) and the docs are a few lines.

| Task | Files | Criteria | Risk | Done by | Depends on |
| ---- | ----- | -------- | ---- | ------- | ---------- |
| T1 | `shared/mcp.ts` (contracts), `db/parts.ts` (`allPartRows`) | CA-8, CA-9 | High | Main session | — |
| T2 | `services/partLookup.ts` and its tests (matching, decision 047) | CA-2 to CA-7 | High | Main session | T1 |
| T3 | `mcp/tools.ts`, `mcp/handler.ts`, `mcp/tools.test.ts`, `mcp/mcp.test.ts` | CA-1, CA-7 to CA-11 | High | Main session | T2 |
| T4 | Docs, `/odd:seguridad` | — | Low | Main session | T3 |

## Open questions that affect it

- **P-07** (free plan CPU): assumed the search fits in 10 ms for ≤ 1,000 parts (the spelling comparison only runs on words whose length differs by at most two). CA-12 measures it in production; if it doesn't fit, the follow-up is an in-memory copy like spec 024.

## Implementation notes

- **As planned**, with these details:
  - The MCP transport is now built per request (`createMcpHandler` inside `handle`) so the tools get the request's `env`; the server was already built per request.
  - The search reads the stored `search_key` (already without capitals or accents) and only drops punctuation, and remembers each word comparison within one search (catalog names repeat their words). Both came from measuring P-07: with 1,000 generated parts, a search took 5–9 ms before them and 2–5 ms warm, 5–7 ms on the first call after (local machine, `bun`).
  - `MCP_SERVER_VERSION` is `0.6.0`, the expected next release; check it in `/odd:publicar`.
  - Margin text uses the panel's format (`"35 %"`).
  - Invalid arguments come back from the MCP library as a tool result with `isError` (not a JSON-RPC error), as CA-8 expects.
- **Tests:** 515 pass (30 new or changed in `partLookup.test.ts`, `tools.test.ts` and `mcp.test.ts`). Types, Biome and build pass.
- **Architecture:** respects A-1 to A-7; `arquitectura.md` Services row names `partLookup`. No new component or flow.
- **Design:** no screens.
- **Security (`/odd:seguridad`):** no critical, high or medium. One low in Pending: each search reads the whole `parts` table, so a looping Claude at 60 calls a minute could spend the daily D1 reads in ~80 minutes (needs a valid admin token). `bun audit`: only the known esbuild dev advisory. S-07 reviewed: two tools only, strict arguments, allow-listed results, no writes, static A-3 check passes; S-15/A-7 unchanged (CA-11).
- **CA-12 (production, 2026-12-12):** Claude Desktop found "Opres All 3*3" as "Opresor Allem 3/8×3/8" and "3/8×1/2" (score 0.95 each), with prices and margins. The Worker log of that call: `cpuTimeMs: 87`, `wallTimeMs: 192`, outcome `ok`. That is far over the 10 ms of P-07, and most of it is probably the per-request MCP server and schema setup rather than the search (2–5 ms locally); not profiled. Mario accepts it for now (decision 048).

### Consumo

<!-- odd-consumo:rama:spec/018-mcp-read-tools -->
Rama `spec/018-mcp-read-tools` en este equipo (plugin odd 0.4.0). Lo actualizan solos los hooks de odd al terminar cada respuesta.

| Quién | Modelo | Respuestas | Entrada (sin caché + escritura) | Lectura de caché | Salida | Minutos activos | Costo estimado (USD) |
| ----- | ------ | ---------- | ------------------------------- | ---------------- | ------ | --------------- | -------------------- |
| Sesión principal | claude-opus-5-5 | 43 | 62,952 | 6,941,236 | 39,808 | 19 | $2.50 |
| **Total** | claude-opus-5-5 | 43 | 62,952 | 6,941,236 | 39,808 |  | $2.50 |

**Costo estimado total:** $2.50 (precios del 2026-12-02 de `.claude/odd-precios.json`).
<!-- odd-datos:{"tipo":"rama","rama":"spec/018-mcp-read-tools","carril":null,"version":"0.4.0","desde":"2026-12-12T19:01:37.123Z","respuestas":43,"entrada":88,"escrituraCache":62864,"lecturaCache":6941236,"salida":39808,"minutos":19,"costo":2.4990792,"porModelo":{"claude-opus-5-5":{"respuestas":43,"entrada":88,"escrituraCache":62864,"lecturaCache":6941236,"salida":39808}}} -->
<!-- /odd-consumo:rama:spec/018-mcp-read-tools -->
