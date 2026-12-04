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
| [015](015-ci.md) | CI: quality and security on every PR (tests, types, Semgrep, gitleaks, OSV-Scanner, Dependabot) | M | In progress | 001 | — | Fills "Automatic security" in the profile and the tools table in `seguridad.md`; decisions 007 and 008 |
| 016 | Release: Action by tag (D1 migrations + `wrangler deploy`), environments, deploy secrets and `deploy.md` steps | L | To write | 001, 015 | P-07 | High risk: secrets and remote database; decision 007 |
| 002 | Admin login and sessions | L | To write | 001 | P-02, P-03, P-04, P-07 | `funcionamiento.md` §3; S-01 to S-04 |
| 003 | Request rate limits (429) | M | To write | 001 | P-04 | S-02, S-10 |
| 004 | Audit log | M | To write | 001 | — | S-12; used by 008, 013 and 014 |

### Phase 1 — Catalog data

| Spec | Name | Size | Status | Depends on | Questions | Notes |
| ---- | ---- | ---- | ------ | ---------- | --------- | ----- |
| 005 | Brands (they also act as categories) | M | To write | 001 | — | Decision 005; not blocked by P-01 |
| 006 | Parts: table (UUID, name, brand, buy price, margin, sell price) and the shared sell price function | L | To write | 005 | — | Decisions 004, 005, 010 and 011; S-13 |

### Phase 2 — Admin panel

| Spec | Name | Size | Status | Depends on | Questions | Notes |
| ---- | ---- | ---- | ------ | ---------- | --------- | ----- |
| 007 | CRUD of brands | M | To write | 002, 005 | — | `funcionamiento.md` §5; decision 005 |
| 008 | CRUD of parts with buy price, margin and sell price, audited | L | To write | 004, 006, 007 | — | `funcionamiento.md` §5; decision 004 |

### Phase 3 — Public catalog

| Spec | Name | Size | Status | Depends on | Questions | Notes |
| ---- | ---- | ---- | ------ | ---------- | --------- | ----- |
| 009 | Search by name and brand filter | L | To write | 006 | — | `funcionamiento.md` §4; decision 005; S-13 |
| 010 | Product page (name, brand, sell price) | M | To write | 009 | — | Decision 010. Waits for 009 |

### Phase 4 — AI agent

| Spec | Name | Size | Status | Depends on | Questions | Notes |
| ---- | ---- | ---- | ------ | ---------- | --------- | ----- |
| 011 | Note photo upload and line extraction, with retry on the stronger model | L | To write | 002, 003 | P-04, P-05, P-06, P-07 | `funcionamiento.md` §6.1–6.2, 6.9; S-07, S-09, S-10 |
| 012 | Tools `buscar_producto` and `calcular_precio_venta` | L | To write | 006, 011 | — | `funcionamiento.md` §6.3–6.4 |
| 013 | `proponer_actualizacion`, `proponer_alta` and doubtful matches | L | To write | 004, 012 | — | `funcionamiento.md` §6.4–6.6; decision 006; S-07, S-08 |
| 014 | Review tables and audited confirmation | L | To write | 008, 013 | — | `funcionamiento.md` §6.7–6.8; decision 006 (margin typed in the new-product row); decision 011 (sell price editable before confirming); S-08, S-12. Waits for 008 and 013 |
