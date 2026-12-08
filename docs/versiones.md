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
