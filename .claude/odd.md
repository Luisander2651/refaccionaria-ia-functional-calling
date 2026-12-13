# Project profile (odd)

The odd skills (`explorar`, `cambio`, `spec`, `fix`, `seguridad`, `publicar`, `diseno`) read this file before every step. Project-specific rules change here, never in the skills. If a value is missing or says "—", the skill asks for it and proposes adding it.

> **Language note:** this project works in English. File paths (`docs/decisiones.md`, `docs/specs/LEEME.md`…) and the section names below keep the Spanish name the odd skills look for, in parentheses.

## Profile (Perfil)

How much rigor the flow asks for. The skills read this section before each step: a requirement **on hold** is skipped and said in one line ("on hold by mvp profile"); an **active** one is met as each skill says. A project moves from mvp to production with `/odd:endurecer`, one requirement at a time. Added when adopting odd 0.4.0 (decision 056).

- **Profile (Perfil):** production

### Minimum fixed (Mínimo fijo; active in any profile, never on hold)

- **M-1 Secrets:** no secrets in the repo; `.dev.vars` (Wrangler's local secrets) and `.env*` in `.gitignore`, `.dev.vars.example` with empty keys; deploy secrets live in the GitHub environment `production` and as Worker secrets (decision 021). Threat S-11.
- **M-2 Input validation:** every input (body, query, params, MCP tool arguments) is validated with zod on the server before use (technical rules; S-05, S-06, S-07).
- **M-3 Main flow tested:** `docs/funcionamiento.md` names the main flow ("Main flow") and an automated test walks it end to end with `bun test`. If it fails, no PR opens and nothing is released.
- **Backup:** nothing against the remote database without a restore point first (the release workflow's D1 Time Travel bookmark, decision 021; "Remote database" below).

### Requirements (Exigencias)

| Id   | Requirement | mvp | production | State |
| ---- | ----------- | --- | ---------- | ----- |
| E-01 | Base spec **CI for quality and security** (workflow per PR, scanner, Dependabot) | On hold | Active | Active (spec 015) |
| E-02 | Base spec **Release to production** (environment, approval, secrets) | On hold | Active | Active (spec 016) |
| E-03 | Full threat list in `docs/seguridad.md` | S-01 to S-03 only | Active | Active |
| E-04 | Full security review before the PR (`/odd:seguridad`) | Minimum only | Full | Active |
| E-05 | "Security" section in L specs | Only if it touches M-1 to M-3 | Always | Active |
| E-06 | Architecture review (rules A-n) before the PR | Warning | Blocks | Active |
| E-07 | Design-system review before the PR | Warning | Blocks | Active |
| E-08 | Release to production with backward-compatible migrations and verification | On hold | Active | Active |
| E-09 | One test per acceptance criterion | Main flow and M-1 to M-3 | All | Active |
| E-10 | Task plan and delegation in L specs | No | As in "Models and delegation" | Active |

## Project (Proyecto)

- **Name:** Refacciones Tortilleras
- **What it is:** public web catalog of spare parts for tortilla machines, with an admin panel and an MCP server that lets the admin's Claude Desktop look up parts and propose price changes, new products and removals, which the admin approves in the panel (decision 017).
- **Language:** English <!-- docs, code, commits and PRs -->

## People (Personas)

- **Approves:** Mario Gutierrez <!-- approves specs, risky fixes and releases -->
- **Reads the documents:** nobody else for now

## Commands (Comandos)

- **Tests:** `bun test`
- **Lint:** `bunx biome lint .` (decision 016)
- **Format (check):** `bunx biome format .` (fix: `bunx biome format --write .`)
- **Types:** `bun run typecheck`
- **Automatic security:** GitHub Actions `CI` on every PR and push to `main` (`.github/workflows/ci.yml`): jobs `quality`, `semgrep`, `gitleaks`, `osv-scanner`; Dependabot weekly (decision 008, spec 015). Locally: `bun audit`.
- **Run locally:** `bun run dev` (build + `wrangler dev`)

## Documents (Documentos)

- **What the system does:** `docs/funcionamiento.md`
- **How it is built:** `docs/guia-tecnica.md`
- **Why (decisions):** `docs/decisiones.md`
- **Architecture (Arquitectura):** `docs/arquitectura.md`
- **Other docs to read before coding:** `docs/seguridad.md`, `docs/preguntas-abiertas.md`

## Design (Diseño)

The reference for screens and flows. Imported and updated with `/odd:diseno`.

- **Folder:** `diseno/`
- **Main file:** `diseno/prototipo/V2-Refacciones.dc.html` (boards `V2-*.dc.html`, desktop and `-movil`; layout in `diseno/prototipo/canvas.json`; screen list in `diseno/LEEME.md`)
- **Readable logic:** — (markup with a shared `<style>` block of classes; the small scripts only fill sample lists)
- **Original source:** Claude Design prototype, page "Versión 2 (rotulado)" — https://claude.ai/artifact/5Xqu3AzfhUEvTNQdH4WzUi#page-5634c5cea0db
- **Copy from:** 2026-12-08 (v2 replaces v1, decision 034)
- **How to view it:** the Claude Design link (local `.dc.html` files need the Claude Design runtime, not exported; read them as markup)
- **Design system (Sistema de diseño):** `diseno/sistema-de-diseno.md` — version 1 · Rotulado. Wins over the design files; decisions win over it.
- **Colors and font (Colores y fuente):** see the design system (§2 color, §3 typography, §12 CSS tokens): Barlow and Barlow Condensed, self-hosted (decision 015); black `#161412`, yellow `#F5CF0A`, red `#B3141E`, page `#ECEAE4`; focus 3 px `#1F5FAD`.
- **What wins:** if the design and `docs/decisiones.md` disagree, the decision wins. Departing from the design is recorded as a "design change" in `docs/decisiones.md`.
- **What the design simplifies and is not copied:** sample data (parts, prices, counts, "Andrea Prueba", "Distribuidora Prueba"), lists filled in the browser, image placeholders, a finished agent conversation. Departures already decided (machines, systems, part types, codes, single sell price, agent screen, CSV) are listed in `diseno/LEEME.md`.

## Risk (Riesgo)

- **High-risk domains:** sessions and authentication; admin panel permissions; catalog prices; MCP tools (prompt injection through Claude Desktop; they only read or create proposals); MCP OAuth (tokens, authorization flow); proposal approval and rejection; audit log; secrets (OAuth signing secret, deploy credentials).
- **Contracts** (what an API receives or returns): `shared/` (zod schemas used by the Worker and React)
- **Migrations:** `migrations/` (generated by drizzle-kit from `src/worker/db/schema.ts` with `bun run db:generate`, applied by wrangler — decision 024)
- **Remote database (Base remota):** Cloudflare D1 production `refacciones`. Restore point before touching it: `bunx wrangler d1 time-travel info refacciones` (the release workflow records it in the run summary; restore with `bunx wrangler d1 time-travel restore refacciones --bookmark=<bookmark>`, with Mario's approval; 7 days on the free plan — decision 021). Never export it to a file in the public repo or as a workflow artifact.
- **Technical rules that are never broken:** see "Technical rules" in `CLAUDE.md` and `docs/guia-tecnica.md` §3.

## Lanes (Carriles)

Limits to classify a change (`/odd:cambio`). Adjusted with use.

- **S (fix card):** up to 3 code files, without touching contracts, migrations or high-risk domains.
- **M (mini-spec):** up to 6 acceptance criteria and a single module.
- **L (full spec):** more than 6 criteria, several modules, or new functionality in a high-risk domain.
- **Maximum spec size:** about 12 criteria; more, and it is split.

## Models and delegation (Modelos y delegación)

- **Delegate tasks:** yes
- **High risk, security and review of every diff:** the main session.
- **Medium risk:** agent `odd:implementador`.
- **Low risk:** agent `odd:auxiliar`.
- **Prepare a worktree for an agent (Preparar un worktree):** `bun install`

## Branches and versions (Ramas y versiones)

- **Main branch:** `main`
- **Prefixes:** `spec/`, `fix/`, `cambio/`, `publicar/`, `docs/`
- **Versions:** semver, notes in `docs/versiones.md`.
- **What breaks compatibility (Qué rompe la compatibilidad)** (forces MAJOR, or MINOR in `0.x`): a D1 migration that is not backward compatible; removing or renaming a public catalog route or a field it returns; a change that invalidates existing admin sessions or pending proposals.
- **Publication (Publicación):** Action por tag — pushing the tag `vX.Y.Z` triggers `.github/workflows/release.yml`: checks, Mario's approval in the environment `production`, restore point, D1 migrations, deploy and health check. Never deployed to production from a local machine (decisions 007 and 021; spec 016).
- **Procedure (Procedimiento):** `docs/deploy.md`.

## Consumption (Consumo)

Measured automatically by the plugin's hooks; nothing has to be run.

- **Every odd command** that is not a spec or fix (init with its exploration, explorar, spec mapa, diseno, publicar…): one table in `docs/consumo.md`.
- **Every `spec/…` or `fix/…` branch:** the **Consumption** section of its document.
- **Estimated cost:** `.claude/odd-precios.json` exists (USD per million tokens, per model; format in the plugin's `scripts/odd-precios.ejemplo.json`), so tables show the cost besides tokens and minutes. Prices are checked against the official Anthropic pricing page; the file says when (`_fecha`).
- Only counts the sessions on this computer.
- The cost is an estimate at API prices; it is not what a Claude subscription actually charges. (This measures the development sessions; the product itself has no model spend since decision 017.)

## Additional rules per skill (Reglas adicionales por skill)

Project-specific rules that do not fit above. Each skill reads its subsection and follows it in addition to its steps; if it clashes with the skill, this wins.

### endurecer

- The profile is already production (every requirement active); nothing to harden.

### all skills

- Write everything in English, but keep the file paths and the section names the skills expect. Status names: Draft (Borrador), Approved (Aprobado), In progress (En progreso), Done (Terminado), Blocked (Bloqueado), To write (Por redactar); for fixes: Reported (Reportado), Diagnosed (Diagnosticado), Converted (Convertido).

### explorar

### cambio

### spec

- Any spec that touches the parts table follows its contract in decision 010 (id UUID, name, brand, buy price, margin, sell price; nothing else).
- Any spec with screens reads its screen in `diseno/prototipo/` and the "departs from the decisions" table in `diseno/LEEME.md` first.
- The design system's tokens live in `src/web/styles/tokens.css` and its components are built once as shared classes in `src/web/admin/admin.css` (plus `Icons.tsx`); screens reuse them. A component the system has and the CSS lacks is added there, never as a screen-only class (fix 002). The board-by-board check before the PR is the plugin's "design review" step.

### fix

### seguridad

- Always review by hand, even if no scanner flags them: S-01 (auth on panel routes and `/mcp`), S-07 (MCP tools cannot modify the catalog; nothing under `src/worker/mcp/` imports `db/`), S-08 (approvals re-validated on the server, sell price recalculated), S-10 (proposal limits), S-13 (buy price and margin never public) and S-15 (OAuth tokens).

### publicar

- Before the first release: follow "One-time setup" in `docs/deploy.md` (D1 database id in `wrangler.jsonc`, API token, environment `production` with its secrets and reviewer, tag ruleset, `PRODUCTION_URL` variable). Later: the KV namespace and the OAuth secret if spec 017 needs them, and the admin user from the console (spec 002). There is no model API key (decision 017).
