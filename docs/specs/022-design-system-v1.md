# Spec 022 — Login and panel on design system v1 · Rotulado

- **Status:** Done (PR #31, merged 2026-12-08)
- **Size:** L (six built screens across modules — login, panel frame, Bitácora, Marcas, Refacciones, part form — about 12 criteria; the login is in a high-risk domain, presentation only)
- **Branch:** `spec/022-design-system-v1`
- **Depends on:** specs 002, 021 (login, panel frame), 004 (Bitácora), 007 (Marcas), 008 (Refacciones, part form); fix 002 (shared panel pieces)
- **Approved by:** Mario Gutierrez, 2026-12-08

## Goal

The login and every built panel screen look like design system v1 · Rotulado: Barlow type, black-and-yellow palette, the v2 panel frame (side bar on desktop, tab bar on phones) and the v2 layouts. Nothing the screens do changes.

## References

- Decisions 034 (v2 is the reference; tab bar on phones; "Gutiérrez"; "¡Qué gusto verte!"; vocabulary), 035, 015 (self-hosted fonts), 025 (session in the side navigation; no seal below 900 px), 022 (login messages), 029, 032, 005, 010, 017, 019.
- Design: boards `diseno/prototipo/V2-Acceso.dc.html`, `V2-Refacciones.dc.html`, `V2-RefaccionForm.dc.html`, `V2-Bitacora.dc.html`, `V2-Catalogos.dc.html` (and their `-movil` boards); departures in `diseno/LEEME.md`.
- Design system: `diseno/sistema-de-diseno.md` **version 1 · Rotulado** — §2 color, §3 typography, §4 space and breakpoints, §5 shape, §6 icons, §7.1 buttons, §7.2 fields, §7.3 card and list, §7.4 table, §7.5 badges, §7.6 key–value list, §7.7 alerts, §7.9 panel frame, §7.11 login card, §8 skeletons, §10 accessibility, §11 text and tone, §12 tokens.

## Architecture

Only `src/web/` (React screens and CSS) and `package.json` (font packages). Respects A-1 to A-4; no changes to `arquitectura.md`. No route, service, contract or migration changes.

## Scope

- **Tokens:** `src/web/styles/tokens.css` becomes §12 of the design system (same token names where they existed).
- **Fonts:** Barlow (400, 500, 600, 700) and Barlow Condensed (600, 700, 800) from `@fontsource/barlow` and `@fontsource/barlow-condensed`, served as static assets (decision 015); Baloo 2 and Nunito Sans removed.
- **Shared components** in `src/web/admin/admin.css` (fix 002 pieces restyled, names kept or renamed to the system's): buttons (primary, secondary, confirm, destructive, text, small, icon), fields 48 px, card, list, table, badges (neutral, green, blue, amber, red, yellow), key–value list, alerts. Icons keep `Icons.tsx`; the logo follows the v2 boards.
- **Panel frame** (§7.9): black top bar 56 px with the yellow bottom border, logo and "Gutiérrez" ("Panel" from 1024 px; on phones a logout icon button at the right).
  - **≥ 1024 px:** white side bar 248 px, sticky. At the top the session: avatar with the email's initial (yellow circle), the email; then Refacciones, Marcas, Bitácora (current one yellow, `aria-current="page"`); "Ver catálogo público"; "Cerrar sesión" at the bottom.
  - **< 1024 px:** sticky bottom tab bar, black with a yellow top border, four tabs of 60 px: Refacciones, Marcas, Bitácora, **Más**. "Más" opens a panel (button with `aria-expanded`) with the email, "Ver catálogo público" and "Cerrar sesión".
  - The panel breakpoint moves from 900 px to 1024 px (§4.3).
- **Login** (§7.11, board `V2-Acceso`): the "Sello pintado" card in the v2 style; brand "Gutiérrez", title "¡Qué gusto verte!", lead "Entra al panel para mantener al día el catálogo."; primary button "Entrar al panel" 52 px; alerts in the §7.7 style with the existing messages (decision 022); checkered strip 56 px. Below 900 px the seal stays hidden (decision 025).
- **Refacciones** (§8, board `V2-Refacciones`):
  - ≥ 1024 px a **table** in a card: Refacción (name; "Compra $X · Margen Y %" below), Marca, Precio (Condensed, right-aligned), Actualizado, Acciones (icon buttons).
  - The quick price edit opens in the row, as today, in the v2 style.
  - < 1024 px the same parts as **cards** (name, sell price, update date, actions).
  - Filters in one row (search with a hidden label, Marca, Estado, Ordenar); pager "1 a 25 de N" with Anterior/Siguiente.
- **Part form** (board `V2-RefaccionForm`): breadcrumb; title and state line; from 1024 px two columns — left the card "Datos de la pieza" (Nombre, Marca) with "Desactivar refacción" / "Reactivar refacción" at its end; right the card "Precio" (buy, margin, sell, live result, rounding note) with "Cambios anteriores"; "Guardar cambios" and "Cancelar" at the end.
- **Bitácora** (board `V2-Bitacora`): filters row; entries **grouped by day** under a heading ("Hoy, 8 de diciembre", "Ayer, 7 de diciembre", "25 de noviembre"; the year only when it is not the current one) inside one card. Each entry shows time, kind badge, part, its changed values ("antes → después"), and who and origin.
- **Marcas** (board `V2-Catalogos`, brand list only): one card with the add form on top and one row per brand with its count and icon buttons.
- **Texts (decision 034):** counts say "pieza(s)" — "N piezas activas en el catálogo.", "12 piezas", "1 pieza"; everything else keeps "refacción".

## Out of scope

- Public catalog "Consulta de precios" and product page (specs 009, 010): they are built on the system directly.
- Proposals banner, "Propuestas" tab and counter (spec 014); "Conexiones MCP" (spec 017).
- The design's departures that still hold (`diseno/LEEME.md`): codes, part numbers, systems, machines, measurements, synonyms, photo, CSV, "Eliminación", single price, "Ver como cliente" (no product page yet), admin name and role (only the email exists).
- Any change to what the screens send or receive.

## Data

None.

## API

None: no route changes.

## Screens

See Scope. Departures from the boards beyond `diseno/LEEME.md` (decision 036):

- The avatar shows the email's first letter (the board shows the admin's initials and name; the system has no admin name).
- The tab bar's tabs are the built sections (Refacciones, Marcas, Bitácora, Más); the board shows Refacciones, Agente, Propuestas, Más (decision 017; spec 014 adds Propuestas).
- Refacciones' table columns: Refacción, Marca, Precio, Actualizado, Acciones (the board's Sistema and Máquinas columns don't exist, decision 005/010); buy price and margin under the name.
- Bitácora keeps one line per changed field (spec 004 CA-8) instead of the board's single "cambió a".

## Rules the server validates

None new.

## Security

| Threat | What is required here | Criterion |
| ------ | --------------------- | --------- |
| S-07 | Part names and origin texts still rendered as text, never HTML | CA-11 |
| S-01, S-02 | Login and session behavior unchanged: same requests, messages, lockout and rate-limit texts | CA-6 |
| — (CSP) | No inline styles, no third-party fonts or styles: CSP stays `'self'` | CA-2, CA-11 |

## Acceptance criteria

- **CA-1: Tokens.** `tokens.css` holds exactly the §12 tokens; no hex color, font family or radius appears in `admin.css` outside `var(--…)` except inside SVG artwork (the seal, the logo).
- **CA-2: Fonts.** `main.tsx` imports only Barlow 400/500/600/700 and Barlow Condensed 600/700/800 from `@fontsource`; the built page requests no font or stylesheet from another origin.
- **CA-3: Frame on desktop.** At ≥ 1024 px: black top bar with logo and "Gutiérrez"; side bar with the avatar and email at the top, Refacciones, Marcas and Bitácora (only the current one with `aria-current="page"`), "Ver catálogo público" and "Cerrar sesión" last; no tab bar.
- **CA-4: Frame on phones.** Below 1024 px: no side bar; a bottom tab bar with Refacciones, Marcas, Bitácora and "Más" (current with `aria-current`); "Más" is a button with `aria-expanded` that shows the email, "Ver catálogo público" and "Cerrar sesión"; the top bar has a logout icon button with `aria-label="Cerrar sesión"`.
- **CA-5: Components.** Buttons, fields, cards, badges and alerts of every built screen use the shared classes of §7 (no screen-only color or size classes); controls are at least 44 px high and fields 48 px.
- **CA-6: Login.** Brand "Gutiérrez", title "¡Qué gusto verte!", the v2 lead, "Entrar al panel"; the error, lockout, rate-limit and generic messages and the login flow are unchanged (spec 002 and 003 tests pass); the seal is hidden below 900 px.
- **CA-7: Refacciones.** At ≥ 1024 px a table with a hidden caption and column headers (`th scope="col"`) Refacción, Marca, Precio, Actualizado, Acciones; below 1024 px the same parts as cards; quick price edit, deactivate confirmation, filters and pager work as in spec 008; the count line says "N piezas activas en el catálogo.".
- **CA-8: Part form.** Breadcrumb "Refacciones"; cards "Datos de la pieza" and "Precio" ("Cambios anteriores" inside Precio), side by side from 1024 px; deactivate/reactivate at the end of "Datos de la pieza"; save and cancel at the end; spec 008 form behavior unchanged.
- **CA-9: Bitácora.** Entries grouped by local day under headings ("Hoy, …", "Ayer, …", "25 de noviembre", year shown only for other years), inside one card; each entry shows time, kind badge, part, changed values, who and origin; filters and "Cargar más" unchanged.
- **CA-10: Marcas.** One card with the add form on top and a row per brand with its count ("12 piezas", "1 pieza") and icon buttons; spec 007 behavior unchanged.
- **CA-11: Accessibility and safety.** Focus ring 3 px `#1F5FAD` on every focusable element; no `style=` attribute in any screen; names and origin texts escaped (existing tests pass).
- **CA-12: Manual check (design review).** In `bun run dev` (after `bun run build`), each screen at 390, 1024 and 1440 px against its V2 board and the system: containers, rows, buttons, badges, colors, frame, type; differences either fixed or listed under decision 036.

## Tests

| Criterion | Test |
| --------- | ---- |
| CA-1 | `src/web/styles/tokens.test.ts` (tokens equal §12) + `src/web/admin/admin-css.test.ts` (no loose hex/font/radius) |
| CA-2 | `src/web/styles/tokens.test.ts` (`@fontsource` imports) + build check of `dist/` (no external URLs) |
| CA-3, CA-4 | `src/web/admin/AdminHome.test.tsx` + `admin-css.test.ts` (1024 px rules) |
| CA-5 | `admin-css.test.ts` + each screen's test (shared classes) |
| CA-6 | `src/web/admin/Login.test.tsx` + existing auth tests |
| CA-7 | `src/web/admin/Refacciones.test.tsx` |
| CA-8 | `src/web/admin/RefaccionForm.test.tsx` |
| CA-9 | `src/web/admin/Bitacora.test.tsx` (day grouping with a fixed clock) |
| CA-10 | `src/web/admin/Marcas.test.tsx` |
| CA-11 | all screen tests (no `style=`, escaping) + `admin-css.test.ts` (focus) |
| CA-12 | **Manual** — done 2026-12-08 (see notes) |

## Task plan

<!-- Filled when implementation starts. -->

| Task | Files | Criteria | Risk | Done by | Depends on |
| ---- | ----- | -------- | ---- | ------- | ---------- |
| T1 | `tokens.css`, `main.tsx`, `package.json`, `admin.css` (shared components), `AdminHome.tsx` (frame), `Icons.tsx`, their tests | CA-1–CA-5, CA-11 | High (session controls in the frame; base of the rest) | Main session | — |
| T2 | `Login.tsx`, `Seal.tsx`, login styles, `Login.test.tsx` | CA-6 | High (sessions and authentication) | Main session | T1 |
| T3 | `Refacciones.tsx`, `RefaccionForm.tsx`, `PriceFields.tsx`, their tests | CA-7, CA-8 | Medium | `odd:implementador` | T1 |
| T4 | `Bitacora.tsx`, `Marcas.tsx`, their tests | CA-9, CA-10 | Medium | `odd:implementador` | T1 |

T2, T3 and T4 can run in parallel once T1 is merged into the branch.

## Open questions that affect it

None.

## Implementation notes

- **T1 (main session):** tokens from §12 (`tokens.test.ts` checks every color and that no other color appears); Barlow and Barlow Condensed from `@fontsource` (Baloo 2 and Nunito Sans removed); shared components restyled in `admin.css` and kept under their fix-002 names (`btn-primary` = the system's `btn-pri`, `btn-danger` = `btn-del`, `badge-info/success/warning/danger` = `b-b/g/a/r`) plus the new ones (`btn-ok`, `btn-txt`, `btn-sm`, `badge-yellow`, `panel-table`, `panel-kv`, `panel-alert`, `panel-price`, `panel-code`, `only-d`/`only-m`); frame rewritten (`AdminShell` with `initialMoreOpen` for tests). Each screen's styles moved to its own file (`parts.css`, `bitacora.css`, `marcas.css`) so the two agents never edited the same file; a test scans every CSS file of the panel for loose colors, fonts and radii.
- **T2 (main session):** login with the v2 texts and the v2 seal (`Seal.tsx` redrawn from board V2-Acceso), alerts and fields on the shared classes, icons in `currentColor`; the logo takes an `onLight` variant (black ring) as on the board.
- **T3 (`odd:implementador`):** Refacciones table (≥ 1024 px) and phone cards in the same `panel-list`; quick edit as a full-width row; pager "1 a N de M" in the list foot (shown on every page, buttons disabled at the ends); "Act." prefix dropped from the date ("21 nov", as on the board); part form in two columns. Kept after review.
- **T4 (`odd:implementador`):** Bitácora grouped by local day (`dayLabel`, `groupByDay`, injectable `now`); `Entry` gained `timeOnly` so the part form's history keeps full dates; origin as text after the email; Marcas counts in "piezas". Kept after review.
- **Corrected in review and in the hand check (main session):** names in the table black and bold without underline, brand badge neutral (as on the board); no all-caps on "Editando precio" (§3.3); login fields stretched by the shared `flex: 1 1 160px` inside a column (fixed with `.auth-form .panel-field { flex: none }`); phone card as a grid (price always at the right); "Ordenar" full width on phones; table action buttons on one line at 1024 px; Python-written files with CRLF and a backspace in two regexes (normalized).
- **Not from the board, kept:** three icon buttons per row instead of the board's single "Más acciones" menu; the quick edit is a full row (three fields: buy, margin, sell — decision 004) instead of one field in the price cell.
- **CA-12 (2026-12-08):** in `bun run dev` (Chrome, 1440 px) Refacciones with quick edit, part form, Bitácora, Marcas and login against their V2 boards; 390 px and 1024 px with a static render of the same markup and CSS (Chrome wouldn't narrow the window and the CSP forbids framing the local site).
- **Security (`/odd:seguridad`):** no findings. Only `src/web/` and font packages change: no route, service, contract or migration. CSP unchanged (`style-src 'self'`, `font-src 'self'`); no `style=` attribute (tests); names, emails and origin texts rendered as text (tests); the build references no external origin (checked in `dist/`). Login behavior unchanged (spec 002/003 tests pass). `bun audit`: only the known dev-only esbuild advisory (Pending, Low).
- **Architecture:** respects A-1 to A-4; only presentation.

### Consumption

- **Parallel tasks:** T3 and T4 in parallel (worktrees) while the main session did T2.
- **Main-session corrections to delegated work:** 3 in T3 (name link style, brand badge, all-caps label) plus the phone card grid and the table actions; none in T4.
- **Rework rounds:** 0 (fixes made in the main session).

### Consumo

<!-- odd-consumo:rama:spec/022-design-system-v1 -->
Rama `spec/022-design-system-v1` en este equipo (plugin odd 0.3.0). Lo actualizan solos los hooks de odd al terminar cada respuesta.

| Quién | Modelo | Respuestas | Entrada (sin caché + escritura) | Lectura de caché | Salida | Minutos activos | Costo estimado (USD) |
| ----- | ------ | ---------- | ------------------------------- | ---------------- | ------ | --------------- | -------------------- |
| Sesión principal | claude-opus-5-5 | 88 | 114,878 | 42,134,201 | 61,838 | 25 | $10.24 |
| odd:implementador: Spec 022 T4: Bitácora and Marcas | claude-sonnet-5-5 | 14 | 63,962 | 526,643 | 13,301 | 4 | $0.35 |
| odd:implementador: Spec 022 T3: parts screens | claude-sonnet-5-5 | 30 | 83,210 | 1,567,781 | 20,207 | 5 | $0.57 |
| **Total** | claude-opus-5-5 | 88 | 114,878 | 42,134,201 | 61,838 |  | $10.24 |
| **Total** | claude-sonnet-5-5 | 44 | 147,172 | 2,094,424 | 33,508 |  | $0.91 |

**Costo estimado total:** $11.15 (precios del 2026-12-02 de `.claude/odd-precios.json`).
<!-- odd-datos:{"tipo":"rama","rama":"spec/022-design-system-v1","carril":null,"version":"0.3.0","desde":"2026-12-09T02:57:06.841Z","respuestas":132,"entrada":268,"escrituraCache":261782,"lecturaCache":44228625,"salida":95346,"minutos":25,"costo":11.150218600000002,"porModelo":{"claude-opus-5-5":{"respuestas":88,"entrada":180,"escrituraCache":114698,"lecturaCache":42134201,"salida":61838},"claude-sonnet-5-5":{"respuestas":44,"entrada":88,"escrituraCache":147084,"lecturaCache":2094424,"salida":33508}}} -->
<!-- /odd-consumo:rama:spec/022-design-system-v1 -->
