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

## 0.1.0 — 2026-12-04

First release. It sets up the base; there are no screens for customers or for the admin yet.

### New
- The site is online at `https://refacciones-tortilleras.luisander.workers.dev`. For now it answers an empty home page and the health check `/api/health` (spec 001).
- Every page and response carries the security headers, including forcing HTTPS (HSTS) (specs 001 and 016).
- Every change is checked automatically before it can be merged: tests, types, format and three security scanners; `main` only accepts changes with those checks green (spec 015).
- Publishing is done by creating a version tag and approving it on GitHub; before touching the database, each release saves a point to go back to for 7 days (spec 016).
