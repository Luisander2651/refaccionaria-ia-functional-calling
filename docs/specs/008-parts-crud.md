# Spec 008 — Parts in the panel: list, create, edit, prices, deactivate, audited

- **Status:** Done (PR #28, merged 2026-12-08)
- **Size:** L (catalog prices and the audit log are high-risk domains)
- **Branch:** `spec/008-parts-crud`
- **Depends on:** specs 004 (audit log), 006 (parts and price rules), 007 (brands), 021 (panel frame)
- **Approved by:** Mario Gutierrez, 2026-12-08

## Goal

The admin loads and maintains the catalog from the panel: lists parts, creates them, edits their name, brand and prices (also right in the list), and deactivates or reactivates them. Every price comes from the rules of spec 006; every change writes its audit entry in the same D1 batch as the change (A-4, S-12). Parts are never deleted: every part has audit history from its creation (`funcionamiento.md` §5, decision 019).

## References

- `funcionamiento.md` §5 (parts CRUD, buy price + margin or sell price, audited edits, deactivate and reactivate).
- Decisions 004, 006, 010, 011, 012 (prices), 019 (`active`, no deletion), 029 (audit log), 030 (brands), 031 (limits).
- `seguridad.md` S-01, S-08, S-12; `arquitectura.md` A-4.
- Design: screens "Refacciones" (`diseno/prototipo/Refacciones.dc.html`) and "Editar refacción" (`diseno/prototipo/RefaccionForm.dc.html`). Departures in Screens.
- Mario, 2026-12-08: the quick price edit in the list is in.

## Architecture

- **Touches:** API routes (`routes/parts.ts` under `adminRoutes`), services (`services/parts.ts`), data access (`db/parts.ts`; `db/audit.ts` gains a guarded insert), contracts (`shared/parts.ts`, `shared/money.ts`), web app (two screens, nav link).
- **A-4 made strict:** a change and its audit entry go in one `db.batch`. The update is conditional on the part not having changed since the admin loaded it (`updated_at`), and the audit insert is conditional on the update having happened (`INSERT … SELECT … WHERE EXISTS` the part with the new `updated_at`), so a stale edit writes neither. Built with Drizzle and its `sql` tag; values bound.
- No new component or integration. Respects A-1 to A-7.

## Scope

- Admin routes for parts (below), with the price rules of spec 006 and the audit log of spec 004.
- Screens "Refacciones" (list, filters, quick price edit, deactivate/reactivate) and "Nueva refacción" / "Editar refacción" (form with live price preview and the last changes from the audit log).
- `shared/money.ts`: parse and format pesos and percentages for the forms.

## Out of scope

- Deleting parts (never: decision 019, `funcionamiento.md` §5).
- The proposals banner ("Tienes 7 propuestas…") and anything about proposals: specs 014 and 019.
- The public catalog and product page ("Ver ficha pública"): specs 009 and 010; the link is left out until then.
- Codes, part numbers, systems, part types, synonyms, measurements, compatible machines, photos (decision 010).
- Bulk edits (several parts at once): proposals (spec 019) do that.

## Data

No new table or migration. `parts` (spec 006) and `audit_log` (spec 004) as they are.

## API

All under `/api/admin/parts`, behind `requireAdmin` (S-01), the Origin check on mutating requests (S-04) and the rate limit (spec 003). Contracts in `shared/parts.ts`. Every mutating body carries `expectedUpdatedAt` (the `updatedAt` the admin saw).

| Method | Route | Receives | Returns | Errors |
| ------ | ----- | -------- | ------- | ------ |
| GET | `/` | query: `q?` (name contains, ≤ 100), `brandId?`, `status?` (`active` default · `inactive` · `all`), `sort?` (`recent` default · `name`), `page?` (1-based) | 200 `{ parts: AdminPart[] (with updatedAt), total, page, pages }`, 25 per page | 400 |
| GET | `/:id` | — | 200 `{ part: AdminPart, history: AuditEntry[] }` (its last 5 audit entries) | 404 |
| POST | `/` | `{ name, brandId, buyCents, marginBp? , sellCents? }` (margin **or** sell) | 201 `{ part }` | 400 (with the price reason), 404 brand |
| PATCH | `/:id` | `{ expectedUpdatedAt, name?, brandId?, price?: { buyCents, marginBp? , sellCents? } }` (at least one field) | 200 `{ part }` | 400, 404, 409 `stale` |
| POST | `/:id/deactivate` and `/:id/reactivate` | `{ expectedUpdatedAt }` | 200 `{ part }` | 404, 409 `stale`, 409 `already` |

## Screens

**"Refacciones"** (`/admin/refacciones`, first link of the side navigation):
- Title **"Refacciones"**, line **"N refacciones activas en el catálogo."**, button **"Agregar refacción"**.
- Filters: **Buscar** (name), **Marca** (Todas · each brand), **Estado** (Activas · Desactivadas · Todas), **Ordenar** (Actualizado recientemente · Nombre A–Z). Pages: **"Mostrando 1–25 de N"**, **"Página X de Y"**, Anterior / Siguiente.
- Each row: name, brand, **buy price**, **margin**, **sell price** (bold), "Act. 21 nov", a **"Desactivada"** tag when inactive; buttons **"Editar precio"**, **"Editar"**, **"Desactivar"** / **"Reactivar"** (`aria-label` with the part name).
- **Quick price edit** (design "Editando precio"): the row opens a box **"Editando precio"** with the part name, **"Precio actual $X. El cambio queda en la bitácora."**, fields **Precio de compra**, **Margen (%)** and **Precio de venta**: the last one of margin and sell typed wins and the other is calculated live (decision 012), with the result shown before saving; **"Cancelar"** and **"Guardar precio"**.
- Deactivate asks in the row: **"¿Desactivar «name»? Sale del catálogo público; puedes reactivarla después."** with **"Sí, desactivar"** / **"Cancelar"**. Reactivate doesn't ask.

**"Nueva refacción" / "Editar refacción"** (`/admin/refacciones/nueva`, `/admin/refacciones/:id`):
- Fields: **Nombre**, **Marca** (select; link **"Administrar marcas"** to `/admin/marcas`), **Precio de compra (MXN)**, **Margen (%)**, **Precio de venta (MXN)** with the same live calculation, and the note **"El precio de venta se redondea hacia arriba al siguiente múltiplo de $5 cuando lo calcula el margen."**
- Editing: the state (**"Visible en el catálogo público."** / **"Desactivada: no aparece en el catálogo público."**), **"Últimos cambios"** (its last 5 audit entries, formatted as in the Bitácora), **"Desactivar refacción"** / **"Reactivar refacción"**, **"Cancelar"** and **"Guardar cambios"**.
- Messages: a price refused by the rules shows its reason in Spanish (for example **"El precio de venta no puede ser menor que el de compra."**); **"Alguien más cambió esta refacción mientras la editabas. Recarga para ver la versión actual."** on `stale`; **"No se pudo guardar. Intenta de nuevo."** otherwise. All text rendered as text; no inline styles.

**Departures from the design** (decision 032): no codes, part numbers, systems, part types, synonyms, measurements, machines or photo (decision 010); a single "Precio vigente" becomes buy price + margin or sell price (decisions 004, 012); "Eliminar" becomes "Desactivar"/"Reactivar" (decision 019); no "Sistema" filter, an "Estado" filter added; no proposals banner and no "Ver ficha pública" yet.

## Rules the server validates

| Rule | Answer |
| ---- | ------ |
| Name 1–200 characters after tidying (spec 006 `PartName`) | 400 `invalid_request` |
| Brand id unknown | 404 `brand_not_found` |
| Price: buy price and exactly one of margin or sell; through `priceFromInput` (spec 006) | 400 `invalid_price` with the reason (`sell_below_buy`, `buy_out_of_range`, `margin_out_of_range`, `margin_or_sell_required`, …) |
| `expectedUpdatedAt` is not the part's current `updated_at` | 409 `stale`; nothing written, no audit entry |
| Deactivating an inactive part, or reactivating an active one | 409 `already` |
| A PATCH with nothing that changes (same name, brand and price) | 200 with the part, nothing written, no audit entry |
| The client never sends a computed price the server trusts: the server recalculates from buy + margin or buy + sell | — |

Audit entries per change (spec 004 kinds): create → `create` (name, brand, prices); name or brand changed → `edit` (only the changed keys); price changed → `price` (buy, margin, sell); deactivate / reactivate → `deactivate` / `reactivate`. A PATCH that changes name and price writes two entries in the same batch. `origin` is `manual`, the admin is the session's.

## Security

| Threat | What is required here | Criterion |
| ------ | --------------------- | --------- |
| S-01 | Every part route needs an admin session | CA-1 |
| S-08 | Prices only from the spec 006 rules; computed values from the client are ignored | CA-3, CA-4 |
| S-12 | One audit entry per change, in the same batch; none on stale, refused or no-op requests | CA-5, CA-6 |
| S-04 | Mutating routes behind the Origin check | CA-1 |
| S-07 | Names rendered as text (they will also come from proposals) | CA-10 |

## Acceptance criteria

- **CA-1: Admin only.** Every route answers 401 without a session; mutating ones answer 403 with another Origin.
- **CA-2: List.** Filters by name (contains, case-insensitive, `%`/`_` literal), brand and status (default active), sorts by recent or name, 25 per page with `total` and `pages`; buy price, margin and sell price come in the admin answer.
- **CA-3: Create.** With buy + margin the sell price is calculated (rounded up to $5); with buy + sell the margin is derived and the sell kept; both or neither, or a sell below the buy, answer 400 `invalid_price` with the reason; an unknown brand answers 404. The part starts active.
- **CA-4: Edit.** Name, brand and price can change separately or together; a sell price sent along with a margin is not trusted (400 `margin_or_sell_required`); a no-op answers 200 and writes nothing.
- **CA-5: Audit.** Create, edit, price change, deactivate and reactivate each write exactly the entries listed above, in the same batch, with old and new values, `manual` origin and the session's admin; a request refused for any reason writes none.
- **CA-6: Stale edits.** With an old `expectedUpdatedAt`, PATCH, deactivate and reactivate answer 409 `stale` and write neither the change nor an audit entry, even when two requests race.
- **CA-7: Deactivate and reactivate.** They flip `active` and answer 409 `already` when it is already in that state; there is no route that deletes a part.
- **CA-8: Detail.** `GET /:id` returns the part and its last 5 audit entries, newest first.
- **CA-9: Money input.** `shared/money.ts` parses "1,237.50", "1237.5" and "$1237" to 123,750 cents and "35.5" or "35.5 %" to 3550; it refuses more than two decimals, negatives and text; formats back as "$1,237.50" and "35.5 %".
- **CA-10: List screen.** Texts, filters, rows with the three prices and the "Desactivada" tag, pagination, quick price edit with live calculation and "Guardar precio", in-row deactivate confirmation; texts escaped; no inline styles.
- **CA-11: Form screen.** New and edit, brand select, live calculation, state line, "Últimos cambios", deactivate/reactivate, the messages above; `/admin/refacciones*` without a session goes to the login; "Refacciones" is the first nav link, with `aria-current`.
- **CA-12: Manual check.** In `bun run dev`: create a part with margin and another with sell price, quick-edit a price, rename, change brand, deactivate and reactivate, and see each change in the Bitácora; 390 px and 1440 px.

## Tests

| Criterion | Test |
| --------- | ---- |
| CA-1 | `src/worker/routes/parts.test.ts` |
| CA-2 | `src/worker/routes/parts.test.ts` |
| CA-3, CA-4 | `src/worker/routes/parts.test.ts` + `src/worker/services/parts.test.ts` |
| CA-5 | `src/worker/services/parts.test.ts` (counts and contents of `audit_log` after each operation and after each refusal) |
| CA-6 | `src/worker/services/parts.test.ts` (old stamp; two concurrent PATCHes: one 200, one 409, one audit entry) |
| CA-7, CA-8 | `src/worker/routes/parts.test.ts` |
| CA-9 | `shared/money.test.ts` |
| CA-10 | `src/web/admin/Refacciones.test.tsx` + `src/web/api/parts.test.ts` |
| CA-11 | `src/web/admin/RefaccionForm.test.tsx` + `AdminHome.test.tsx` |
| CA-12 | **Manual** — done 2026-12-08 in `bun run dev` (Chrome, 1440 px): every step and its Bitácora entry; 390 px checked with a static render of the same markup and CSS |

## Task plan

| Task | Files | Criteria | Risk | Done by | Depends on |
| ---- | ----- | -------- | ---- | ------- | ---------- |
| T1 | `shared/parts.ts` (bodies, answers), `shared/money.ts` + test | CA-9 | High (contracts) | Main session | — |
| T2 | `db/parts.ts`, `db/audit.ts` (guarded insert), `services/parts.ts`, `routes/parts.ts`, tests | CA-1 to CA-8 | High (prices, audit) | Main session | T1 |
| T3 | `api/parts.ts`, `admin/Refacciones.tsx`, `admin/RefaccionForm.tsx`, `AdminHome.tsx` (nav), `App.tsx`, `admin.css`, tests | CA-10, CA-11 | Medium | `odd:implementador` in a worktree, in parallel with T2 | T1 |
| T4 | `diseno/LEEME.md`, `seguridad.md`, `progreso.md`, manual check | CA-12 | Low | Main session | T2, T3 |

## Open questions that affect it

- None in the index.

## Implementation notes

<!-- When done: what changed from the plan and why, what each agent did, what was corrected in review and what was left untested. -->

- **T1 (contracts) and T2 (services, guarded audit, routes):** main session. T2 added `insertAuditEntryIfPartStamp` (Drizzle `insert().select()` from `parts` guarded by `updated_at`) and runs the audit inserts before the guarded update in one D1 batch (decision 032); the race test proves two concurrent PATCHes give one `ok`, one `stale` and one audit entry.
- **T3 (screens):** agent `odd:implementador` in a worktree. Choices it made, kept after review:
  - after creating a part the admin goes back to the list (not to the new part's page);
  - "Desactivar refacción" in the form also asks for confirmation (the spec only asked in the list);
  - on `stale` the list shows the notice and reloads; the form shows the notice ("Recarga para ver la versión actual") but does not reload, so the admin's typing is not lost;
  - singular count line ("1 refacción activa en el catálogo.");
  - its Spanish messages ("El margen debe estar entre 0 % y 1000 %.", "Escribe el margen o el precio de venta, pero no los dos.", "Quedará en $X de venta, con margen de Y %.").
- **Corrected in review:** Biome template literals in `shared/money.ts`; `PartRow` inferred from the query (db rules); `.match(` instead of `.exec(` (architecture test).
- **Design rework (fix 002):** Mario found the panel drifting from the design. After fix 002 (shared `panel-*` pieces) was merged, both screens moved onto them: filters in a card; one list card with the bar "Mostrando a–b de N · Página p de M", ruled rows and the pager at its foot; brand as a badge, sell price large with "Act. …" under it, buy price and margin on the sub-line; 44 px icon buttons (tag = edit price, pencil = edit, eye with a slash = deactivate, turning arrow = reactivate — the design's trash icon would say "delete", and parts are only deactivated, decision 019); while its price is edited the row turns yellow and becomes the form. The form got the breadcrumb "← Refacciones", the "Datos generales" and "Precio" cards (with "Últimos cambios" inside Precio) and an action bar at the end (deactivate or reactivate at the left, Cancelar and Guardar cambios at the right). Checked with a static render at 1440 px and 390 px.
- **Architecture:** respects A-1 to A-4 (routes call services, services call `db/`, contracts only in `shared/`, audit statements returned to the caller's batch).
- **CA-12 (by hand, 2026-12-08, `bun run dev`, Chrome 1440 px):** created "Engrane de 32 dientes" with $600 + 30 % (preview and list: $780); created "Banda de lona, 3 m" with $1,700 and sell $2,380 (margin derived: 40 %); quick-edited the Engrane to 45 % ($870); renamed it and moved it to a new brand "Celorio"; deactivated it from the list (in-row confirmation; it left the active list) and reactivated it from "Desactivadas". The Bitácora showed the six entries in order with the right kinds, values and origin. 390 px was checked with the static render (Chrome would not narrow the window).
- **Note for the hand check:** `bun run dev` builds the assets once at start (`vite build && wrangler dev`); after changing a screen, run `bun run build` (or restart) to see it.
- **Security (`/odd:seguridad`):** no findings. S-01: `partRoutes` mounted under `adminRoutes` (`requireAdmin`), CA-1 tests; S-04: Origin check on mutating routes, CA-1; S-08: prices only from `priceFromInput` (`shared/pricing.ts`), client-computed values ignored, CA-3/CA-4; S-12: audit inserts guarded by `updated_at` and placed before the guarded update in one batch, race test, CA-5/CA-6; S-07: names rendered as text, CA-10; S-13: no public route touched (the admin answer carries buy price and margin; the public schema strips them, spec 006). `bun audit`: only the known dev-only esbuild advisory (Pending, Low).

### Consumption

<!-- The table is written automatically by odd's hooks on the spec branch. Below, by hand: -->

- **Parallel tasks:** none (T3 started after T2 was merged into the branch).
- **Main-session corrections to delegated work:** Biome template literals; design rework after fix 002.
- **Rework rounds:** 1 (screens moved onto the design pieces).

### Consumo

<!-- odd-consumo:rama:spec/008-parts-crud -->
Rama `spec/008-parts-crud` en este equipo (plugin odd 0.2.0). Lo actualizan solos los hooks de odd al terminar cada respuesta.

| Quién | Modelo | Respuestas | Entrada (sin caché + escritura) | Lectura de caché | Salida | Minutos activos | Costo estimado (USD) |
| ----- | ------ | ---------- | ------------------------------- | ---------------- | ------ | --------------- | -------------------- |
| Sesión principal | claude-opus-5-5 | 109 | 243,468 | 32,993,551 | 91,429 | 44 | $9.64 |
| odd:implementador: Spec 008 T3: parts screens | claude-sonnet-5-5 | 32 | 106,778 | 2,508,542 | 47,443 | 6 | $0.99 |
| **Total** | claude-opus-5-5 | 109 | 243,468 | 32,993,551 | 91,429 |  | $9.64 |
| **Total** | claude-sonnet-5-5 | 32 | 106,778 | 2,508,542 | 47,443 |  | $0.99 |

**Costo estimado total:** $10.64 (precios del 2026-12-02 de `.claude/odd-precios.json`).
<!-- odd-datos:{"tipo":"rama","rama":"spec/008-parts-crud","carril":null,"version":"0.2.0","desde":"2026-12-08T20:12:34.158Z","respuestas":141,"entrada":292,"escrituraCache":349954,"lecturaCache":35502093,"salida":138872,"minutos":44,"costo":10.6365994,"porModelo":{"claude-opus-5-5":{"respuestas":109,"entrada":228,"escrituraCache":243240,"lecturaCache":32993551,"salida":91429},"claude-sonnet-5-5":{"respuestas":32,"entrada":64,"escrituraCache":106714,"lecturaCache":2508542,"salida":47443}}} -->
<!-- /odd-consumo:rama:spec/008-parts-crud -->
