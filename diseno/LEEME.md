# Design

Reference for screens, texts, flows and colors of Refacciones Tortilleras. New screens follow it, together with the design system [`sistema-de-diseno.md`](sistema-de-diseno.md) (version 1 · Rotulado), which is the reviewed version of these files and wins over them; whatever departs from it is recorded as a "design change" in `docs/decisiones.md`, and where they disagree, **`docs/decisiones.md` wins** (decision 003).

- **Original source:** Claude Design prototype "Refacciones Juquilita · vistas", page **"Versión 2 (rotulado)"** — https://claude.ai/artifact/5Xqu3AzfhUEvTNQdH4WzUi#page-5634c5cea0db (the page "Versión 1" was the reference until 2026-12-08; it stays in git history)
- **Main file:** `diseno/prototipo/V2-Refacciones.dc.html` (layout of all boards: `diseno/prototipo/canvas.json`)
- **Readable logic:** — (the screens are markup with a shared `<style>` block of classes — `btn`, `box`, `badge`, `inp`, `side`, `tabbar`… — plus some inline styles; their `DCLogic` scripts only fill sample lists)
- **How to view it:** open the Claude Design link. The local `.dc.html` files need the Claude Design runtime (`support.js`, not exported), so locally they are read as markup, not rendered.

Not edited by hand: replaced with `/odd:diseno importar` or `/odd:diseno actualizar`, which record each copy here.

## Screens

Each screen has a desktop board (1440 px) and a mobile board (390 px, file `*-movil.dc.html`, a full copy rendered at 390 px).

| Screen | Where it is in the design | Specs |
| ------ | ------------------------- | ----- |
| Consulta de precios — the **public catalog** (search, filter chips, results, detail at the side) | `prototipo/V2-Catalogo.dc.html` | 009 |
| Ficha de pieza (product page) | `prototipo/V2-Ficha.dc.html` | 010 |
| Inicio de sesión — "Sello pintado" in the v2 style (login, error, lockout) | `prototipo/V2-Acceso.dc.html` | 002, 021, 022 |
| Refacciones (admin table, inline price edit, proposals banner) | `prototipo/V2-Refacciones.dc.html` | 008, 022 |
| Editar refacción (part form, price history) | `prototipo/V2-RefaccionForm.dc.html` | 008, 022 |
| Máquinas y sistemas → **Marcas** (decision 005) | `prototipo/V2-Catalogos.dc.html` | 007, 022 (built: brand list only) |
| Agente de notas | `prototipo/V2-Agente.dc.html` | — (not built: decision 017); its menu item becomes "Conexiones MCP", spec 025 (decision 045) |
| Propuestas por revisar | `prototipo/V2-Propuestas.dc.html` | 014 |
| Bitácora (audit log grouped by day) | `prototipo/V2-Bitacora.dc.html` | 004, 022 |

Shared parts (design system §7.9–7.11): the panel frame (black top bar with yellow border and "Gutiérrez"; white side bar with the session at the top from 1024 px; bottom tab bar on phones), the public frame (yellow bar with search) and the login card. Built once in `src/web/admin/admin.css` and `Icons.tsx` (fix 002); the spec that adopts design system v1 moves them to the new style.

## Where the design departs from the decisions (the decision wins)

