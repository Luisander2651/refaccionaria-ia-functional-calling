# Spec 026 — The panel opens on Refacciones

- **Status:** In progress (PR open)
- **Size:** M (changes what `/admin` does; no written rule covered it; one module, no high risk, 3 criteria)
- **Branch:** `spec/026-admin-landing`
- **Approved by:** Mario Gutierrez, 2026-12-11 (in chat; decision 046)

## Goal

After logging in, or when opening `/admin`, the admin lands on **Refacciones** instead of a placeholder page ("Las secciones del panel llegan en las siguientes versiones.", left from spec 021 before the panel had sections). Decision 046.

**Architecture:** no changes (web app only).

**Design:** no new screen. The boards have no panel home; Refacciones is the first section (`V2-Refacciones.dc.html`, design system v1 §8 "Panel list") and is where the proposals banner goes (spec 014).

## Out of scope

- A real panel home (summary of proposals, connections): not in the design; if wanted, its own spec after 014.
- Server routes: `/admin` is a static page of the React app; nothing changes in the Worker.

## Acceptance criteria

- **CA-1:** Given a successful login with no `onSuccess` (the panel login), then the browser goes to `/admin/refacciones`.
- **CA-2:** Given the path `/admin` (or `/admin/`), when the app renders, then it replaces the location with `/admin/refacciones` (no extra history entry) and shows no placeholder.
- **CA-3:** The panel logo links to `/admin/refacciones`, and the placeholder text exists nowhere in the app.

## Tests

| Criterion | Test |
| --------- | ---- |
| CA-1 | `src/web/admin/Login.test.tsx` |
| CA-2 | `src/web/App.test.tsx` |
| CA-3 | `src/web/admin/AdminHome.test.tsx` |

## Implementation notes

- `PANEL_HOME` and `replaceLocation` in `src/web/admin/navigate.ts`; `redirectFor` in `App.tsx` sends `/admin` there with `location.replace`. The placeholder page `AdminHome()` was removed; `AdminShell` stays (every panel screen uses it) and renders only its children. The public catalog's "Panel" button still links to `/admin`, which now redirects.
- CA-1 is checked on the source and the shared constant (the login's navigation runs in the browser; tests render static markup).
- Security: not run; web-only routing, no server, permission or data change (each panel screen still checks the session itself).
- Architecture: no changes. Design: no new screen.
- Untested: the redirect in a real browser (to check after the next local build or release).
