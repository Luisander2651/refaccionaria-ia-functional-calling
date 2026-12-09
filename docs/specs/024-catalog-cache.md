# Spec 024 — Public catalog cached in the Worker's memory, reloaded on change

- **Status:** Done (PR #37, 2026-12-09)
- **Size:** M (one module: public catalog read path; one migration that only adds indexes)
- **Branch:** `spec/024-catalog-cache`
- **Depends on:** specs 009, 010, 023
- **Approved by:** Mario Gutierrez, 2026-12-09 (decision 040)

## Goal

The public search, brand list and product page read the active parts from a copy in the Worker's memory instead of scanning `parts` on every request. Each request asks D1 one cheap question — "did parts or brands change?" (the latest `updated_at` of each, through an index) — and only reloads the whole catalog when the answer changed, or at the latest every 60 s as a safety net. Proposed by Mario on 2026-12-09; closes S-17's exposure (each search read the whole table).

**Architecture:** services (`services/catalog.ts` keeps the cache: loaded parts, version, load time, one shared load in flight), data access (`db/catalog.ts`: version query and one "all active parts with brand" query, replacing the per-search `LIKE` queries), schema + migration (indexes `parts_updated_at`, `brands_updated_at`). Routes and contracts unchanged. Respects A-1 to A-7 (the cache lives in the service; answers still go through `PublicPart`). `arquitectura.md` gains a line on the cache in the Services row.

**Design:** doesn't touch screens.

## How it works

- **Version:** `max(parts.updated_at)` and `max(brands.updated_at)` in one statement; with the indexes, SQLite reads one index entry each. Every catalog change already moves one of them: create, rename, brand change, price, deactivate and reactivate stamp the part (spec 008, decision 032); renaming a brand stamps the brand. Creating or deleting a brand without active parts changes nothing public.
- **Reload** when the version differs from the cached one, when there is no cache yet, or when the cache is 60 s old (in case two Cloudflare clocks disagree and a new stamp lands below the cached maximum). A reload reads the active parts with their brand once (~1,000 rows at most).
- **In memory:** the same rules as spec 009 — every word in `search_key`, brand filter, sorted by `search_key` then id, pages of 24; brands with active parts sorted by `name_key`; the product page by id. Searching 1,000 parts in memory takes well under a millisecond.
- **Each Cloudflare instance keeps its own copy;** none is shared, and an instance may be dropped at any time (then the next request loads again). The panel always reads D1 directly.
- The 30/min catalog limit (spec 023) stays: it also bounds Worker requests and CPU.

## Out of scope

- A copy in the visitor's browser (instant search without requests): possible later.
- Cloudflare's cache or KV (the cache API doesn't work on `workers.dev`; KV has its own daily write limits).
- Caching panel reads.

## Acceptance criteria

- **CA-1:** Given the catalog tests of specs 009 and 010, then they pass unchanged against the cached read path (same results, order, totals, 404s and public fields).
- **CA-2:** Given a loaded cache and no change in D1, when 20 searches, brand lists and product pages are served, then D1 runs only the version query for them (no reload).
- **CA-3:** Given a loaded cache, when a part is created, renamed, repriced, deactivated or reactivated through the part service, or its brand is renamed, then the very next public request shows the change.
- **CA-4:** Given a loaded cache whose version doesn't change, when 60 s have passed since the load, then the next request reloads.
- **CA-5:** Given no cache, when several requests arrive at the same time, then each loads on its own (a request never waits on I/O started by another request: Cloudflare may cancel it with its request) and the newest copy is kept; an older load never replaces a newer copy. *(Changed with Mario while coding, 2026-12-09; it said "they share one reload".)*
- **CA-6:** The migration adds `parts_updated_at` and `brands_updated_at`; `EXPLAIN QUERY PLAN` of the version query uses both indexes (no table scan). Backward compatible: only adds indexes.

## Tests

| Criterion | Test |
| --------- | ---- |
| CA-1 | `src/worker/routes/catalog.test.ts` (existing, unchanged) |
| CA-2 | `src/worker/services/catalog.test.ts` (D1 calls counted with a spy) |
| CA-3 | `src/worker/services/catalog.test.ts` (through `services/parts.ts` and `services/brands.ts`) |
| CA-4 | `src/worker/services/catalog.test.ts` (injected clock) |
| CA-5 | `src/worker/services/catalog.test.ts` |
| CA-6 | `src/worker/services/catalog.test.ts` or a migration test against local D1 |

