# Architecture

How Refacciones Tortilleras is split into pieces, what each one does, what may use what, and how the main cases flow. It describes the **real** system: a change that moves a boundary, adds a component or changes a flow updates this document and carries its decision in `docs/decisiones.md`.

- `funcionamiento.md` says **what** the system does; `guia-tecnica.md`, the stack and the technical rules; this document, **how it is distributed** among components.
- Specs cite its sections (`arquitectura.md §3`) and say in "Architecture" which components they touch. A change that breaks a dependency rule (§3) is not made without a decision.
- Diagrams are in Mermaid, so they render on GitHub and are edited as text.

> Written before any code exists (2026-11-29), from decisions 002–012. The folder names were confirmed in spec 001 (2026-12-02).

## 1. Overview

A single Cloudflare Worker serves the public catalog, the admin panel (a React app served as static assets), the API and the **MCP server** (`/mcp`, decision 017). The admin's Claude Desktop is an outside client of the MCP server: it calls our tools; our server never calls a model. The API and the MCP tools read and write D1 only through services. GitHub Actions checks every PR and deploys on a version tag.

```mermaid
flowchart LR
  visitor([Visitor / employee]) -->|browse catalog| worker
  admin([Admin]) -->|panel: review, approve| worker
  admin -->|chat, note photos| desktop[Claude Desktop<br/>admin's subscription]
  desktop -->|MCP tools over HTTPS + OAuth| worker
  subgraph cf[Cloudflare]
    worker[Worker: Hono API + React assets + MCP server]
    d1[(D1)]
    kv[(KV: OAuth grants)]
  end
  worker --> d1
  worker --> kv
  gh[GitHub Actions] -->|migrations + deploy on tag| cf
```

## 2. Components

| Component | What it does | Where it lives | Data it owns | `funcionamiento.md` modules |
| --------- | ------------ | -------------- | ------------ | --------------------------- |
| Web app (React + Vite) | Public catalog, product page, login (also the OAuth login page), admin panel, proposal review and approval, MCP connections (revoke), audit log screen | `src/web/` → built static assets | None (only UI state) | §3–§6 |
| API routes (Hono) | HTTP endpoints: public (GET only), auth, admin; validation with zod, auth middleware, security headers, rate limits | `src/worker/routes/` and `src/worker/middleware/` (headers, errors) | None | §3–§6 |
| MCP server | `/mcp` endpoint (Streamable HTTP, stateless): the tools `buscar_refaccion`, `obtener_detalle`, `listar_propuestas`, `proponer_cambio_precio`, `proponer_alta`, `proponer_baja`; zod on every argument; per-call and daily limits (decisions 017, 018, 020) | `src/worker/mcp/` | None (reads and creates proposals only through services) | §6 |
| OAuth provider | Authorization, token and client registration endpoints for Claude Desktop; the authorize step requires an admin session; grants revocable from the panel (decision 020) | `src/worker/oauth/` (library chosen in spec 017, P-14) | OAuth grants and hashed tokens (KV) | §2, §6.1 |
| Services | Use cases: sessions, brands, parts, proposals (batches, superseding), approval and rejection, deactivation, audit | `src/worker/services/` | Through data access | §3, §5, §6 |
| Price rules | Pure functions: sell price from buy + margin (rounded up to $5), margin from buy + sell, and a percentage applied to a price (decisions 011, 012, 018) | `shared/` or `src/worker/rules/` (decided in spec 006) | None | §5, §6 |
| ~~Agent~~ | Removed by decision 017 (was `src/worker/agent/`, never built) | — | — | — |
| Data access | Parameterized D1 queries and batches | `src/worker/db/` | admins, sessions, login attempts, brands, parts (with `active`), proposal batches, proposals (price change, new product, deactivation), audit log | all |
| Contracts | zod schemas shared by the Worker and the web app; public schemas separate from admin ones | `shared/` | None | all |
| D1 database | Storage; schema by migrations | `migrations/` | All of the above | all |
| CI / Release workflows | Checks on every PR (decision 008); on a tag, after approval: restore point, migrations, deploy and health check (decisions 007, 021) | `.github/workflows/` (`ci.yml`, `release.yml`), `scripts/health-check.ts` | Deploy secrets (GitHub environment `production`) | — |

