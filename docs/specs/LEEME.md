# Specs

A **spec** is a unit of work with verifiable acceptance criteria, which Mario Gutierrez approves before it is coded. Each spec is implemented in its own branch and reaches the main branch through a PR.

- `funcionamiento.md` says **what** the system does; `guia-tecnica.md`, **how** in general; `decisiones.md`, **why**.
- A spec says **what is built now, how we know it is done and what stays out**. It cites those documents; it doesn't copy their rules.
- There are two sizes (decided by `/odd:cambio`):
  - **Mini-spec (M):** [plantilla-mini.md](plantilla-mini.md). Goal, 3 to 6 criteria and out of scope. No task plan.
  - **Full spec (L):** [plantilla.md](plantilla.md). With data, API, security, task plan and delegation.
- The procedure is in the `odd:spec` skill (`/odd:spec`).

## Statuses

| Status          | Means                                                       |
| --------------- | ----------------------------------------------------------- |
| **To write**    | Only exists in this index                                   |
| **Draft**       | Written; waiting for review                                 |
| **Approved**    | Approved; can be coded                                      |
| **In progress** | There is a `spec/NNN-name` branch with work                 |
| **Done**        | The PR was merged, every criterion has a test and it passes |
| **Blocked**     | An open question blocks it: its number goes in "Questions" |
| **No longer applies** | A decision removed it before it was written; the row is kept struck through, never renumbered |

## Rules

- **Written right before coding it**, not all at once: a spec written months before goes stale.
- **Size:** a spec fits in a PR that is reviewed in under an hour (about 12 criteria). If it comes out bigger, it is split **before** approving it.
- **The number doesn't decide the order.** A new spec, or the new part when splitting, takes the next free number, but it is placed in the phase and position where it is needed, even if that puts it before lower numbers. The position in this list is the build order. Specs are never renumbered.
- **If something doesn't fit while coding**, the spec is corrected (and `decisiones.md` if it is a decision) before continuing, never only in the code.
- **Two specs in parallel** only if neither depends on the other and only one adds a migration.
- Spec numbers are independent of decision and fix numbers.
- **The index is the full map:** everything still to build is here from the start as **To write**, even if the spec is written later. `/odd:spec mapa` builds and reviews it.
- **Questions:** that column lists the numbers from `preguntas-abiertas.md` that touch the spec. The ones that **block** it are in bold (**P-01**) and its status is **Blocked**; the rest only affect it, and the assumption is written down when the spec is written. Each question lists the same specs in its "Blocks" and "Affects (with assumption)" columns.
- **When a question is answered**, the specs it blocked become **To write** (unless another question still blocks them), and the ones it affected are checked against the answer.

## Index

<!-- One table per phase, in build order. The number doesn't mean order; order is given by this list. -->

### Phase 0 — Base

