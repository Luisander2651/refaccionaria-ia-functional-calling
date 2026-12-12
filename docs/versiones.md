# Versions

What each released version brings, in the words of whoever uses the system. Most recent on top. Written by the `odd:publicar` skill.

Format:

```markdown
## X.Y.Z — YYYY-MM-DD

### New
- … (spec NNN)

### Fixed
- … (fix NNN)
```

## 0.9.2 — 2026-12-12

### Fixed
- Panel on the computer: the black top bar stays at the top while scrolling, so the side menu always reaches the bottom of the screen; on phones nothing changes (fix 004, decision 055).

## 0.9.1 — 2026-12-12

### Fixed
- "Propuestas por revisar": the headings "Productos nuevos" and "Bajas" no longer sit against the card's left edge, and price changes now have their own heading, "Cambios de precio"; every heading shows how many rows it has (fix 003).

## 0.9.0 — 2026-12-12

Claude can now propose new products and removals, and you review them in the panel next to the price changes.

### New
- **New products from Claude** (`proponer_alta`): name, buy price and brand, from a supplier's note. No margin: you set it when approving. An unknown brand is kept as text; a name that already exists comes back as a possible duplicate (spec 027, decisions 049, 053).
- **Removals from Claude** (`proponer_baja`): deactivating active parts; nothing is deactivated until you approve (spec 027).
- **Review in the panel** ("Propuestas"): new products (pick or create the brand, type the margin or the sell price, "Crear producto"; "Posible duplicado" warns about similar parts) and removals ("Desactivar"). A batch confirms everything that is ready; new products without a margin stay pending. Every change goes to the Bitácora as "Propuesta de Claude" (spec 029, decision 054).
- `listar_propuestas` filters by kind; the 1,000-in-24-hours limit counts every kind; the pending count covers every kind.

### Changed
- "Refacciones" shows the label "Buscar" above the search field, like the other filters; text from Claude starts with a capital letter in Propuestas and the Bitácora (spec 028, decision 052).

## 0.8.0 — 2026-12-12

Claude's price proposals can now be confirmed or rejected in the panel.

### New
- **Propuestas por revisar** (panel, "Propuestas"): Claude's price proposals grouped by batch, with the origin, the reason, and buy price, margin and sell price before and after. Confirm or reject each row or the whole batch; before confirming you can type another sell price and the margin is recalculated. If the part changed since the proposal, it is marked "Desactualizada" and its prices are recalculated from the current ones. Proposals of inactive parts can only be rejected. Every confirmed change is in the Bitácora as "Propuesta de Claude" (spec 014, decision 051).
- The side navigation shows how many proposals are waiting, and "Refacciones" says "Tienes N propuestas por revisar." On phones, "Propuestas" is under "Más".

## 0.7.0 — 2026-12-12

Claude Desktop can now propose price changes. Nothing changes in the catalog until you approve it; approving in the panel comes in a next version.

### New
- **Propose price changes from Claude** (`proponer_cambio_precio`): for one part or a batch of up to 200, from an order ("raise brand X rollers 10%") or a supplier's note. Each line says which price changes (buy or sell) and by what percentage or to what value; the server does the arithmetic (sell price rounded up to $5). If one line is wrong, nothing is saved and Claude says which line to fix. Inactive parts are refused. A new proposal replaces the pending one of the same part. At most 1,000 proposals in 24 hours (spec 019, decision 050).
- **List proposals from Claude** (`listar_propuestas`), by state, batch or part; the part detail now shows its pending proposals (spec 019).

## 0.6.0 — 2026-12-12

Claude Desktop can now look up parts in the catalog: ask it in a new chat, for example "busca el rodillo superior".

### New
- **Search parts from Claude Desktop** (`buscar_refaccion`): by name and/or brand, as they come in a supplier's note. Abbreviations ("rod. sup."), spelling mistakes ("rodiyo") and extra words are fine. Each result shows buy price, margin, sell price, whether the part is active, and how sure the match is (from 0 to 1; below 0.8, check it's the right part). Inactive parts are included and marked (spec 018, decision 047).
- **Part detail from Claude Desktop** (`obtener_detalle`): one part with its prices, margin, whether it's active and when it was last updated (spec 018).
- Both tools only read: nothing in the catalog changes. Proposing price changes, new products and removals comes in the next version.

## 0.5.0 — 2026-12-11

The panel now shows where Claude Desktop is connected and can cut any connection, and after logging in you go straight to the parts list.

### New
- **Conexiones MCP:** a new panel section lists your Claude Desktop connections (client name, where the access is sent and the date connected). "Desconectar" asks to confirm and then ends that connection at once: Claude loses access and can't renew it. On phones it is under "Más" (spec 025).
- Resetting an admin's password with `scripts/create-admin.ts` also ends every Claude Desktop connection made before the reset; connect again afterwards. The connection made with 0.4.0 keeps working until the next reset (decision 045).
- The panel opens on **Refacciones**: after logging in, from the panel logo and from `/admin` (spec 026, decision 046).