## 3. Layers and dependency rules

```mermaid
flowchart TD
  web[Web app] -->|HTTP, shared contracts| routes[API routes]
  routes --> services[Services]
  mcp[MCP tools] -->|read + proposal services only| services
  services --> rules[Price rules - pure]
  services --> data[Data access]
  data --> d1[(D1)]
  web -.->|same function for live preview| rules
```

- **A-1:** API routes don't query D1 directly; they call services. Only data access runs SQL, always with `prepare(...).bind(...)`.
- **A-2:** the sell price, the derived margin and a percentage change come from **one** set of pure functions (price rules), used by the panel, the proposal services behind `proponer_cambio_precio` and `proponer_alta`, and the approval. The web app may use them only to preview; the server always recalculates.
- **A-3:** MCP tools (`src/worker/mcp/`) only call read services and proposal services; they never import data access or call services that write the catalog (parts, brands, prices, active flag). *(Rewritten by decision 017; before, it said the same of the agent tools.)*
- **A-4:** only an admin action (manual CRUD or confirming a proposal) writes the catalog, and each write goes in the same D1 batch as its audit log entry.
- **A-5:** public routes respond with public schemas from `shared/` (name, brand, sell price); buy price and margin never leave through them.
- **A-6:** request and response shapes live in `shared/` as zod schemas, imported by both the Worker and the web app; no duplicated types. MCP tool input and output schemas live there too.
- **A-7:** every MCP request goes through the OAuth check before any tool runs; the admin id comes from the token, never from a tool argument (decision 020).

## 4. Main flows

### 4.1 Admin login (`funcionamiento.md` §3; spec 002, decision 022)

```mermaid
sequenceDiagram
  participant B as Browser
  participant R as API routes
  participant S as Session service
  participant D as D1
  B->>R: POST /api/auth/login (email, password)
  R->>R: Origin check (403), zod (400); rate limit is spec 003
  R->>S: login(email, password, ip)
  S->>D: failures of email + IP in last 15 min
  alt 5 or more
    S-->>R: locked
    R-->>B: 429 locked, retryAt
  else
    S->>D: read admin by email
    S->>S: PBKDF2 (dummy salt if unknown), constant-time compare
    alt unknown or wrong
      S->>D: record failure
      R-->>B: 401 invalid_credentials, remainingAttempts
    else ok
      S->>D: record success, create session (SHA-256 of token)
      R-->>B: Set-Cookie __Host-session HttpOnly Secure SameSite=Strict
    end
  end
```

### 4.2 Connecting Claude Desktop (`funcionamiento.md` §6.1; decision 020; S-15)

```mermaid
sequenceDiagram
  participant C as Claude Desktop
  participant O as OAuth provider
  participant B as Admin browser
  participant S as Session service
  participant K as KV
  C->>O: register client, start authorization (PKCE)
  O->>B: redirect to admin login / consent
  B->>S: login (same rules as §3: lockout, rate limit)
  S-->>O: admin id
  O->>K: store grant (hashed), bound to admin
  O-->>C: authorization code → access + refresh token
  C->>O: MCP requests with Bearer token (A-7)
```

### 4.3 Order or note → MCP tools → proposals (`funcionamiento.md` §6.2–6.6; S-07)

```mermaid
sequenceDiagram
  participant A as Admin
  participant C as Claude Desktop
  participant M as MCP server (/mcp)
  participant P as Proposal service
  participant F as Price rules
  participant D as D1
  A->>C: "raise brand X rollers 10%" (or a note photo)
  C->>A: buy or sell price? (if not said)
  C->>M: buscar_refaccion(name, brand) + Bearer token
  M->>M: OAuth check, zod
  M->>P: search (read service)
  P->>D: SELECT active and inactive parts
  M-->>C: candidates with prices
  C->>M: proponer_cambio_precio(lines, which price, +10%, reason, origin)
  M->>M: zod, ≤ 200 lines, daily limit
  M->>P: create batch
  P->>D: read current values
  P->>F: new prices from current + 10%
  P->>D: batch: insert proposals (pending), supersede older pending ones
  M-->>C: batch id, per-line result (proposed / no change / error)
  C-->>A: summary; "review it in the panel"
```