Recorded on import (2026-11-29) and reviewed with the v2 copy (2026-12-08). Each spec applies these when it builds the screen.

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
| Propuestas (spec 014) | Row checkboxes, "N cambios de precio seleccionados" and "Confirmar seleccionados"; "Coincidencia segura" badge; editable new price | No checkboxes: "Confirmar lote" / "Rechazar lote" on each batch card (inline confirm) and "Confirmar" / "Rechazar" per row; badges "Desactualizada", "Refacción inactiva", "Confirmada", "Rechazada", "Reemplazada"; only the **sell price** is editable; lead without "o se crea el producto" until spec 027 | 051 |
| Refacciones filters (spec 028) | Search field with its label "Buscar" hidden (placeholder only) | Visible label "Buscar" above the field, like "Marca", "Estado" and "Ordenar" | 052 |
| Propuestas — new products and deactivations (spec 029) | "Productos nuevos" with "Sistema sugerido", "Máquina sugerida", supplier code and "Crear producto" | Brand select (matched brand preselected, or "Crear marca «…»"), "Margen %" and "Precio de venta" (one fills the other), "Necesita margen", "Posible duplicado"; a "Bajas" section with "Desactivar" / "Rechazar"; no system, machine or supplier code | 054 |
| Panel frame on desktop (fix 004) | The top bar scrolls away; the side bar sticks at the top | From 1024 px the top bar is fixed while scrolling and the side bar sits below it, filling the screen; phones unchanged | 055 |
| Propuestas — possible new products | "Precio", "Categoría sugerida" (system) and "Máquina sugerida" | Name, buy price, supplier, suggested brand, and a **margin %** field the admin fills in; "needs margin" until then; no supplier code | 005, 006, 010 |
| Inicio de sesión — mobile | The seal goes above the card | Below 900 px the seal is hidden; only the card shows | 025 |
| Panel navigation (side bar and tab bar) | Items "Agente" and "Máquinas y sistemas"; "Ver consulta de precios" | "Conexiones MCP" instead of "Agente"; "Marcas" instead of "Máquinas y sistemas"; "Ver catálogo público" | 005, 017 |
| Consulta de precios | Texts for the counter ("Confírmalo antes de cotizar", "avísale al administrador"); code, part number, machines, measurements, synonyms | Stays the **public catalog** with texts for any customer (Mario, 2026-12-08); name, brand and sell price only | 005, 010, 034 |
| Consulta de precios (spec 009) | Detail panel at the right (desktop) and expanding row (phone); thumbnail; "Actualizado el…"; chips by system; placeholder "Nombre, código o número de parte" | No detail panel or expanding row (the product page is the detail, spec 010); no thumbnail or date; brand chips with "Todas"; "Buscar pieza por nombre"; pages of 24 with "Ver más" | 037 |
| Ficha (spec 010) | Code, part number and "Copiar"; "Máquinas" and "Datos" cards; photo; "Actualizado el … Antes: …"; price 64 px; system badge | Brand badge, name and sell price (48 px, design system) only; "Buscar otra pieza" back to the previous search; "Esta pieza no está en el catálogo." for inactive or unknown parts | 039 |
| Panel frame (spec 022) | Avatar with the admin's initials, name and role; tabs Refacciones, Agente, Propuestas, Más | Avatar with the email's first letter and the email (no admin name); tabs are the built sections: Refacciones, Marcas, Bitácora, Más | 036 |
| Refacciones table (spec 022) | Columns Refacción, Sistema, Máquinas, Precio, Actualizado, Acciones | Columns Refacción (buy price and margin under the name), Marca, Precio, Actualizado, Acciones | 036 |
| Bitácora entries (spec 022) | One "antes cambió a después" line | One line per changed field (spec 004 CA-8) | 036 |
| Bitácora | Example "Compatible: L-100 → L-100, L-120" | No compatibility edits; buy price, margin and sell price changes are logged | 004, 005 |
| Bitácora | "Descargar CSV"; kinds Precio, Alta, Edición, Eliminación; origin "Nota de compra" / "A mano"; part codes; admin name | No CSV; kinds Precio, Alta, Edición, Desactivación, Reactivación; origin "Manual" or "Propuesta de Claude" with its origin text; no codes; admin email (spec 004) | 029 |

Not covered by any decision yet, to settle in the spec that builds the screen:

- ~~**Bitácora:** "Exportar CSV" is not in `funcionamiento.md`~~ — settled by decision 029: not built for now.
- ~~**Propuestas:** bulk button "Confirmar las de coincidencia alta (2)" (spec 014; batch approval is decided — decision 018 — but approving by match level is not). "Ver conversación" no longer applies (decision 017).~~ — settled by decision 051: not built (batch and row actions only).
- ~~**Acceso:** "Te quedan 2 intentos…" must not reveal whether an email exists~~ — settled by decision 022: counted by typed email, the same for any email.

## What the design simplifies and is not copied

- All data is sample data: parts, prices, counts ("248 piezas"), dates, the admin "Andrea Prueba" and her email and initials, the supplier "Distribuidora Prueba", the note file and the match percentages.
- Brands Celorio, Verdugo and Lenin and their models are examples; real brands come from the catalog.
- Lists are filled by small scripts in the browser; in the system, search, filters, pagination, match scores and prices come from the server.
- "Foto de la pieza" boxes: parts have no image (decision 010); not built.
- The agent screen shows a finished conversation; since decision 017 there is no agent screen (the conversation is in Claude Desktop).

## Copies

| Date | What changed | Affected specs | Decision |
| ---- | ------------ | -------------- | -------- |
| 2026-11-29 | First import: 9 screens (desktop + mobile) and `canvas.json` | 002, 004, 007–014 | 003 (reference); departures under 004, 005, 006 |
| 2026-12-04 | `/odd:diseno actualizar`: "Inicio de sesión" redesigned ("Sello pintado": painted seal, card with black border and yellow shadow, red brand tag, "Entrar al panel", show-password button, idle-session note, checkered strip); new `AccesoSello` boards (same variant); `canvas.json`. The other 16 boards are unchanged | 002 (in progress, adopted in its PR) | 023 |
| 2026-12-08 | `/odd:diseno actualizar`: the page **"Versión 2 (rotulado)"** replaces "Versión 1" as the reference. New look: Barlow / Barlow Condensed, black-and-yellow palette, 8/12 px radii, 1280 px content; panel with a black top bar, a side bar with the session on top and a bottom tab bar on phones; Refacciones as a table from 1024 px; Bitácora grouped by day; the public catalog renamed "Consulta de precios" with a detail panel; login title back to "¡Qué gusto verte!" and brand "Gutiérrez". Files `V2-*.dc.html`; v1 boards removed (git history keeps them). Design system v1 written from it | 002, 021, 004, 007, 008 (done: restyle in one new spec); 009, 010, 014 (to write: follow v2) | 034 |