## 0.4.0 — 2026-12-11

Claude Desktop can now connect to the panel with the admin's email and password. It has no tools yet: searching parts and proposing changes come in the next versions.

### New
- **Conectar Claude Desktop:** in Claude Desktop, add the custom connector `https://<site>/mcp`. Claude opens our page "Conectar Claude Desktop": log in with the panel's email and password, check where the access is sent, and press "Permitir" (or "Cancelar"). The connection renews itself every hour and expires after 30 days without use. Steps in `docs/mcp-instalacion.md` (spec 017).
- Only Claude can connect: a connection request from any other site is refused before the "Permitir" button appears (decision 044).
- Limits so the connection can't be abused: 60 requests a minute per connection, and 10 a minute per address for the connection pages (decisions 043 and 041: approximate).
- To disconnect for now: remove the connector in Claude Desktop; on the server, `docs/mcp-instalacion.md` explains it. A "Conexiones MCP" screen comes in spec 025.
## 0.3.0 — 2026-12-09

The panel can now manage brands and parts with their prices, every change is recorded, and anyone can search the public catalog and open each part's page. New look for the whole site.

### New
- **Bitácora:** every change to a part (create, edit, price, deactivate, reactivate) is recorded with who, when, the old and the new value; it can't be edited or deleted. Screen "Bitácora" in the panel, grouped by day, with filters (spec 004).
- **Marcas:** brands are the categories of the parts. The panel lists them with how many parts each has, creates and renames them, and deletes them only when they have no parts; "Lenín" and "lenin" are the same brand (specs 005 and 007).
- **Refacciones:** each part has a name, a brand, a buy price, a margin and a sell price. The admin types the buy price and the margin (the sell price is calculated and rounded up to the next $5) or the sell price (the margin is calculated). Quick price edit in the list, a full form, and deactivate / reactivate instead of deleting; all of it in the Bitácora (specs 006 and 008).
- **New look** for the login and the panel: black and yellow, condensed letters, big prices; side menu on a computer and buttons at the bottom on a phone; the store name is "Gutiérrez" (spec 022).
- **Public catalog** at the home page, "Consulta de precios": search by name without worrying about accents or word order, filter by brand, 24 parts at a time with "Ver más". Only active parts, with name, brand and sell price; the buy price and the margin are never public (spec 009).
- **Part page** at `/pieza/…`: brand, name and sell price, linked from each result and easy to share; a deactivated part says it isn't in the catalog (spec 010).
- The public catalog answers from memory and only reads the database again when something changes in the panel, and allows 30 searches per minute from the same place, so nobody can use up the free plan's daily database reads (specs 023 and 024).

### Fixed
- The panel screens didn't follow the approved design (lists, filters, buttons, header); they now use the design's pieces (fix 002).
## 0.2.1 — 2026-12-08

### Fixed
- Logging in to the panel took more server time than the free plan allows; it now fits. The admin keeps the same password: it is updated automatically at the next login (fix 001).

## 0.2.0 — 2026-12-08

The admin can log in to the panel. Requests are limited so nobody can overload the site from one place.

### New
- Panel login at `/admin/login` with the "Sello pintado" design: email and password, show/hide password, remaining attempts after a wrong password, and a 15-minute lockout after 5 failures for the same email and place (spec 002).
- Sessions last up to 8 hours, or 1 hour without use; "Cerrar sesión" closes them. Admins are created and their passwords reset from the console; there is no sign-up (spec 002).
- The panel has a side menu with "Ver catálogo público", the admin's email and "Cerrar sesión"; the top bar shows only the store name. On a phone the login shows only the form (spec 021).
- Request limits: 10 login attempts per minute and 120 requests per minute from the same place; over the limit the site asks to wait a minute (spec 003).
- Internal: the database is accessed through Drizzle, with migrations generated from the schema; nothing changes for whoever uses the system (spec 020).

## 0.1.0 — 2026-12-04

First release. It sets up the base; there are no screens for customers or for the admin yet.

### New
- The site is online at `https://refacciones-tortilleras.luisander.workers.dev`. For now it answers an empty home page and the health check `/api/health` (spec 001).
- Every page and response carries the security headers, including forcing HTTPS (HSTS) (specs 001 and 016).
- Every change is checked automatically before it can be merged: tests, types, format and three security scanners; `main` only accepts changes with those checks green (spec 015).
- Publishing is done by creating a version tag and approving it on GitHub; before touching the database, each release saves a point to go back to for 7 days (spec 016).