| Spec | Name | Size | Status | Depends on | Questions | Notes |
| ---- | ---- | ---- | ------ | ---------- | --------- | ----- |
| [001](001-scaffolding.md) | Scaffolding: Worker with Hono, React + Vite, local D1, `bun test`, shared zod and security headers | L | Done | — | P-07 | Defines `guia-tecnica.md` §2 and §5 |
| [015](015-ci.md) | CI: quality and security on every PR (tests, types, Semgrep, gitleaks, OSV-Scanner, Dependabot) | M | Done | 001 | — | Fills "Automatic security" in the profile and the tools table in `seguridad.md`; decisions 007 and 008 |
| [016](016-release.md) | Release: Action by tag (D1 migrations + `wrangler deploy`), environments, deploy secrets and `deploy.md` steps | L | Done | 001, 015 | — | High risk: secrets and remote database; decision 007. P-07 doesn't apply (runs in Actions) |
| [002](002-admin-login.md) | Admin login and sessions | L | Done | 001 | P-07 | `funcionamiento.md` §3; S-01 to S-04 |
| [020](020-drizzle.md) | Drizzle ORM for D1 data access and drizzle-kit migrations (applied by wrangler); spec 002 data access migrated | L | Done | 002 | — | Changes the query rule (S-06); decision on approval. Before 006, so every table is born in Drizzle |
| [021](021-admin-layout.md) | Login without the seal on narrow screens; panel side navigation with the email and "Cerrar sesión" | M | Done | 002 | — | Decision 025, design change (login seal on mobile; session moves from the top bar to the side navigation). Sections of the navigation come with 004, 007, 008, 014, 017 |
| [003](003-rate-limits.md) | Request rate limits (429): Workers Rate Limiting binding, login 10/min and API 120/min per IP | L | Done | 001, 002 | P-07 | S-02, S-10. P-04 answered (decision 026). Size raised from M: new functionality in login (high risk) |
| [004](004-audit-log.md) | Audit log: append-only table (triggers), `auditStatement` for the callers' batches, `GET /api/admin/audit`, "Bitácora" screen | L | Done | 001, 002, 021 | — | S-12; used by 008 and 014. Size raised from M: audit log is high risk. No CSV (Mario, 2026-12-08) |

### Phase 1 — Catalog data

| Spec | Name | Size | Status | Depends on | Questions | Notes |
| ---- | ---- | ---- | ------ | ---------- | --------- | ----- |
| [005](005-brands.md) | Brands (they also act as categories): table, naming rule (same brand ignoring capitals, accents and spaces), service | M | Done | 001 | — | Decisions 005 and 030; P-15 assumption |
| [006](006-parts.md) | Parts: table (UUID, name, brand, buy price, margin, sell price, technical `active` flag) and the shared price rules (sell price, derived margin, percentage change) | L | Done | 005 | — | Decisions 004, 005, 010, 011, 018 (percentage) and 019 (`active`); S-13 |

### Phase 2 — Admin panel

| Spec | Name | Size | Status | Depends on | Questions | Notes |
| ---- | ---- | ---- | ------ | ---------- | --------- | ----- |
| [007](007-brand-screen.md) | Brand screen "Marcas": list with part counts, create, rename, delete (not with parts) | M | Done | 002, 005, 006, 021 | — | `funcionamiento.md` §5; decisions 005 and 030 |
| [008](008-parts-crud.md) | CRUD of parts with buy price, margin and sell price, deactivate and reactivate, audited | L | Done | 004, 006, 007 | — | `funcionamiento.md` §5; decisions 004 and 019 |
| [022](022-design-system-v1.md) | Login and panel on design system v1 · Rotulado: tokens, Barlow fonts, v2 frame (side bar, tab bar on phones), Refacciones table, form, Bitácora by day, Marcas | L | Done | 002, 021, 004, 007, 008 | — | Decisions 034, 036. Before 009 |
| [026](026-admin-landing.md) | The panel opens on Refacciones: `/admin` and the login go to `/admin/refacciones`; placeholder removed | M | Done | 022 | — | Decision 046 |

### Phase 3 — Public catalog

| Spec | Name | Size | Status | Depends on | Questions | Notes |
| ---- | ---- | ---- | ------ | ---------- | --------- | ----- |
| [009](009-public-search.md) | Search by name and brand filter (inactive parts excluded) | L | Done | 006, 022 | — | `funcionamiento.md` §4; decisions 005, 019, 037; S-13 |
| [023](023-catalog-rate-limit.md) | Public catalog request limit: 30/min per IP on `/api/catalog/*`, apart from the API's 120/min | M | Done | 003, 009 | — | S-17 mitigation; decision 038 (changes 026) |
| [010](010-product-page.md) | Product page (name, brand, sell price; 404 for inactive parts) | M | Done | 009, 023 | — | Decisions 010, 019, 039 |
| [024](024-catalog-cache.md) | Public catalog cached in the Worker's memory, reloaded when parts or brands change (60 s safety); indexes on `updated_at` | M | Done | 009, 010, 023 | — | Decision 040; closes S-17's exposure |

