# Spec 010 — Product page: name, brand and sell price

- **Status:** Done (PR #36, 2026-12-09)
- **Size:** M
- **Branch:** `spec/010-product-page`
- **Depends on:** specs 009 (public catalog), 023 (catalog limit)
- **Approved by:** Mario Gutierrez, 2026-12-09 (decision 039)

## Goal

Anyone opens a part's page, `/pieza/<id>`, from a result of the catalog or from a shared link, and sees its brand, name and sell price; an inactive or unknown part says it isn't in the catalog (`funcionamiento.md` §4; decisions 004, 010, 019).

**Architecture:** API routes (`routes/catalog.ts`: `GET /api/catalog/parts/:id`), services (`services/catalog.ts`), data access (`db/catalog.ts`: one active part by id, public columns only), web app (new `src/web/catalog/Ficha.tsx`, catalog rows become links). Respects A-1 to A-7: answers through `PublicPart` (A-5). Counted on the catalog limit of spec 023 (same `/api/catalog/` prefix). No changes to `arquitectura.md`.

**Design:** "Ficha de pieza", `diseno/prototipo/V2-Ficha.dc.html` and `-movil`; design system v1 · Rotulado §7.10 (public frame), §7.3 card, §7.5 badge `b-n`, §3.2 (`--text-h1`; price 48 px on the product page), §8 skeleton "Product page", §10, §11. Built:

- Yellow bar (3 px black border) with the text button "Buscar otra pieza" (chevron left) and the logo + "Gutiérrez" at the right.
- Content up to 880 px: brand badge (`b-n`) where the design has the system; `h1` with the name (wraps, `overflow-wrap: anywhere`); one card with the sell price (Condensed 800, 48 px per the system; the board says 64 px).
- Checkered strip at the bottom, as in the catalog.
- Browser tab title: "<name> · Gutiérrez".

Design changes to record at approval (one decision): no code, part number and their "Copiar" buttons, no "Máquinas" or "Datos" cards, no photo, no "Actualizado el … Antes: …" (decisions 005, 010, 037); price 48 px (system wins over the board); brand badge instead of system.

## Out of scope

- Related parts, "También para…", price history, sharing buttons.
- Server-rendered HTML or SEO tags for the page (the site is a single-page app; `/pieza/<id>` itself is always served as the app).
- Editing from this page or a "Ver en el panel" link.

## Acceptance criteria

- **CA-1:** Given an active part, when calling `GET /api/catalog/parts/<id>`, then 200 with exactly `{ part: { id, name, brandName, sellCents } }` (S-13).
- **CA-2:** Given an inactive part, an unknown UUID or an id that isn't a UUID, then 404 `{ "error": "not_found" }`, the same body for all three (decision 019: it doesn't say whether an inactive part exists); other methods answer 404.
- **CA-3:** Given `/pieza/<id>` of an active part, then the page shows the brand badge, the name as `h1` and the price as `$1,850.00`, and the tab title is "<name> · Gutiérrez"; a name with `<b>` shows as text (S-05).
- **CA-4:** Given a 404, then "**Esta pieza no está en el catálogo.**" + "Puede que ya no se venda o que el enlace esté mal." with a "Buscar otra pieza" link to `/` (`role="status"`); given a network error, "**No se pudo cargar la pieza.** Revisa tu conexión y vuelve a intentarlo." with "Reintentar"; given a 429, "**Demasiadas búsquedas seguidas.** Espera un minuto y vuelve a intentarlo." (`role="alert"`).
- **CA-5:** Given the catalog's results, then each row is a link to `/pieza/<id>` (the whole row, ≥ 44 px, focus ring); on the product page, "Buscar otra pieza" goes back to the previous search when the visitor came from the catalog (browser history), or to `/` when the page was opened directly.
- **CA-6:** (by hand) At 390 px and 1440 px the page follows §7.10 and §8: bar, badge, big price, focus ring, no CSP errors in the console.

## Tests

