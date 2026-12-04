# Project profile (odd)

The odd skills (`explorar`, `cambio`, `spec`, `fix`, `seguridad`, `publicar`, `diseno`) read this file before every step. Project-specific rules change here, never in the skills. If a value is missing or says "—", the skill asks for it and proposes adding it.

> **Language note:** this project works in English. File paths (`docs/decisiones.md`, `docs/specs/LEEME.md`…) and the section names below keep the Spanish name the odd skills look for, in parentheses.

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
- **Main file:** `diseno/prototipo/Main.dc.html` (all boards in `diseno/prototipo/canvas.json`; screen list in `diseno/LEEME.md`)
- **Readable logic:** — (static markup; the small scripts only fill sample lists)
- **Original source:** Claude Design prototype — https://claude.ai/artifact/5Xqu3AzfhUEvTNQdH4WzUi#artboard-126d5bd587f6
- **Copy from:** 2026-11-29; "Inicio de sesión" updated 2026-12-04
- **How to view it:** the Claude Design link (local `.dc.html` files need the Claude Design runtime, not exported; read them as markup)
- **Colors and font (Colores y fuente):** fonts Baloo 2 (600–800, titles and logo) and Nunito Sans (400–800, text), self-hosted as static assets (decision 015; not loaded from Google Fonts). Colors: background `#FFFAEB`, text `#1B1B1B`, secondary text `#5C5346` / `#8A7F6A`, borders `#EADFC0`, surface `#FFFFFF`, brand yellow `#F6D10F` (header) and `#FFF4BF`, brand red `#C8102E` (logo, header border, errors) and `#FDE8EB`, green `#2E7D32` / `#E7F3E7` (success, high match), amber `#D99A2B` / `#7A4E00` / `#FCEFD2` (doubtful, warnings), links `#1F5FAD` (hover `#16467F`) and `#E6EEF9`. Focus: 3 px `#1B1B1B` outline.
- **What wins:** if the design and `docs/decisiones.md` disagree, the decision wins. Departing from the design is recorded as a "design change" in `docs/decisiones.md`.
- **What the design simplifies and is not copied:** sample data (parts, prices, counts, "Andrea Prueba", "Distribuidora Prueba"), lists filled in the browser, image placeholders, a finished agent conversation. Departures already decided (machines, system/type/price filters, single sell price) are listed in `diseno/LEEME.md`.

## Risk (Riesgo)

- **High-risk domains:** sessions and authentication; admin panel permissions; catalog prices; MCP tools (prompt injection through Claude Desktop; they only read or create proposals); MCP OAuth (tokens, authorization flow); proposal approval and rejection; audit log; secrets (OAuth signing secret, deploy credentials).
- **Contracts** (what an API receives or returns): `shared/` (zod schemas used by the Worker and React)
- **Migrations:** `migrations/` (D1 migrations with wrangler)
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

### all skills

- Write everything in English, but keep the file paths and the section names the skills expect. Status names: Draft (Borrador), Approved (Aprobado), In progress (En progreso), Done (Terminado), Blocked (Bloqueado), To write (Por redactar); for fixes: Reported (Reportado), Diagnosed (Diagnosticado), Converted (Convertido).

### explorar

### cambio

### spec

- Any spec that touches the parts table follows its contract in decision 010 (id UUID, name, brand, buy price, margin, sell price; nothing else).
- Any spec with screens reads its screen in `diseno/prototipo/` and the "departs from the decisions" table in `diseno/LEEME.md` first.

### fix

### seguridad

- Always review by hand, even if no scanner flags them: S-01 (auth on panel routes and `/mcp`), S-07 (MCP tools cannot modify the catalog; nothing under `src/worker/mcp/` imports `db/`), S-08 (approvals re-validated on the server, sell price recalculated), S-10 (proposal limits), S-13 (buy price and margin never public) and S-15 (OAuth tokens).

### publicar

- Before the first release: follow "One-time setup" in `docs/deploy.md` (D1 database id in `wrangler.jsonc`, API token, environment `production` with its secrets and reviewer, tag ruleset, `PRODUCTION_URL` variable). Later: the KV namespace and the OAuth secret if spec 017 needs them, and the admin user from the console (spec 002). There is no model API key (decision 017).
