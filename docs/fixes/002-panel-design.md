# Fix 002 — Panel screens do not follow the approved design

- **Status:** Done (PR #27, merged 2026-12-08)
- **Format:** full (more than 3 files; no high-risk domain, contract or migration)
- **Origin:** specs 021 (panel frame), 004 (Bitácora) and 007 (Marcas)
- **Branch:** `fix/002-panel-design`
- **Found by:** Mario Gutierrez, reviewing the panel against the design, 2026-12-08
- **Approved by:** Mario Gutierrez, 2026-12-08 (chose "fix first, then spec 008" and the header brand, in chat)
- **Version:** PATCH
- **Released in:** 0.3.0

## Symptom

The panel does not look like the design (`diseno/prototipo/Refacciones.dc.html`, `Bitacora.dc.html`, `Catalogos.dc.html`), which new screens must follow (decision 003):

- **Frame:** the yellow bar had the store name as plain text, no logo, no "Panel de administración" line; no checkered strip under it; navigation links without icons; the current page marked with a red left border instead of yellow with an amber border; on narrow screens a vertical list instead of the design's two links per row; content capped at 960 px instead of the design's 1440 px container; secondary buttons with a black border instead of #8A7F6A.
- **Bitácora:** every entry was its own card and the filters floated on the background. In the design the filters sit in a white card and **all entries live inside one white list card**, one row each with three columns (when and who; kind, part and change; origin), and the kind badge is coloured (price blue, create green, removal red).
- **Marcas:** every brand was its own card, with the new-brand form outside. In the design the list is **one white card** with the "Nueva marca" form as a cream strip at its top; edit and delete are 44 px icon buttons.

## How to reproduce it

Open `/admin/bitacora` or `/admin/marcas` next to the design boards. Regression tests (they fail on `main`):
`AdminHome.test.tsx` "fix 002: frame as the design…", `Bitacora.test.tsx` "fix 002: filters in a white card…", `Marcas.test.tsx` "fix 002: as the design".

## Cause

There was no shared set of panel styles taken from the design. Each spec rebuilt "what it understood" of its board with its own classes (`bitacora-*` in spec 004, `marcas-*` reusing them in spec 007, `admin-*` in spec 021 at `src/web/admin/admin.css`), and the design's recurring pieces — the white card, the list-inside-one-card, the row, icon buttons, badges — were never copied as pieces. The specs' criteria tested texts and behaviour, not layout, so nothing caught the drift; the hand check looked at "it works at 390 and 1440 px", not "it matches the board".

## Where else it happens

- Spec 008 (Refacciones list and part form), branch `spec/008-parts-crud`, PR not opened: the same drift (filters and rows outside cards, text buttons, no list bar, form without section cards). Not a fix: corrected in that spec after this fix is merged, using these classes.
- Login (spec 002/021): checked, follows the "Sello pintado" board; not touched.

## Damage

None: presentation only. No data, contract, migration or high-risk domain.

## Solution

- `src/web/admin/admin.css`: the panel part is rewritten with shared pieces copied from the design — `panel-head`, `panel-card`, `panel-list` (+ `panel-list-bar`, `panel-list-add`, `panel-rows`, `panel-row`), `panel-field(s)`, `btn` (`btn-primary`, `btn-secondary`, `btn-danger`), `icon-btn`, `badge` (`badge-info`, `-success`, `-danger`, `-warning`), `panel-error`, `panel-note`, `sr-only`. The frame follows the board: 1440 px container, header with logo, checkered strip, nav links `flex: 1 1 150px` (two per row on a phone, one per row in the 240 px column).
- `src/web/admin/Icons.tsx` (new): the design's SVG strokes (nav, plus, check, pencil, trash, logout, eye) and the logo, without inline styles (CSP).
- `AdminHome.tsx`: header with the logo, the brand tag "Refaccionaria Gutiérrez" and "Panel de administración" (decision 033), strip, icons.
- `Bitacora.tsx`, `Marcas.tsx`: markup moved to the shared pieces; texts and behaviour unchanged.
- Kept from the specs (not the design): Bitácora shows every changed field ("Compra / Margen / Venta", spec 004 CA-8) and "Cargar más"; a brand with parts shows why it can't be deleted instead of the delete button (spec 007 CA-5).
- To avoid a repeat: the spec rule in `.claude/odd.md` now asks for a board-by-board comparison (containers, rows, buttons, badges) before the PR, and new screens reuse the `panel-*` pieces.
- Discarded: patching each screen's own classes (keeps the drift for the next screen); copying the design's inline styles (blocked by the CSP).

## Security

No threat touched: markup and CSS only. Names and origin texts are still rendered as text (tests "escaped" pass); no `style=` attributes (tests).

## Tests

| Test | What it proves |
| ---- | -------------- |
| `AdminHome.test.tsx` CA-2 (updated) | Header has logo, "Refaccionaria Gutiérrez" and "Panel de administración", no session controls |
| `AdminHome.test.tsx` fix 002 | Checkered strip, icon on every nav link, secondary button, no inline styles |
| `Bitacora.test.tsx` fix 002 | Filters in a `panel-card`; one `panel-list` with one row per entry; badge colour per kind and origin |
| `Marcas.test.tsx` fix 002 | One list card with the add strip on top; icon buttons for edit and delete |
| `admin-css.test.ts` | Width rules of decision 025 still hold |

## Fix notes

- Checked by hand with a static render (sample data, `tokens.css` + `admin.css`) in Chrome at 1440 px and in 390 px frames: Bitácora and Marcas match their boards. Not yet checked in `bun run dev` with real data.
- The design's sample shows a manual price change with a neutral badge and the others blue; taken as sample inconsistency: every "Precio" is blue.

### Consumo

<!-- odd-consumo:rama:fix/002-panel-design -->
Rama `fix/002-panel-design` en este equipo (plugin odd 0.2.0). Lo actualizan solos los hooks de odd al terminar cada respuesta.

| Quién | Modelo | Respuestas | Entrada (sin caché + escritura) | Lectura de caché | Salida | Minutos activos | Costo estimado (USD) |
| ----- | ------ | ---------- | ------------------------------- | ---------------- | ------ | --------------- | -------------------- |
| Sesión principal | claude-opus-5-5 | 32 | 69,032 | 5,120,890 | 32,946 | 6 | $2.03 |
| **Total** | claude-opus-5-5 | 32 | 69,032 | 5,120,890 | 32,946 |  | $2.03 |

**Costo estimado total:** $2.03 (precios del 2026-12-02 de `.claude/odd-precios.json`).
<!-- odd-datos:{"tipo":"rama","rama":"fix/002-panel-design","carril":null,"version":"0.2.0","desde":"2026-12-09T02:04:07.935Z","respuestas":32,"entrada":66,"escrituraCache":68966,"lecturaCache":5120890,"salida":32946,"minutos":6,"costo":2.0281919999999998,"porModelo":{"claude-opus-5-5":{"respuestas":32,"entrada":66,"escrituraCache":68966,"lecturaCache":5120890,"salida":32946}}} -->
<!-- /odd-consumo:rama:fix/002-panel-design -->
