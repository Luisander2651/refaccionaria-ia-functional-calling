# Design

Reference for screens, texts, flows and colors of Refacciones Tortilleras. New screens follow it; whatever departs from it is recorded as a "design change" in `docs/decisiones.md`, and where they disagree, **`docs/decisiones.md` wins** (decision 003).

- **Original source:** Claude Design prototype "Refacciones Juquilita · vistas" — https://claude.ai/artifact/5Xqu3AzfhUEvTNQdH4WzUi#artboard-126d5bd587f6
- **Main file:** `diseno/prototipo/Main.dc.html` (layout of all boards: `diseno/prototipo/canvas.json`)
- **Readable logic:** — (the screens are static markup with inline styles; their `DCLogic` scripts are tiny and only fill sample lists)
- **How to view it:** open the Claude Design link. The local `.dc.html` files need the Claude Design runtime (`support.js`, not exported), so locally they are read as markup, not rendered.

Not edited by hand: replaced with `/odd:diseno importar` or `/odd:diseno actualizar`, which record each copy here.

## Screens

Each screen has a desktop board (1440 px) and a mobile board (390 px, file `*-movil.dc.html`, which embeds the desktop one at 390 px).

| Screen | Where it is in the design | Specs |
| ------ | ------------------------- | ----- |
| Catálogo (public search and results) | `prototipo/Main.dc.html` | 009 |
| Ficha de refacción (product page) | `prototipo/Ficha.dc.html` | 010 |
| Inicio de sesión — "Sello pintado" since 2026-12-04 (login, error, lockout) | `prototipo/Acceso.dc.html` (`AccesoSello.dc.html` is the same variant, kept as the designer named it) | 002, 021 |
| Refacciones (admin list, quick price edit, proposals banner) | `prototipo/Refacciones.dc.html` | 008 |
| Editar refacción (part form, synonyms, price history, image) | `prototipo/RefaccionForm.dc.html` | 008 |
| Categorías y máquinas → **Marcas** (decision 005) | `prototipo/Catalogos.dc.html` | 007 (built: brand tab only) |
| Agente de notas (chat, lines read, tool calls log) | `prototipo/Agente.dc.html` | — (not built: decision 017) |
| Propuestas por revisar (price updates, doubtful, possible new products) | `prototipo/Propuestas.dc.html` | 014 |
| Bitácora (audit log, filters, CSV export) | `prototipo/Bitacora.dc.html` | 004 |

Shared parts (built once in `src/web/admin/admin.css` as `panel-*` classes and `Icons.tsx` — fix 002; new screens reuse them): public header (yellow bar with red border, "Juquilita" logo, "Acceso admin"), public footer, and the admin header + side navigation (Refacciones, Categorías y máquinas, Agente de notas, Propuestas with counter, Bitácora, Ver catálogo público).

## Where the design departs from the decisions (the decision wins)

Recorded on import (2026-11-29). Each spec applies these when it builds the screen.