### Phase 4 — AI through an MCP server (decision 017)

| Spec | Name | Size | Status | Depends on | Questions | Notes |
| ---- | ---- | ---- | ------ | ---------- | --------- | ----- |
| [017](017-mcp-base.md) | MCP base: `/mcp` endpoint (stateless Streamable HTTP), OAuth with the admin login (`/oauth/authorize`, KV grants), `/mcp` rate limit per token, `docs/mcp-instalacion.md`; removes `ANTHROPIC_API_KEY` leftovers | L | Done | 002, 003 | P-07 | `funcionamiento.md` §6.1; decisions 017, 020, 042; A-7; S-01, S-11, S-15. P-14 (b) checked in the spec; connections screen split into 025 |
| [025](025-mcp-connections.md) | "Conexiones MCP" in the panel: list the admin's Claude Desktop connections and revoke them; revoke all on password reset | L | Done | 017 | — | Decision 045. Split from 017; before 018 so revocation exists before any tool reads the catalog |
| [018](018-mcp-read-tools.md) | Read tools `buscar_refaccion` and `obtener_detalle` | L | Done | 006, 017 | — | `funcionamiento.md` §6.2; A-3; S-07 (output allow-list) |
| [019](019-mcp-price-proposals.md) | Price proposals: `proponer_cambio_precio` (single and batch) and `listar_propuestas`; proposal batches, origin and server stamp, superseding, 200 lines / 1,000 per 24 h limits, proposals migration | L | Done | 004, 018 | P-07 | `funcionamiento.md` §6.3, §6.4; decisions 018, 020, 049, 050; A-2, A-3; S-07, S-10. Split on 2026-12-12: new products and deactivations go to 027 |
| [014](014-proposal-review.md) | Review and approval of **price** proposals in the panel: batches whole or row by row, editable sell price, reject, outdated and superseded rows, audited; pending count in the navigation and banner in Refacciones | L | Done | 004, 008, 019 | — | `funcionamiento.md` §6.7–6.8; decisions 011, 012, 018, 032, 051; S-08, S-12. Before 027 (Mario, 2026-12-12); 027 adds new products and deactivations to this screen |
| [028](028-panel-text-polish.md) | Visible "Buscar" label in Refacciones; Claude's text (origin, reason, Bitácora origin) shown with a capital first letter | M | Done | 014 | — | Decision 052 (design change). Asked by Mario after 0.8.0 |
| [027](027-mcp-new-and-deactivation-proposals.md) | New-product and deactivation proposals from Claude: `proponer_alta` (unknown brand kept as text, possible-duplicate warning) and `proponer_baja`; their tables; `listar_propuestas` by kind; 24-hour limit across kinds | L | Done | 019, 014 | P-07 | `funcionamiento.md` §6.5, §6.6; decisions 006, 019, 049, 050, 053; S-07, S-10. Split on 2026-12-12: the panel review goes to 029 |
| [029](029-review-new-and-deactivation.md) | Review of new-product and deactivation proposals in the panel: create the product picking or creating the brand and typing margin or sell price, deactivate the part, reject; audited | L | In progress | 027 | — | `funcionamiento.md` §6.7–6.8; decisions 006, 012, 019, 049, 051; S-08, S-12. Split from 027 (Mario, 2026-12-12). 0.9.0 ships with 027 and 029 (Mario) |
| ~~011~~ | ~~Note photo upload and line extraction, with retry on the stronger model~~ | — | No longer applies | — | — | Decision 017: photos stay in Claude Desktop |
| ~~012~~ | ~~Tools `buscar_producto` and `calcular_precio_venta`~~ | — | No longer applies | — | — | Decision 017: replaced by 018 |
| ~~013~~ | ~~`proponer_actualizacion`, `proponer_alta` and doubtful matches~~ | — | No longer applies | — | — | Decision 017: replaced by 019 |