# Architecture

How Refacciones Tortilleras is split into pieces, what each one does, what may use what, and how the main cases flow. It describes the **real** system: a change that moves a boundary, adds a component or changes a flow updates this document and carries its decision in `docs/decisiones.md`.

- `funcionamiento.md` says **what** the system does; `guia-tecnica.md`, the stack and the technical rules; this document, **how it is distributed** among components.
- Specs cite its sections (`arquitectura.md §3`) and say in "Architecture" which components they touch. A change that breaks a dependency rule (§3) is not made without a decision.
- Diagrams are in Mermaid, so they render on GitHub and are edited as text.

> Written before any code exists (2026-11-29), from decisions 002–012. Folder names are **to be confirmed** in spec 001.

## 1. Overview

A single Cloudflare Worker serves the public catalog, the admin panel (a React app served as static assets) and the API. The API reads and writes D1. The AI agent runs inside the same Worker and calls the Anthropic API. GitHub Actions checks every PR and deploys on a version tag.

```mermaid
flowchart LR
  visitor([Visitor]) -->|browse catalog| worker
  admin([Admin]) -->|panel, agent| worker
  subgraph cf[Cloudflare]
    worker[Worker: Hono API + React assets + agent]
    d1[(D1)]
  end
  worker --> d1
  worker -->|AI SDK, tools| anthropic[(Anthropic API<br/>Haiku 5.5 / Sonnet 5.5)]
  browser[Browser] -.->|fonts| gfonts[(Google Fonts)]
  gh[GitHub Actions] -->|migrations + deploy on tag| cf
```

## 2. Components

| Component | What it does | Where it lives (to be confirmed) | Data it owns | `funcionamiento.md` modules |
| --------- | ------------ | -------------------------------- | ------------ | --------------------------- |
| Web app (React + Vite) | Public catalog, product page, login, admin panel, agent chat, review tables, audit log screen | `src/web/` → built static assets | None (only UI state) | §3–§6 |
| API routes (Hono) | HTTP endpoints: public (GET only), auth, admin, agent; validation with zod, auth middleware, security headers, rate limits | `src/worker/routes/` | None | §3–§6 |
| Services | Use cases: sessions, brands, parts, proposals, confirmation, audit | `src/worker/services/` | Through data access | §3, §5, §6 |
| Price rules | Pure functions: sell price from buy + margin (rounded up to $5) and margin from buy + sell (decisions 011, 012) | `shared/` or `src/worker/rules/` | None | §5, §6 |
| Agent | Reads the note photo, runs the model with the tools `buscar_producto`, `calcular_precio_venta`, `proponer_actualizacion`, `proponer_alta`; retry on the stronger model | `src/worker/agent/` | None (writes only proposals, through services) | §6 |
| Data access | Parameterized D1 queries and batches | `src/worker/db/` | admins, sessions, login attempts, brands, parts, price proposals, new-product proposals, audit log | all |
| Contracts | zod schemas shared by the Worker and the web app; public schemas separate from admin ones | `shared/` | None | all |
| D1 database | Storage; schema by migrations | `migrations/` | All of the above | all |
| CI / Release workflows | Checks on every PR (decision 008); migrations + deploy on tag (decision 007) | `.github/workflows/` | Deploy secrets (GitHub) | — |

## 3. Layers and dependency rules

```mermaid
flowchart TD
  web[Web app] -->|HTTP, shared contracts| routes[API routes]
  routes --> services[Services]
  agent[Agent tools] --> services
  services --> rules[Price rules - pure]
  services --> data[Data access]
  data --> d1[(D1)]
  web -.->|same function for live preview| rules
```

- **A-1:** API routes don't query D1 directly; they call services. Only data access runs SQL, always with `prepare(...).bind(...)`.
- **A-2:** the sell price and the derived margin come from **one** pure function (price rules), used by the panel, `calcular_precio_venta`, `proponer_actualizacion`, `proponer_alta` and the confirmation. The web app may use it only to preview; the server always recalculates.
- **A-3:** agent tools only call read services and proposal services; they never call services that write the catalog (parts, brands, prices).
- **A-4:** only an admin action (manual CRUD or confirming a proposal) writes the catalog, and each write goes in the same D1 batch as its audit log entry.
- **A-5:** public routes respond with public schemas from `shared/` (name, brand, sell price); buy price and margin never leave through them.
- **A-6:** request and response shapes live in `shared/` as zod schemas, imported by both the Worker and the web app; no duplicated types.

## 4. Main flows

### 4.1 Admin login (`funcionamiento.md` §3)

