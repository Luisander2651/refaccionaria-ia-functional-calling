# Spec 021 — Login without the seal on narrow screens; panel side navigation with the session

- **Status:** Done (PR #16, merged 2026-12-08; the wide layout and the 900–950 px login checked by Mario in DevTools)
- **Size:** M (from `/odd:cambio`: a deliberate departure from the design on two screens, front end only, one module)
- **Branch:** `spec/021-admin-layout`
- **Depends on:** spec 002 (login screen and the minimal `/admin` page)
- **Approved by:** Mario Gutierrez, 2026-12-08

## Goal

On a phone the admin sees only the login form, without the seal on top. In the panel, the top bar keeps only the store name; the admin's email and "Cerrar sesión" move into a side navigation, the frame that each section of the panel fills later. Asked by the admin after the manual check of spec 002 (2026-12-08).

**Architecture:** no changes. Only the web app (`src/web/admin/`): `Login.tsx`, `AdminHome.tsx`, `admin.css`. The session API (`/api/auth/me`, `/api/auth/logout`) is used as it is.

**Design:** screens "Inicio de sesión — Sello pintado" (`diseno/prototipo/Acceso.dc.html`) and the shared "admin header + side navigation" (`diseno/prototipo/Refacciones.dc.html`). Two departures, recorded as a design change in decision 025:

1. Login: the design puts the seal above the card on mobile; here the seal is hidden whenever the seal and the card no longer fit side by side.
2. Panel: the design puts the admin's name and "Cerrar sesión" at the right of the yellow top bar; here they go at the end of the side navigation, at every width.

## Out of scope

- The navigation sections (Refacciones, Marcas, Conexiones MCP, Propuestas with its counter, Bitácora). Each one is added by the spec that builds its screen (008, 007, 017, 014, 004). Until then the side navigation has only "Ver catálogo público" and the session block.
- A hamburger menu or a drawer: on narrow screens the side navigation sits above the content, always visible, as in the design.
- Showing a name or role ("Andrea Prueba · Administradora" in the design): admins have only an email (spec 002).
- Any change to the login logic, the lockout or the messages. The two observations of the spec 002 manual check (no hint at the 5th failure; `/admin/login` with an open session stays on the login) are not part of this spec.
- The public header and footer.

## Acceptance criteria

- **CA-1: Login without the seal on narrow screens.** Given a viewport narrower than 900 px (where the 440 px seal and the 420 px card stop fitting side by side), when `/admin/login` loads, then the seal is not shown and the card is the only thing in the main area, centered. At 900 px and wider, the seal stays at the left of the card as today. The seal is still in the markup (desktop), hidden with CSS only.
- **CA-2: Top bar with the brand only.** Given a logged-in admin, when `/admin` renders, then the top bar (`header`) contains the store name and neither the email nor a "Cerrar sesión" control.
- **CA-3: Side navigation.** Given a logged-in admin, when `/admin` renders, then there is a `nav` with `aria-label="Panel"` that contains, in this order: the link "Ver catálogo público" to `/`, and at the end a session block with the admin's email (rendered as text, escaped) and the "Cerrar sesión" button.
- **CA-4: Logout from the side navigation.** Given a logged-in admin, when "Cerrar sesión" in the side navigation is pressed, then the session is closed (`POST /api/auth/logout`) and the page goes to `/admin/login`; `/api/auth/me` then answers 401.
- **CA-5: Layout by width.** At 900 px and wider, the side navigation is a column at the left of the content; narrower, it goes above the content at full width, with the session block at its end. No inline styles (CSP `style-src 'self'`), and the focus outline is visible on the link and the button.

## Tests

| Criterion | Test |
| --------- | ---- |
| CA-1 | `src/web/admin/admin-css.test.ts` (the `@media (max-width: 899px)` rule hides `.auth-seal-wrap`; from 900 px `.auth-main` doesn't wrap) + `Login.test.tsx` (the seal is still rendered) + **manual**: DevTools device mode at 390 px and at 1440 px |
| CA-2 | `src/web/admin/AdminHome.test.tsx` (the `header` markup has no email and no "Cerrar sesión") |
| CA-3 | `AdminHome.test.tsx` (nav label, order, `href="/"`, email with `<script>` rendered escaped) |
| CA-4 | `AdminHome.test.tsx` (the button calls the `onLogout` passed to the shell) + `src/web/api/auth.test.ts` (already covers `logout`) + **manual** in the browser |
| CA-5 | `admin-css.test.ts` (column vs. stacked rule at 900 px) + the existing "no inline styles" test extended to the shell + **manual**: DevTools at 390 px and 1440 px, Tab through the navigation |

## Notes

- **Security:** front end only; no route, permission or data changes. Logout keeps calling the same API. `odd:seguridad` is not run for that reason; the escaping of the email is covered by CA-3.
- **900 px breakpoint:** chosen because below it the seal (440 px) and the card (420 px) plus the gap wrap anyway, so the seal would land above the form; the same breakpoint is reused for the panel so both screens switch at the same width.

## Implementation notes

- **As planned:** `AdminHome.tsx` (top bar with the brand only; `nav` "Panel" with "Ver catálogo público" and the session block; the content in `main` beside it), `admin.css` (`.admin-layout` stacked by default, a row with a 240 px navigation from 900 px; `.auth-seal-wrap` hidden below 900 px; focus outline extended to the panel's links). New tests `AdminHome.test.tsx` and `admin-css.test.ts`; the existing shell test in `Login.test.tsx` still passes.
- **Fixed after Mario's check (2026-12-08):** between 900 and ~950 px the seal still dropped above the form. The flex row wrapped by the items' base widths (440 + 420 + a gap of 6vw) plus the scrollbar, not at 900 px. From 900 px the login row now has `flex-wrap: nowrap`, so the seal and the card shrink a little (about 410 and 390 px at 900 px) instead of wrapping; below 900 px the seal is hidden. No width left where the seal goes above the form.
- **Added on the way:** the panel title may break inside a word (`overflow-wrap: anywhere`); at very narrow widths "administración" overflowed.
- **Checked in Chrome against `wrangler dev` (narrow viewport, 219 px):** the login shows only the card; `/admin` has the brand alone in the top bar and the navigation above the content with the email and "Cerrar sesión"; both media rules are served.
- **Checked by Mario in DevTools (2026-12-08, after the fix):** the login between 900 and 950 px and the wide layout (navigation as a left column). The session's own Chrome kept a 219 px viewport, so it could not check wide widths.
- **Untested:** logout from the new button was not clicked in the browser (covered by the unit test; the API is unchanged and was checked in spec 002).
- **Architecture:** web app only; respects A-1 to A-7.
- **Security:** `odd:seguridad` not run: front end only, no route, permission or data change; the email is escaped (CA-3 test).
- **Tests:** 155 pass. Types, Biome and build pass.

### Consumption

<!-- Written automatically by odd's hooks on the spec branch. -->

### Consumo

<!-- odd-consumo:rama:spec/021-admin-layout -->
Rama `spec/021-admin-layout` en este equipo (plugin odd 0.2.0). Lo actualizan solos los hooks de odd al terminar cada respuesta.

| Quién | Modelo | Respuestas | Entrada (sin caché + escritura) | Lectura de caché | Salida | Minutos activos | Costo estimado (USD) |
| ----- | ------ | ---------- | ------------------------------- | ---------------- | ------ | --------------- | -------------------- |
| Sesión principal | claude-opus-5-5 | 19 | 27,851 | 2,885,312 | 19,355 | 7 | $1.10 |
| **Total** | claude-opus-5-5 | 19 | 27,851 | 2,885,312 | 19,355 |  | $1.10 |

**Costo estimado total:** $1.10 (precios del 2026-12-02 de `.claude/odd-precios.json`).
<!-- odd-datos:{"tipo":"rama","rama":"spec/021-admin-layout","carril":null,"version":"0.2.0","desde":"2026-12-08T15:58:14.613Z","respuestas":19,"entrada":40,"escrituraCache":27811,"lecturaCache":2885312,"salida":19355,"minutos":7,"costo":1.1033773999999998,"porModelo":{"claude-opus-5-5":{"respuestas":19,"entrada":40,"escrituraCache":27811,"lecturaCache":2885312,"salida":19355}}} -->
<!-- /odd-consumo:rama:spec/021-admin-layout -->
