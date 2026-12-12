# Fix 003 — Proposal kind headings stuck to the left edge; price changes without a heading

- **Status:** Done (PR #63) · **Format:** card · **Origin:** spec 029 (screen "Propuestas por revisar") · **Branch:** `fix/003-proposals-headings` · **Released in:** 0.9.1

**Symptom:** in 0.9.0, the headings "Productos nuevos" and "Bajas" sit against the card's left edge, without the inner margin of the rows and the batch head; and price-change rows have no heading at all, so a batch doesn't say what it does. The design (`V2-Propuestas.dc.html`) has a heading per kind with its count ("Cambios de precio 3", "Productos nuevos 2"), and the design system keeps one inner margin inside a card. Seen by Mario in production (2026-12-12).

**Test that reproduces it:** `Propuestas.test.tsx` "fix 003: kind headings with counts, including "Cambios de precio"" and "fix 003: the kind heading has the same inner margin as the rows"; before the fix the price rows had no heading and `.prop-kind` had `margin: 16px 0 8px` (no horizontal padding).

**Cause:** `src/web/admin/admin.css` `.prop-kind` had only a vertical margin, and `src/web/admin/Propuestas.tsx` rendered headings only for the two kinds added in spec 029.

**Where else it happens:** nowhere else; `.prop-kind` is used only in `Propuestas.tsx` (searched `prop-kind` in `src/web`).

**Solution:** `.prop-kind` gets `padding: 16px 12px 8px` (the rows' 12 px); a `KindHeading` renders "Cambios de precio", "Productos nuevos" and "Bajas", each with a count badge.

### Consumo

<!-- odd-consumo:rama:fix/003-proposals-headings -->
Rama `fix/003-proposals-headings` en este equipo (plugin odd 0.4.0). Lo actualizan solos los hooks de odd al terminar cada respuesta.

| Quién | Modelo | Respuestas | Entrada (sin caché + escritura) | Lectura de caché | Salida | Minutos activos | Costo estimado (USD) |
| ----- | ------ | ---------- | ------------------------------- | ---------------- | ------ | --------------- | -------------------- |
| Sesión principal | claude-opus-5-5 | 7 | 5,206 | 3,933,519 | 5,213 | 14 | $0.92 |
| **Total** | claude-opus-5-5 | 7 | 5,206 | 3,933,519 | 5,213 |  | $0.92 |

**Costo estimado total:** $0.92 (precios del 2026-12-02 de `.claude/odd-precios.json`).
<!-- odd-datos:{"tipo":"rama","rama":"fix/003-proposals-headings","carril":null,"version":"0.4.0","desde":"2026-12-12T22:57:36.984Z","respuestas":7,"entrada":18,"escrituraCache":5188,"lecturaCache":3933519,"salida":5213,"minutos":14,"costo":0.9169758000000001,"porModelo":{"claude-opus-5-5":{"respuestas":7,"entrada":18,"escrituraCache":5188,"lecturaCache":3933519,"salida":5213}}} -->
<!-- /odd-consumo:rama:fix/003-proposals-headings -->
