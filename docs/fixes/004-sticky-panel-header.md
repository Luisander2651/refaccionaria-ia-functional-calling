# Fix 004 — The panel side bar ends short of the bottom after scrolling (desktop)

- **Status:** In progress · **Format:** card · **Origin:** spec 022 (panel frame) · **Branch:** `fix/004-sticky-panel-header` · **Released in:** —

**Symptom:** on desktop, after scrolling a long screen ("Propuestas por revisar"), the white side bar stays at the top but stops before the bottom of the window, leaving a gap. The side bar of the design system (§7.9) runs the full height next to the content. Seen by Mario in 0.9.1 (2026-12-12).

**Test that reproduces it:** `admin-css.test.ts` "fix 004: on desktop the top bar is sticky and the side bar sits right below it, filling the screen"; before the fix the side bar had `top: 0` with `height: calc(100vh - 59px)` and the top bar scrolled away.

**Cause:** `src/web/admin/admin.css` `.admin-side` (≥ 1024 px) is sticky at `top: 0` but its height leaves room for the 59 px top bar, which scrolls away; the board has the same rule.

**Where else it happens:** every panel screen (one shared frame, `AdminShell`); phones use the bottom tab bar and are not affected.

**Solution:** from 1024 px the top bar is sticky (`top: 0`) and the side bar sticks right below it (`top: 59px`), so it always fills the rest of the screen. On phones the top bar keeps scrolling away (Mario). Design change, decision 055.
