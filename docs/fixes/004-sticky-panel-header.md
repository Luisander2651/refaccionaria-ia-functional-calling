# Fix 004 — The panel side bar ends short of the bottom after scrolling (desktop)

- **Status:** Done (PR #65) · **Format:** card · **Origin:** spec 022 (panel frame) · **Branch:** `fix/004-sticky-panel-header` · **Released in:** 0.9.2

**Symptom:** on desktop, after scrolling a long screen ("Propuestas por revisar"), the white side bar stays at the top but stops before the bottom of the window, leaving a gap. The side bar of the design system (§7.9) runs the full height next to the content. Seen by Mario in 0.9.1 (2026-12-12).

**Test that reproduces it:** `admin-css.test.ts` "fix 004: on desktop the top bar is sticky and the side bar sits right below it, filling the screen"; before the fix the side bar had `top: 0` with `height: calc(100vh - 59px)` and the top bar scrolled away.

**Cause:** `src/web/admin/admin.css` `.admin-side` (≥ 1024 px) is sticky at `top: 0` but its height leaves room for the 59 px top bar, which scrolls away; the board has the same rule.

**Where else it happens:** every panel screen (one shared frame, `AdminShell`); phones use the bottom tab bar and are not affected.

**Solution:** from 1024 px the top bar is sticky (`top: 0`) and the side bar sticks right below it (`top: 59px`), so it always fills the rest of the screen. On phones the top bar keeps scrolling away (Mario). Design change, decision 055.

### Consumo

<!-- odd-consumo:rama:fix/004-sticky-panel-header -->
Rama `fix/004-sticky-panel-header` en este equipo (plugin odd 0.4.0). Lo actualizan solos los hooks de odd al terminar cada respuesta.

| Quién | Modelo | Respuestas | Entrada (sin caché + escritura) | Lectura de caché | Salida | Minutos activos | Costo estimado (USD) |
| ----- | ------ | ---------- | ------------------------------- | ---------------- | ------ | --------------- | -------------------- |
| Sesión principal | claude-opus-5-5 | 6 | 5,877 | 3,471,933 | 5,436 | 7 | $0.83 |
| **Total** | claude-opus-5-5 | 6 | 5,877 | 3,471,933 | 5,436 |  | $0.83 |

**Costo estimado total:** $0.83 (precios del 2026-12-02 de `.claude/odd-precios.json`).
<!-- odd-datos:{"tipo":"rama","rama":"fix/004-sticky-panel-header","carril":null,"version":"0.4.0","desde":"2026-12-12T23:25:18.730Z","respuestas":6,"entrada":16,"escrituraCache":5861,"lecturaCache":3471933,"salida":5436,"minutos":7,"costo":0.8324756000000001,"porModelo":{"claude-opus-5-5":{"respuestas":6,"entrada":16,"escrituraCache":5861,"lecturaCache":3471933,"salida":5436}}} -->
<!-- /odd-consumo:rama:fix/004-sticky-panel-header -->
