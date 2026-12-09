# Spec 009 — Public catalog: search by name and brand filter

- **Status:** Done (PR #33, 2026-12-09)
- **Size:** L
- **Branch:** `spec/009-public-search`
- **Depends on:** specs 005, 006, 022
- **Approved by:** Mario Gutierrez, 2026-12-09 (decision 037: Q1 ignore accents, Q2 no date, Q3 no detail panel)

## Goal

Anyone, without logging in, opens the site's home page, searches parts by name, filters them by brand and sees each active part's name, brand and sell price, on the "Consulta de precios" screen of design v2.

## References

- `funcionamiento.md` §4 (public catalog) and §2 (visitor role).
- Decisions 004 (sell price only), 005 (search by name, filter by brand), 010 (a part is name, brand and prices; no codes, photo or measurements), 019 (inactive parts hidden), 030 (brand key ignores capitals, accents and spaces), 034 (v2 is the reference; the catalog stays public with texts for any customer).
- Design: "Consulta de precios", `diseno/prototipo/V2-Catalogo.dc.html` and `V2-Catalogo-movil.dc.html`; departures in `diseno/LEEME.md` (rows "Catálogo" and "Consulta de precios").
- Design system v1 · Rotulado: §7.10 public frame, §7.2 main search (`inp-y`), §7.3 card and list, §7.5 badges, §7.7 alerts, §8 skeleton "Public catalog", §10 accessibility, §11 tone ("pieza" in public pages), §12 tokens.

## Architecture

- Touches web app (new public screen at `/`), API routes (new `src/worker/routes/catalog.ts`, GET only), services (new `src/worker/services/catalog.ts`), data access (`src/worker/db/parts.ts`, `db/brands.ts`), contracts (`shared/catalog.ts`).
- A-1: the route calls the service, the service calls data access. A-5: answers are parsed with the public schemas (`PublicPart` allow-list from spec 006) before they leave. A-6: shapes in `shared/`.
- No new component, integration or flow; `arquitectura.md` unchanged except the API routes row, which gains "public catalog (GET only)" if it isn't explicit enough.

## Scope

- Public API: list of active parts with search and brand filter, paged; list of brands that have active parts.
- Search key for parts so "camara" finds "Cámara" (Q1 below; one migration).
- The home page `/` becomes "Consulta de precios": public frame (yellow bar, logo, "Gutiérrez", "Precios", "Panel" link), search field, brand chips, results heading and count, results list, "Ver más", empty and error states, checkered strip at the bottom.
- Search and brand in the URL (`/?q=…&marca=<brand id>`) so a search can be shared and the back button works.

## Out of scope

- Product page and links from a result to it: spec 010 (it turns each result into a link to `/pieza/<id>`).
- The design's detail panel at the right (desktop) and the expanding row (mobile): with only name, brand and price they repeat the row; the product page (010) covers the detail (Q3).
- The design's codes, part number, machines, measurements, synonyms, previous price, photo/thumb, "Copiar código", old-price warning "Confírmalo antes de cotizar", "avísale al administrador" (decisions 005, 010, 034).
- Last-updated date of a price (Q2).
- Sorting options, price filters, HTTP caching of public answers, SEO/server rendering.

## Data

Decision 037 (Q1):

- `parts.search_key` (text, not null): the name in lower case without accents and with single spaces — the same normalisation as `brandKey` (decision 030), as a shared function `searchKey()` in `shared/`. Written by the part service on create and rename (spec 008 code, same batch); filled for existing rows by the migration.
- Index: none new (a `LIKE '%…%'` can't use one; the catalog is small — the brand index `parts_brand` already exists).
- Migration `00NN_parts_search_key`: adds the column with default `''` and backfills it in SQL (lower case plus `replace` of Á/á É/é Í/í Ó/ó Ú/ú Ü/ü Ñ/ñ, the Spanish letters; `searchKey` strips every accent). Backward compatible: the previous Worker ignores the column. See R-6.

## API

Contracts in `shared/catalog.ts`.

| Method | Route | Permission | Receives | Returns | Errors |
| ------ | ----- | ---------- | -------- | ------- | ------ |
| GET | `/api/catalog/parts` | Public | query `q` (trimmed, 1–100 chars, optional), `brandId` (UUID, optional), `page` (1–10,000, optional) | `{ parts: PublicPart[] (≤ 24), total, page, pages }`, sorted by name then id | 400 `invalid_request`; 429 (spec 003) |
| GET | `/api/catalog/brands` | Public | — | `{ brands: { id, name }[] }`: only brands with at least one active part, sorted by name | 429 |

- Any other method on `/api/catalog/*` answers 404 (no route).
- An unknown but well-formed `brandId` answers an empty list, not 404 (it doesn't say whether the brand exists).

## Screens

**Consulta de precios** (`/`), on design system v1:

- **Top bar** (§7.10): sticky yellow with 3 px black bottom border; logo + "Gutiérrez" (Condensed 800, 24 px) + "Precios"; text button "Panel" with the lock icon at the right, to `/admin`.
- **Search** (`inp-y`, 56 px, search icon): visible label hidden (`sr`) "Buscar pieza por nombre", placeholder "Buscar pieza por nombre" (design: "Nombre, código o número de parte" — codes don't exist, decision 010). Results update 350 ms after typing stops, and at once on Enter. "Borrar" (`btn-sec`) shows when there is text and empties it.
- **Brand chips**: row `role="group" aria-label="Marca"`, "Todas" first, then each brand with active parts; scroll sideways on phones; `aria-pressed`; pressed is black with yellow text (the design's chip). Design says "Sistema" (decision 005: brands).
- **Heading** (`h1`, one per page): "Todas las piezas", or "Resultados para “q”"; count at the right "N piezas" ("1 pieza").
- **Results**: one card with rows (`ul.box`): name (700, wraps, `overflow-wrap: anywhere`), brand under it (`sm mut`), sell price at the right (Condensed 800, `$1,850.00`). Same rows on desktop: the design's desktop board is also a row list (its `plist` grid is unused) — content width 1280 px. No thumbnail (decision 010; closes "to confirm in spec 009" in §7.3).
- **Ver más** (`btn-sec`) under the list while there are more pages; adds the next 24.
- **Empty**: card with "**No hay piezas con “q”.**" + "Prueba con otro nombre o quita el filtro de marca." (without `q`: "**No hay piezas de esta marca.**" / "**Todavía no hay piezas publicadas.**"). `role="status"`.
- **Error** (network or 5xx): alert (§7.7) "**No se pudo cargar el catálogo.** Revisa tu conexión y vuelve a intentarlo." with "Reintentar". 429: "**Demasiadas búsquedas seguidas.** Espera un minuto y vuelve a intentarlo."
- **Checkered strip** (`ginga`) at the bottom of the page.
- While loading, the previous results stay and the count area says "Buscando…" (`aria-live="polite"`).

Design changes to record at approval (one decision): search by name only with its placeholder; brand chips instead of systems; rows with name, brand and price only (no code, part number, machines, thumb, date, old-price warning); no detail panel or expanding row; "Ver más" paging; texts for any customer.

## Rules the server validates

- **R-1:** only parts with `active = 1` are listed, and `/api/catalog/brands` counts only active parts (an inactive part never reveals its brand).
- **R-2:** search: the trimmed `q` is split on spaces; a part matches when **every** word appears in its search key (accent- and case-insensitive, decision 037). `%`, `_` and `\` are literal (escaped, `containsPattern`). More than 8 words → 400.
- **R-3:** `q` and `brandId` combine (AND).
- **R-4:** query out of contract (unknown key, `q` > 100 chars, bad UUID, page out of range) → 400 `invalid_request`; a page past the last → empty list with the real `total` and `pages`.
- **R-5:** every part in the answer goes through `PublicPart` (allow-list): only `id`, `name`, `brandName`, `sellCents`.
- **R-6:** `search_key` is written by data access from the tidied name on every insert and update of a part (spec 008's create and rename), so it can't drift from the name. Production has no parts yet (specs 006 and 008 are unreleased), so no part is created without a key between migration and deploy.

## Security

| Threat | What is required here | Criterion |
| ------ | --------------------- | --------- |
| S-13 | Buy price, margin, `active`, `updatedAt`, `brandId` of the part never in a public answer; allow-list schema; test that fails if any extra key appears | CA-3 |
| S-06 | Search text bound as a parameter (`sql` tag), LIKE wildcards escaped; no `sql.raw` | CA-5 |
| S-05 | Part and brand names rendered as React text, never HTML | CA-9 |
| S-01 | Public routes are GET only and touch no panel data; no session needed and none read | CA-4 |
| S-02 / S-10 | Public API under the 120/min per IP limit of spec 003 (already on `/api/*`); page size fixed at 24 | CA-4 |

## Acceptance criteria

- **CA-1:** Given active and inactive parts, when `GET /api/catalog/parts` is called without filters, then it returns only active parts sorted by name, 24 per page, with `total` and `pages`.
- **CA-2:** Given parts "Cámara de gas" and "Rodillo de masa 8\"", when searching `camara`, `CÁMARA` or `masa rodillo`, then the matching part comes back and the other doesn't; `rodillo xyz` returns nothing (every word must match).
- **CA-3:** Given any answer of `/api/catalog/parts`, then every part has exactly the keys `id`, `name`, `brandName`, `sellCents` (no buy price, margin, active flag or dates).
- **CA-4:** Given no session, when calling `GET /api/catalog/parts` and `/api/catalog/brands`, then they answer 200; `POST`, `PUT`, `PATCH`, `DELETE` on them answer 404; they pass through the `/api` rate limit.
- **CA-5:** Given `q` with `%`, `_` or `\`, then they match literally; given `q` over 100 chars, 9 words, an unknown key, a bad `brandId` or page 0, then 400 `invalid_request`.
- **CA-6:** Given a `brandId`, alone or with `q`, then only active parts of that brand (and matching `q`) come back; an unknown UUID returns an empty list.
- **CA-7:** Given brands with only inactive parts or none, when calling `/api/catalog/brands`, then they are not listed; the rest come sorted by name.
- **CA-8:** Given a part created or renamed in the panel (spec 008), then it is found by its new name without accents; after the migration, existing parts are found too.
- **CA-9:** Given the home page, when typing, pressing a brand chip, "Borrar" or "Ver más", then the list, heading and count update and the URL keeps `q` and `marca`; opening that URL shows the same results; a part name with `<b>` shows as text.
- **CA-10:** Given no results, a network error or a 429, then the matching empty, error or rate-limit message shows, with its role.
- **CA-11:** (by hand) At 390 px and 1440 px the screen follows §7.10 and §8: yellow bar, chips scroll sideways on phones, prices aligned, 44 px targets, focus ring visible, one `h1`; no console CSP errors.

## Tests

| Criterion | Test |
| --------- | ---- |
| CA-1 | `src/worker/routes/catalog.test.ts` (local D1) |
| CA-2 | `src/worker/services/catalog.test.ts`; `shared/catalog.test.ts` (`searchKey`) |
| CA-3 | `src/worker/routes/catalog.test.ts` (exact key set); `shared/catalog.test.ts` |
| CA-4 | `src/worker/routes/catalog.test.ts` |
| CA-5 | `shared/catalog.test.ts` (query schema); `src/worker/routes/catalog.test.ts` |
| CA-6 | `src/worker/routes/catalog.test.ts` |
| CA-7 | `src/worker/routes/catalog.test.ts` |
| CA-8 | `src/worker/services/parts.test.ts`; migration test against local D1 |
| CA-9 | `src/web/catalog/Catalogo.test.tsx` |
| CA-10 | `src/web/catalog/Catalogo.test.tsx` |
| CA-11 | By hand in `bun run dev` |

## Task plan

| Task | Files | Criteria | Risk | Done by | Depends on |
| ---- | ----- | -------- | ---- | ------- | ---------- |
| T1 | `shared/catalog.ts` (+ test) | CA-2, CA-3, CA-5 | High (contract, S-13) | Main session | — |
| T2 | `db/schema.ts`, migration, `db/parts.ts` (`search_key` on insert/update), `services/parts.test.ts` | CA-8 | High (catalog data) | Main session | T1 |
| T3 | `db/catalog.ts` or `db/parts.ts` + `db/brands.ts` queries, `services/catalog.ts`, `routes/catalog.ts`, `app.ts` (+ tests) | CA-1–CA-7 | High (public exposure, S-13, S-06) | Main session | T1, T2 |
| T4 | `src/web/api/catalog.ts`, `src/web/catalog/Catalogo.tsx`, `public.css`, `App.tsx` (+ tests) | CA-9, CA-10 | Medium | `odd:implementador` (worktree) | T1 |
| T5 | CA-11 by hand, docs, design review | CA-11 | — | Main session | T3, T4 |

T4 runs in parallel with T2–T3.

## Open questions that affect it

None from `preguntas-abiertas.md`. Three asked at approval, all answered by Mario on 2026-12-09 (decision 037):

- **Q1 — Accents in search:** ignored, with a derived `search_key` column (one migration; spec 008's create and rename write it).
- **Q2 — "Actualizado el 21 nov":** not shown (decision 010; `updated_at` also changes on a rename).
- **Q3 — Detail panel / expanding row:** not built; rows become links to the product page in spec 010.

## Implementation notes

- **As planned:** T1–T3 by the main session (contracts, `search_key` migration with backfill, `db/catalog.ts`, service, routes); T4 (screen) by `odd:implementador` in a worktree, in parallel. The error code is the existing `invalid_request` instead of a new `invalid_query`. Data access writes `search_key` with every name (insert and any update that sets `name`), so spec 008's service didn't change.
- **The agent added** `src/web/catalog/catalogState.ts`: the screen's rules (debounce, stale answers, paging, URL) as plain code, because the repo has no DOM test library; tests drive it with a fake clock and check the view as markup. So typing and clicking in a real DOM are only checked by hand (CA-11).
- **Corrected in review:**
  - The back button changed the URL but not the results (no `popstate`): added, with a test.
  - Field `maxLength` 100 (a longer search ended in the generic error).
  - Title and price sizes on the system's tokens (`--text-h3`, `--text-price`; the board said 24/26 px).
  - Chrome's own clear "×" of `type="search"` hidden: it repeated "Borrar".
  - **The screen lived in `src/web/public/`, which is Vite's static folder** (root `src/web`): the build copied its sources and tests to `dist/` as-is (they would have been served). Moved to `src/web/catalog/`; `src/web/no-public-dir.test.ts` keeps that folder from coming back.
- **Security review:** one medium, new S-17 (each search scans `parts`; the free D1 daily reads could run out). Mitigated here by Mario's choice: one scan per search (`count(*) over ()`), and kept in Pending for a later spec (FTS5 or a lower limit). Added the S-06 test `' OR 1=1 --`.
- **Architecture:** respects A-1 to A-7 (route → service → `db/catalog.ts`; answers through `PublicPart`); `arquitectura.md` and `guia-tecnica.md` mention the catalog service and routes.
- **Design:** follows design system v1 (§7.10 public frame, §7.2 `inp-y`, §7.3, §7.7, §10, §11). Reuses `btn`, `panel-alert`, `sr-only` and `Logo` from the admin CSS; `pub-*` classes on tokens. Spacing literals follow the §4 scale (no spacing tokens in the system). The 3 px bar border, the 56 px search field and the checkered strip's stripes are as in the design (no token yet). Departures in decision 037.
- **CA-11 by hand** in `bun run dev` with 29 local sample parts, at 1440 px: search without accents ("PINON dientes" → "Piñón de 28 dientes"), brand chip, back button, "Borrar", "Ver más" (24 → 29, button gone), one `h1`, focus ring, targets ≥ 44 px, no console or CSP errors.
- **Untested:** 390 px in a real browser (Chrome kept the window at 1920 px, as in specs 008 and 022): Mario checks it in DevTools. Production has no parts yet, so the migration's backfill only ran locally and in tests.

### Consumption

- **Parallel tasks:** T4 (agent, ~4.5 min) while the main session did T2–T3.
- **Main-session corrections to delegated work:** 5 (popstate, maxLength, type tokens, native clear button, folder out of Vite's `public`).
- **Rework rounds:** 0 (fixed in the main session).

### Consumo

<!-- odd-consumo:rama:spec/009-public-search -->
Rama `spec/009-public-search` en este equipo (plugin odd 0.3.0). Lo actualizan solos los hooks de odd al terminar cada respuesta.

| Quién | Modelo | Respuestas | Entrada (sin caché + escritura) | Lectura de caché | Salida | Minutos activos | Costo estimado (USD) |
| ----- | ------ | ---------- | ------------------------------- | ---------------- | ------ | --------------- | -------------------- |
| Sesión principal | claude-opus-5-5 | 84 | 275,775 | 15,695,424 | 51,165 | 29 | $5.54 |
| odd:implementador: Spec 009 T4: public catalog screen | claude-sonnet-5-5 | 16 | 70,541 | 755,042 | 24,727 | 4 | $0.50 |
| **Total** | claude-opus-5-5 | 84 | 275,775 | 15,695,424 | 51,165 |  | $5.54 |
| **Total** | claude-sonnet-5-5 | 16 | 70,541 | 755,042 | 24,727 |  | $0.50 |

**Costo estimado total:** $6.04 (precios del 2026-12-02 de `.claude/odd-precios.json`).
<!-- odd-datos:{"tipo":"rama","rama":"spec/009-public-search","carril":null,"version":"0.3.0","desde":"2026-12-09T19:09:46.413Z","respuestas":100,"entrada":212,"escrituraCache":346104,"lecturaCache":16450466,"salida":75892,"minutos":29,"costo":6.0401905000000005,"porModelo":{"claude-opus-5-5":{"respuestas":84,"entrada":180,"escrituraCache":275595,"lecturaCache":15695424,"salida":51165},"claude-sonnet-5-5":{"respuestas":16,"entrada":32,"escrituraCache":70509,"lecturaCache":755042,"salida":24727}}} -->
<!-- /odd-consumo:rama:spec/009-public-search -->