```mermaid
sequenceDiagram
  participant B as Browser
  participant R as API routes
  participant S as Session service
  participant D as D1
  B->>R: POST /api/auth/login (email, password)
  R->>R: rate limit, Origin check, zod
  R->>S: login
  S->>D: read admin, failed attempts
  alt locked or wrong password
    S->>D: record attempt
    S-->>R: same generic error
    R-->>B: 401 (or 429)
  else ok
    S->>D: create session (hashed token)
    R-->>B: Set-Cookie HttpOnly Secure SameSite=Strict
  end
```

### 4.2 Purchase note → agent → proposals (`funcionamiento.md` §6.1–6.6)

```mermaid
sequenceDiagram
  participant B as Admin browser
  participant R as API routes
  participant A as Agent
  participant M as Anthropic API
  participant P as Proposal service
  participant D as D1
  B->>R: POST note photo (session, size/type check)
  R->>A: photo in memory
  A->>M: read note (Haiku 5.5)
  M-->>A: lines (name, qty, price)
  opt low confidence
    A->>M: read again (Sonnet 5.5)
  end
  loop each line
    A->>P: buscar_producto(name)
    P->>D: search by name
    alt found and buy price changed
      A->>P: calcular_precio_venta(part, new buy)
      A->>P: proponer_actualizacion(part, new buy)
      P->>D: insert price proposal (server recalculates sell)
    else not found
      A->>P: proponer_alta(name, buy, supplier, brand?)
      P->>D: insert new-product proposal (no margin)
    end
  end
  R-->>B: summary (streamed)
```

### 4.3 Confirming a proposal (`funcionamiento.md` §6.7–6.8; S-08)

```mermaid
sequenceDiagram
  participant B as Admin browser
  participant R as API routes
  participant S as Confirmation service
  participant F as Price rules
  participant D as D1
  B->>R: POST confirm(proposal id, typed margin or sell price?)
  R->>S: confirm
  S->>D: read proposal (must be pending)
  S->>F: recalculate sell / derive margin
  S->>D: batch: update or insert part + audit entry + mark proposal confirmed
  R-->>B: result
```

### 4.4 Release (decision 007; `docs/deploy.md`)

```mermaid
sequenceDiagram
  participant Dev as Mario
  participant G as GitHub
  participant W as Release workflow
  participant C as Cloudflare
  Dev->>G: push tag vX.Y.Z
  G->>W: trigger
  W->>C: d1 migrations apply --remote
  W->>C: wrangler deploy
```

## 5. Integrations

| Service | What for | How | Secrets | Limits | If it fails |
| ------- | -------- | --- | ------- | ------ | ----------- |
| Anthropic API | Reading notes and running the agent's tools | Vercel AI SDK (`@ai-sdk/anthropic`) from the Worker | `ANTHROPIC_API_KEY` (Worker secret) | Cost per token (the only spend); step and token caps (S-10) | The agent answers with an error and creates no proposals; the catalog is untouched |
| Cloudflare D1 | All data | Worker binding | — (binding) | Free plan quotas (check D1 docs) | API returns a generic error; no partial writes (batches) |
| Cloudflare Workers | Runtime and static assets | `wrangler` | Cloudflare API token and account id (GitHub secrets, for deploy) | 10 ms CPU, 50 subrequests, 100,000 requests/day, 128 MB (P-07) | Site down; roll back with `wrangler rollback` |
| GitHub Actions | CI (Semgrep, gitleaks, OSV-Scanner, tests, types) and release | Workflows | Deploy secrets | Free minutes for private repos | PR can't merge / release doesn't run |
| Google Fonts | Baloo 2 and Nunito Sans (design) | `<link>` from the browser | — | — | Fallback to system fonts; CSP must allow `fonts.googleapis.com` and `fonts.gstatic.com` (or the fonts are self-hosted — to decide in spec 001) |

## 6. Deployment

| Environment | Worker + assets | Database | Model |
| ----------- | --------------- | -------- | ----- |
| Local | `bunx wrangler dev` | Local D1 | Real API key in `.dev.vars` (not committed) |
| Staging | — (none yet; spec 016) | — | — |
| Production | Cloudflare Workers, deployed by the release workflow on tag | D1 remote | Worker secret |

Steps: `docs/deploy.md`.

## 7. Architecture decisions

- 002 — Stack: one Worker, Hono, React + Vite, D1, AI SDK.
- 004 — Buy price, margin and calculated sell price; `calcular_precio_venta` tool.
- 005 — Parts belong to one brand; public search by name.
- 007 — Release by tag Action.
- 008 — CI scanners.
- 010 — Parts table contract.
- 011, 012 — Price rules (formula, rounding, margin derived from sell price).
- 013 — This document is adopted.