### 4.4 Approving or rejecting a proposal (`funcionamiento.md` §6.7–6.8; S-08)

```mermaid
sequenceDiagram
  participant B as Admin browser
  participant R as API routes
  participant S as Approval service
  participant F as Price rules
  participant D as D1
  B->>R: POST approve(proposal or batch id, typed margin or sell price?) / reject
  R->>S: approve / reject
  S->>D: read proposals (must be pending)
  alt reject
    S->>D: mark rejected (who, when); catalog untouched
  else approve
    S->>D: read current part values (outdated check)
    S->>F: recalculate sell / derive margin
    S->>D: batch: update / insert / deactivate part + audit entry + mark approved
  end
  R-->>B: result
```

### 4.5 Release (decision 007; `docs/deploy.md`)

Spec 016, decision 021. Workflow `.github/workflows/release.yml`.

```mermaid
sequenceDiagram
  participant Dev as Mario
  participant G as GitHub
  participant W as Release workflow
  participant C as Cloudflare
  Dev->>G: push tag vX.Y.Z (only admins: tag ruleset)
  G->>W: trigger
  W->>W: checks job: tag on main? install, types, Biome, tests, build
  W->>Dev: deploy job waits (environment "production")
  Dev->>W: approve
  W->>C: d1 time-travel info (bookmark → run summary)
  W->>C: d1 migrations apply --remote
  W->>C: wrangler deploy --tag vX.Y.Z
  W->>C: GET /api/health (status, body, security headers)
  alt any step fails
    W->>G: summary with rollback and restore commands
  end
```

## 5. Integrations

| Service | What for | How | Secrets | Limits | If it fails |
| ------- | -------- | --- | ------- | ------ | ----------- |
| Claude Desktop (outside client) | The admin talks to Claude and Claude calls our MCP tools (decision 017) | Custom connector to `https://<domain>/mcp`, OAuth | None on our side (no model key); OAuth signing secret as a Worker secret if the library needs one (spec 017) | The admin's Claude subscription limits; our limits: 200 lines per call, 1,000 proposals per day per admin (decision 020) | The admin can't use the AI; the panel and the catalog keep working |
| ~~Anthropic API~~ | Removed by decision 017 | — | ~~`ANTHROPIC_API_KEY`~~ | — | — |
| Cloudflare KV | OAuth grants and tokens (hashed) | Worker binding | — (binding) | Free plan: 1,000 writes/day (to confirm, P-14) | Claude Desktop can't connect; the panel keeps working |
| Cloudflare D1 | All data | Worker binding | — (binding) | Free plan quotas (check D1 docs) | API returns a generic error; no partial writes (batches) |
| Cloudflare Workers | Runtime and static assets | `wrangler` | Cloudflare API token and account id (GitHub secrets, for deploy) | 10 ms CPU, 50 subrequests, 100,000 requests/day, 128 MB (P-07) | Site down; roll back with `wrangler rollback` |
| GitHub Actions | CI (Semgrep, gitleaks, OSV-Scanner, tests, types) and release | Workflows | Cloudflare API token and account id, only in the environment `production` | Free minutes for private repos | PR can't merge / release doesn't run |

## 6. Deployment

| Environment | Worker + assets + `/mcp` | Database | MCP client |
| ----------- | ------------------------ | -------- | ---------- |
| Local | `bunx wrangler dev` | Local D1 (and local KV) | MCP Inspector or Claude Desktop against the local URL (steps in `docs/mcp-instalacion.md`) |
| Staging | — (none: decision 021) | — | — |
| Production | Cloudflare Workers on `refacciones-tortilleras.<account>.workers.dev`, deployed by the release workflow on tag after Mario's approval | D1 remote `refacciones` (Time Travel, 7 days), KV | The admin's Claude Desktop |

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
- 017 — MCP server for Claude Desktop replaces the agent on the API.
- 018 — Proposal types, batches and superseding.
- 019 — Deactivating instead of deleting parts.
- 020 — MCP access by OAuth with the admin login; proposal limits.
- 021 — Release: Time Travel restore point, approval in GitHub, no staging, workers.dev with HSTS.