| Criterion | Test |
| --------- | ---- |
| CA-1 | `src/worker/routes/catalog.test.ts` (exact key set) |
| CA-2 | `src/worker/routes/catalog.test.ts` |
| CA-3 | `src/web/catalog/Ficha.test.tsx` |
| CA-4 | `src/web/catalog/Ficha.test.tsx`; `src/web/api/catalog.test.ts` |
| CA-5 | `src/web/catalog/Catalogo.test.tsx`; `Ficha.test.tsx` (back: history or `/`) |
| CA-6 | By hand in `bun run dev` |

## Notes

- Security: S-13 (CA-1, same `PublicPart` allow-list as spec 009), S-05 (CA-3), S-06 (the id is checked as a UUID before any query; Drizzle binds it), S-17 (reads one row by primary key, counted on the 30/min catalog limit). `/odd:seguridad` runs before the PR (it touches the server). No criteria beyond CA-1–CA-3, so it stays M.
- The page's own HTTP status is 200 (the app); "404" in `funcionamiento.md` §4 is the API's answer and the not-found message.
- No migration, no new contract file: the answer schema `CatalogPartAnswer` goes in `shared/catalog.ts`.

## Implementation notes

- **As planned**, all in the main session (M). Server: `findCatalogPartRow` (active part by id, public columns), `getCatalogPart`, `GET /api/catalog/parts/:id` (UUID check first; same 404 for unknown, inactive and malformed ids). Web: `fetchCatalogPart` (one request), `src/web/catalog/Ficha.tsx` (pure `FichaView` + loader, like the catalog), rows of the catalog wrapped in one link each (`pub-row-link`), route `/pieza/...` in `App.tsx`.
- **Corrected while building:** the first draft of `fetchCatalogPart` made two requests per page (it would have spent the 30/min catalog limit twice); rewritten to one. Focus ring added for links inside the page (`.pub-main a`).
- **Design:** follows design system v1 (§7.10, §7.3, badge, §8 "Product page"); content 880 px like the board; title 36/48 px and price 48 px written as values (the system's `--text-h1` token doesn't change at 768 px and there is no 48 px price token). Departures in decision 039.
- **Checked by hand** in `bun run dev` at 1440 px: a result opens its page (badge, name, $170.00, tab title "Rodillo de masa 8" · Gutiérrez"); "Buscar otra pieza" goes back to `/?q=rodillo` with its 4 results; an unknown id shows "Esta pieza no está en el catálogo."; no console or CSP errors.
- **Security** (`/odd:seguridad`): no findings (S-13, S-05, S-06, S-17, decision 019; no open redirect: the back link is always `/`, history only for a same-origin catalog referrer). `bun audit`: only the known esbuild dev advisory.
- **Architecture:** respects A-1 to A-7.
- **Untested:** 390 px in a real browser (Chrome stays wide); Mario checks it in DevTools.

### Consumo

<!-- odd-consumo:rama:spec/010-product-page -->
Rama `spec/010-product-page` en este equipo (plugin odd 0.3.0). Lo actualizan solos los hooks de odd al terminar cada respuesta.

| Quién | Modelo | Respuestas | Entrada (sin caché + escritura) | Lectura de caché | Salida | Minutos activos | Costo estimado (USD) |
| ----- | ------ | ---------- | ------------------------------- | ---------------- | ------ | --------------- | -------------------- |
| Sesión principal | claude-opus-5-5 | 29 | 41,335 | 8,779,030 | 31,474 | 12 | $2.59 |
| **Total** | claude-opus-5-5 | 29 | 41,335 | 8,779,030 | 31,474 |  | $2.59 |

**Costo estimado total:** $2.59 (precios del 2026-12-02 de `.claude/odd-precios.json`).
<!-- odd-datos:{"tipo":"rama","rama":"spec/010-product-page","carril":null,"version":"0.3.0","desde":"2026-12-09T20:28:41.462Z","respuestas":29,"entrada":60,"escrituraCache":41275,"lecturaCache":8779030,"salida":31474,"minutos":12,"costo":2.591901,"porModelo":{"claude-opus-5-5":{"respuestas":29,"entrada":60,"escrituraCache":41275,"lecturaCache":8779030,"salida":31474}}} -->
<!-- /odd-consumo:rama:spec/010-product-page -->
