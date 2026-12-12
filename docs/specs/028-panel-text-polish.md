# Spec 028 — Visible "Buscar" label and capitalized Claude text in the panel

- **Status:** Done (PR #59, 2026-12-12; released in 0.9.0)
- **Size:** M
- **Branch:** `spec/028-panel-text-polish`
- **Approved by:** Mario Gutierrez, 2026-12-12 (in chat, after seeing 0.8.0 in production; decision 052)

## Goal

In "Refacciones", the search field shows its label "Buscar" above it like the "Marca", "Estado" and "Ordenar" filters, so the row of filters lines up. Text that Claude writes (a batch's origin, a proposal's reason, the origin text in the Bitácora) is shown with its first letter in capitals ("orden del admin en el chat" → "Orden del admin en el chat"). Decision 052.

**Architecture:** no changes (web only).

**Design:** "Refacciones" (`V2-Refacciones.dc.html`) has the search label hidden; showing it is a design change (decision 052). Design system v1: field with visible label (the same `panel-field` as the other filters). "Propuestas por revisar" and "Bitácora": presentation of text only.

## Out of scope

- The public catalog's search ("Buscar pieza por nombre"): it is the page's only field and its hidden label matches its design.
- Changing what is stored: Claude's text is kept as sent (data); only its display capitalizes the first letter.
- Other capitalization (the rest of the text, part names typed by the admin).

## Acceptance criteria

- **CA-1:** "Refacciones" renders a visible label "Buscar" for the search field (not `sr-only`), in the same `panel-field` structure as the other filters.
- **CA-2:** A shared helper turns the first letter of a text to capitals and leaves the rest unchanged ("orden del admin" → "Orden del admin"; "  ñandú" → "  Ñandú"; "" → ""; "123 piezas" unchanged).
- **CA-3:** "Propuestas por revisar" shows a batch's origin and a proposal's reason through that helper; HTML in them is still shown as text.
- **CA-4:** "Bitácora" shows an entry's origin text through that helper.

## Tests

| Criterion | Test |
| --------- | ---- |
| CA-1 | `src/web/admin/Refacciones.test.tsx` |
| CA-2 | `src/web/format.test.ts` |
| CA-3 | `src/web/admin/Propuestas.test.tsx` |
| CA-4 | `src/web/admin/Bitacora.test.tsx` |

## Implementation notes

- As planned. `capitalizeFirst` (`src/web/format.ts`) capitalizes the first letter only when nothing but spaces comes before it, with the Spanish locale (`ñ` → `Ñ`, `é` → `É`). The visible label reuses the `panel-field label` style of the other filters, so no CSS changed.
- **Tests:** 577 pass. Types, Biome and build pass.
- **Architecture:** no changes. **Design:** departure recorded (decision 052, `diseno/LEEME.md`).
- **Security:** not run: display only; Claude's text is still rendered as text (the escaping tests still pass).
- **Untested:** the row of filters in a real browser (alignment at desktop and 390 px).

### Consumo

<!-- odd-consumo:rama:spec/028-panel-text-polish -->
Rama `spec/028-panel-text-polish` en este equipo (plugin odd 0.4.0). Lo actualizan solos los hooks de odd al terminar cada respuesta.

| Quién | Modelo | Respuestas | Entrada (sin caché + escritura) | Lectura de caché | Salida | Minutos activos | Costo estimado (USD) |
| ----- | ------ | ---------- | ------------------------------- | ---------------- | ------ | --------------- | -------------------- |
| Sesión principal | claude-opus-5-5 | 14 | 12,337 | 5,859,893 | 9,485 | 6 | $1.42 |
| **Total** | claude-opus-5-5 | 14 | 12,337 | 5,859,893 | 9,485 |  | $1.42 |

**Costo estimado total:** $1.42 (precios del 2026-12-02 de `.claude/odd-precios.json`).
<!-- odd-datos:{"tipo":"rama","rama":"spec/028-panel-text-polish","carril":null,"version":"0.4.0","desde":"2026-12-12T20:52:11.666Z","respuestas":14,"entrada":34,"escrituraCache":12303,"lecturaCache":5859893,"salida":9485,"minutos":6,"costo":1.4233296,"porModelo":{"claude-opus-5-5":{"respuestas":14,"entrada":34,"escrituraCache":12303,"lecturaCache":5859893,"salida":9485}}} -->
<!-- /odd-consumo:rama:spec/028-panel-text-polish -->
