# Spec 007 — Brand screen

- **Status:** Done (PR #26, merged 2026-12-08; 390 px and 1440 px checked by Mario in DevTools)
- **Size:** M (one screen and its routes over the brand service of spec 005; behind the existing `requireAdmin`)
- **Branch:** `spec/007-brand-screen`
- **Depends on:** specs 002 (session), 005 (brands), 006 (parts, for the "can't delete with parts" rule), 021 (panel frame)
- **Approved by:** Mario Gutierrez, 2026-12-08

## Goal

The admin lists, creates, renames and deletes brands from the panel ("Marcas"), so the catalog can be loaded with spec 008. A brand with parts can't be deleted (`funcionamiento.md` §5); two names that differ only in capitals, accents or spaces are the same brand (decision 030).

**Architecture:** API routes (`src/worker/routes/brands.ts` under `adminRoutes`), services (`services/brands.ts` gains `listBrandsWithCounts` and `deleteBrand`), data access (`db/brands.ts`), contracts (`shared/brands.ts`), web app (screen, nav link). No new component. Respects A-1 to A-7.

**Design:** screen "Categorías y máquinas" → "Marcas" (`diseno/prototipo/Catalogos.dc.html`, brand tab; decision 005). Departures, already covered by decision 005: no systems, part types or models, so no tabs and no "N modelos"; the page title is "Marcas".

## Out of scope

- Parts (spec 008); the public brand list for the catalog filter (spec 009).
- Auditing brand changes: the audit log records part changes only (decision 029).
- Merging two brands, or moving a brand's parts to another before deleting.

## Acceptance criteria

- **CA-1: Routes, admin only.** `GET /api/admin/brands` (brands with their part count, ordered as spec 005), `POST /api/admin/brands` `{ name }`, `PATCH /api/admin/brands/:id` `{ name }`, `DELETE /api/admin/brands/:id`. Without a session each answers 401; the mutating ones also need the same Origin (spec 002's check) and are rate limited (spec 003).
- **CA-2: Create and rename answers.** 201 / 200 with `{ id, name }`; 400 `invalid_request` for an empty name, one over 60 characters or a body out of the contract; 409 `{ error: 'duplicate', brand: { id, name } }` when the key exists (decision 030); 404 `not_found` for an unknown or malformed id.
- **CA-3: Delete.** 204 when the brand has no parts; 409 `{ error: 'brand_in_use', parts: N }` when it has any (counted at that moment; if a part is added in between, D1's foreign key refuses the delete and the answer is the same 409); 404 for an unknown id.
- **CA-4: Screen.** `/admin/marcas` in the panel frame: title **"Marcas"**, line **"Cada refacción pertenece a una marca; la marca también es su categoría en el catálogo."**, a **"Nueva marca"** field with **"Agregar"**, and one row per brand with its name, **"N refacciones"** ("1 refacción" in singular), **"Editar"** and **"Eliminar"** (with `aria-label` "Editar Celorio" / "Eliminar Celorio", as in the design). Empty list: **"Todavía no hay marcas. Agrega la primera arriba."**
- **CA-5: Screen actions and messages.** Editar turns the row into a field with **"Guardar"** and **"Cancelar"**. Eliminar asks in the row **"¿Eliminar la marca Celorio?"** with **"Sí, eliminar"** and **"Cancelar"** (no browser dialog); a brand with parts shows **"No se puede eliminar: tiene N refacciones."** instead of the button. Messages: duplicate → **"Ya existe la marca «Lenin»."**; invalid → **"Escribe un nombre de 1 a 60 caracteres."**; any other failure → **"No se pudo guardar. Intenta de nuevo."** Names are rendered as text; no inline styles.
- **CA-6: Navigation.** The side navigation has **"Marcas"** before "Bitácora", with `aria-current="page"` on its page; `/admin/marcas` without a session goes to the login. Manual check in `bun run dev`: the flow above, 390 px and 1440 px, focus outline.

## Tests

| Criterion | Test |
| --------- | ---- |
| CA-1 | `src/worker/routes/brands.test.ts` (401 on every method without a session; 403 on a mutating one with another Origin) |
| CA-2 | `src/worker/routes/brands.test.ts` |
| CA-3 | `src/worker/routes/brands.test.ts` + `src/worker/services/brands.test.ts` (delete with and without parts; FK refusal mapped to `brand_in_use`) |
| CA-4 | `src/web/admin/Marcas.test.tsx` |
| CA-5 | `src/web/admin/Marcas.test.tsx` + `src/web/api/brands.test.ts` (every answer of the client) |
| CA-6 | `src/web/admin/AdminHome.test.tsx` + **manual** |

## Notes

- **Security:** new mutating panel routes. They sit under `adminRoutes` (S-01), behind the Origin check (S-04/CSRF, spec 002) and the rate limit (spec 003); bodies and ids validated with zod; names are data, rendered as text (S-07 for names that will come from Claude). `odd:seguridad` runs before the PR.
- **Not delegated:** small spec; the routes are the risky half and the screen reuses the patterns of spec 004.

## Implementation notes

- **Server:** `shared/brands.ts` gains `BrandWithCount`, `BrandList`, `BrandBody` (strict), `BrandDuplicate`, `BrandInUse`. `db/brands.ts`: `listBrandRowsWithCounts` (left join and count), `countPartsOfBrand`, `deleteBrandRow`, `isForeignKeyError`. `services/brands.ts`: `listBrandsWithCounts`, `deleteBrand` (count first; a foreign-key refusal in a race is still `in_use`). `routes/brands.ts` mounted under `adminRoutes`; a malformed id answers 404 before touching D1.
- **Web:** `api/brands.ts` (every answer validated), `admin/Marcas.tsx` (pure `MarcasView` + page), nav link "Marcas" before "Bitácora", route `/admin/marcas`, CSS reusing the Bitácora field, alert and empty styles. Delete confirmation in the row, no browser dialog.
- **Test helper:** `src/worker/testing/session.ts` (`adminSession`, `insertTestPart`) for route tests.
- **Fixed during the manual check:** the "Ya existe la marca…" message stayed on screen after starting another action (it even named the old spelling after a rename); it now clears when the name field changes or another row action starts.
- **Checked by hand in `wrangler dev`:** create "Lenín"; "LENIN" refused with the duplicate message; rename to "Lenin Industrial"; with one local sample part, the row shows "No se puede eliminar: tiene 1 refacción." and the API answers 409 `brand_in_use`; create "Temporal", "Eliminar" asks "¿Eliminar la marca Temporal?", "Sí, eliminar" removes it. Local data left: brand "Lenin Industrial" with the part "Rodillo de prueba".
- **Checked by Mario in DevTools (2026-12-08):** 390 px and 1440 px look right.
- **Architecture:** respects A-1 to A-7.
- **Security:** `/odd:seguridad` on the diff: no findings. Routes behind `requireAdmin`, the Origin check and the rate limit; bodies strict with zod; ids checked as UUIDs; the delete is guarded twice (count and foreign key); names rendered as text. `bun audit`: only the known esbuild advisory.

### Consumption

<!-- Written automatically by odd's hooks on the spec branch. -->

### Consumo

<!-- odd-consumo:rama:spec/007-brand-screen -->
Rama `spec/007-brand-screen` en este equipo (plugin odd 0.2.0). Lo actualizan solos los hooks de odd al terminar cada respuesta.

| Quién | Modelo | Respuestas | Entrada (sin caché + escritura) | Lectura de caché | Salida | Minutos activos | Costo estimado (USD) |
| ----- | ------ | ---------- | ------------------------------- | ---------------- | ------ | --------------- | -------------------- |
| Sesión principal | claude-opus-5-5 | 42 | 52,175 | 21,415,802 | 39,290 | 18 | $5.33 |
| **Total** | claude-opus-5-5 | 42 | 52,175 | 21,415,802 | 39,290 |  | $5.33 |

**Costo estimado total:** $5.33 (precios del 2026-12-02 de `.claude/odd-precios.json`).
<!-- odd-datos:{"tipo":"rama","rama":"spec/007-brand-screen","carril":null,"version":"0.2.0","desde":"2026-12-08T19:03:28.505Z","respuestas":42,"entrada":92,"escrituraCache":52083,"lecturaCache":21415802,"salida":39290,"minutos":18,"costo":5.329743400000001,"porModelo":{"claude-opus-5-5":{"respuestas":42,"entrada":92,"escrituraCache":52083,"lecturaCache":21415802,"salida":39290}}} -->
<!-- /odd-consumo:rama:spec/007-brand-screen -->