| Screen | In the design | What the system does | Decision |
| ------ | ------------- | -------------------- | -------- |
| Catálogo | Search by name, code or part number; filters by system, brand, model, part type and price range; cards say "Para: Celorio C-60…" | Search by name and filter by brand only; cards show name, brand and sell price — no code, part number, machine line or photo | 005, 010 |
| Ficha | Code, part number, description, synonyms, measurements, photo, "Máquinas compatibles" and "También para…" | Only name, brand and sell price | 005, 010 |
| Refacciones | Quick edit "Precio nuevo (MXN)" of the sell price; filters by system | The admin edits buy price and margin; the sell price is calculated (rounded up to $5); or the admin types the sell price and the margin is calculated; filter by brand | 004, 005, 011, 012 |
| Refacciones / Editar refacción — removal | "Eliminar" with a trash icon; "Eliminar refacción" in the form | Parts are only deactivated: eye-with-a-slash icon "Desactivar" and turning-arrow "Reactivar" in the list; "Desactivar refacción" / "Reactivar refacción" in the form's action bar; the proposals banner comes with spec 014 (spec 008) | 019, 032 |
| Editar refacción | Single "Precio vigente"; system, part type and compatible machines fields | Only name, brand, buy price, margin % (required) and calculated sell price; no code, part number, system, part type, synonyms, measurements, machines or image | 004, 005, 006, 010 |
| Categorías y máquinas | Systems, part types, brands and models | Only brands (they act as categories); screen and menu become "Marcas" | 005 |
| Agente de notas | Chat screen in the panel where the note photo is uploaded and the agent works | **Not built.** The conversation and the photo happen in Claude Desktop through the MCP server; the panel only reviews and approves. The menu item "Agente de notas" is replaced by "Conexiones MCP" (list and revoke Claude Desktop connections). *(Before decision 017 the departure was: adds `calcular_precio_venta`, note price is the buy price, no "Código" column — decisions 004, 010.)* | 017, 020 |
| Propuestas — batches, deactivations, origin | Rows come from one note, with "Ver conversación" | Pending proposals grouped by **batch** (approve or reject whole or row by row); a third kind, **deactivation**; each row shows reason and origin (Claude's text + server stamp) instead of "Ver conversación"; superseded and outdated rows marked | 018, 019 |
| Propuestas — price updates | Old price → new price | Old → new buy price, margin %, old → new sell price | 004 |
| Propuestas — possible new products | "Precio", "Categoría sugerida" (system) and "Máquina sugerida" | Name, buy price, supplier, suggested brand, and a **margin %** field the admin fills in; "needs margin" until then; no supplier code | 005, 006, 010 |
| Inicio de sesión | Title "¡Qué gusto verte!"; brand tag "Gutiérrez" | Title "Acceso al panel"; brand tag "Refaccionaria Gutiérrez" (Mario, 2026-12-04) | 023 |
| Inicio de sesión — mobile | The seal goes above the card | Below 900 px the seal is hidden; only the card shows | 025 |
| Admin header + side navigation | Admin name and "Cerrar sesión" at the right of the yellow top bar | Top bar with the store name only; email and "Cerrar sesión" at the end of the side navigation, at every width (spec 021) | 025 |
| Admin header | Brand tag "Juquilita" | Same logo, brand tag "Refaccionaria Gutiérrez" as on the login (fix 002) | 033 |
| Bitácora | Example "Compatible: L-100 → L-100, L-120" | No compatibility edits; buy price, margin and sell price changes are logged | 004, 005 |
| Bitácora | "Exportar CSV"; kinds Precio, Alta, Edición, Eliminación; origin "Nota de compra"; part codes; admin name | No CSV; kinds Precio, Alta, Edición, Desactivación, Reactivación; origin "Manual" or "Propuesta de Claude" with its origin text; no codes; admin email (spec 004) | 029 |

Not covered by any decision yet, to settle in the spec that builds the screen:

- ~~**Bitácora:** "Exportar CSV" is not in `funcionamiento.md`~~ — settled by decision 029: not built for now.
- **Propuestas:** bulk button "Confirmar las de coincidencia alta (2)" (spec 014; batch approval is decided — decision 018 — but approving by match level is not). "Ver conversación" no longer applies (decision 017).
- ~~**Acceso:** "Te quedan 2 intentos…" must not reveal whether an email exists~~ — settled by decision 022: counted by typed email, the same for any email.

## What the design simplifies and is not copied

- All data is sample data: parts, prices, counts ("248 refacciones"), dates, the admin "Andrea Prueba", the supplier "Distribuidora Prueba", the note file and the match percentages.
- Brands Celorio, Verdugo and Lenin and their models are examples; real brands come from the catalog.
- Lists are filled by small scripts in the browser; in the system, search, filters, pagination, match scores and prices come from the server.
- "Foto de la pieza" boxes: parts have no image (decision 010); not built.
- The agent screen shows a finished conversation; since decision 017 there is no agent screen (the conversation is in Claude Desktop).

## Copies

| Date | What changed | Affected specs | Decision |
| ---- | ------------ | -------------- | -------- |
| 2026-11-29 | First import: 9 screens (desktop + mobile) and `canvas.json` | 002, 004, 007–014 | 003 (reference); departures under 004, 005, 006 |
| 2026-12-04 | `/odd:diseno actualizar`: "Inicio de sesión" redesigned ("Sello pintado": painted seal, card with black border and yellow shadow, red brand tag, "Entrar al panel", show-password button, idle-session note, checkered strip); new `AccesoSello` boards (same variant); `canvas.json`. The other 16 boards are unchanged | 002 (in progress, adopted in its PR) | 023 |