## Notes

- Security: S-17 — each request now reads ~2 index entries instead of ~1,000 rows; D1 is reloaded at most once per change and once a minute per instance. On approval S-17 leaves Pending (its "Required" and "Tested" are updated). S-13: the cache holds only public fields plus `search_key` and brand ids/keys, never buy price or margin. `/odd:seguridad` runs before the PR (server and data).
- Decision on approval (Mario's design): public catalog read from a Worker memory cache, reloaded on change with a 60 s safety reload.
- Risk to watch: a reload must fit the free plan's 10 ms CPU; ~1,000 rows is expected to take a few milliseconds. Measured by hand with `wrangler dev`, and after the release with `wrangler tail`.

## Implementation notes

- **As planned, with one change agreed with Mario while coding:** CA-5 — requests don't share a load in flight (Cloudflare may cancel I/O started by another request); each loads on its own and the copy that started last is kept.
- `db/catalog.ts`: `readCatalogVersion` (two `max(updated_at)` in one D1 batch) and `loadCatalogRows` (active parts with brand, and brands with active parts). The reload runs its two queries in parallel, **not** as a D1 batch: in a batch Drizzle reads rows as objects and `parts.name` / `brands.name` collide (found by spec 009's tests). The old per-search `LIKE` and count queries are gone; `search_key` stays (the copy filters on it).
- `services/catalog.ts`: one copy per D1 binding (`WeakMap`), so tests with their own database get their own copy; injectable clock for the 60 s reload.
- **CA-1:** specs 009 and 010's route tests pass unchanged, except the migration backfill test, which now advances the clock: a raw SQL `UPDATE` doesn't stamp `updated_at`, so the copy sees it at the 60 s reload. Changes through the panel are seen at once; a deploy starts every instance empty.
- **CPU** (the risk in Notes), measured with 1,000 parts: reload ~1.5 ms (≈220 KB of rows), search in memory ~0.3 ms, under the 10 ms of the free plan. Confirm with `wrangler tail` after the release.
- **Security** (`/odd:seguridad`): no findings. The copy holds public fields plus `search_key` and the brand id, which never leave (`toPublic`, `PublicPart`); outsiders can't force reloads (only panel writes move the version). S-17 leaves Pending. `bun audit`: only the known esbuild dev advisory.
- **Architecture:** respects A-1 to A-7; `arquitectura.md` Services row mentions the copy. Doesn't touch screens.
- **Untested:** production (next release): the indexes' effect on D1's "rows read" metric and the reload CPU in `wrangler tail`.

### Consumo

<!-- odd-consumo:rama:spec/024-catalog-cache -->
Rama `spec/024-catalog-cache` en este equipo (plugin odd 0.3.0). Lo actualizan solos los hooks de odd al terminar cada respuesta.

| Quién | Modelo | Respuestas | Entrada (sin caché + escritura) | Lectura de caché | Salida | Minutos activos | Costo estimado (USD) |
| ----- | ------ | ---------- | ------------------------------- | ---------------- | ------ | --------------- | -------------------- |
| Sesión principal | claude-opus-5-5 | 32 | 39,743 | 11,187,982 | 32,392 | 22 | $3.08 |
| **Total** | claude-opus-5-5 | 32 | 39,743 | 11,187,982 | 32,392 |  | $3.08 |

**Costo estimado total:** $3.08 (precios del 2026-12-02 de `.claude/odd-precios.json`).
<!-- odd-datos:{"tipo":"rama","rama":"spec/024-catalog-cache","carril":null,"version":"0.3.0","desde":"2026-12-09T20:49:57.179Z","respuestas":32,"entrada":66,"escrituraCache":39677,"lecturaCache":11187982,"salida":32392,"minutos":22,"costo":3.0840853999999998,"porModelo":{"claude-opus-5-5":{"respuestas":32,"entrada":66,"escrituraCache":39677,"lecturaCache":11187982,"salida":32392}}} -->
<!-- /odd-consumo:rama:spec/024-catalog-cache -->
