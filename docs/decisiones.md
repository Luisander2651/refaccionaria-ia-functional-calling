# Decisions

Record of business and architecture decisions (serves as ADRs). Each one has a number, a date and who made it. A decision is never deleted: if another changes it, the new one says which one it changes.

Format of each decision:

```markdown
## NNN — Short title (YYYY-MM-DD)

Decided by: …

- **What was decided:** …
- **Why:** the problem it solves or what it improves.
- **Discarded alternatives:** which and why.
- **What changes:** relative to a previous decision (which) and which documents were updated.
- **For non-programmers:** in plain words, what is noticeable (or "nothing visible").
```

## 001 — We work with the odd plugin (2026-11-29)

Decided by: Mario Gutierrez.

- **What was decided:** changes go through `/odd:cambio`, which classifies them into four lanes (XS direct, S fix card, M mini-spec, L full spec). Specs are approved before coding; fixes are reproduced with a failing test before being corrected. Documents are written in English; file paths and profile section names keep the Spanish names the odd skills expect.
- **Why:** document the why of each change without making a small fix pay the ceremony of a full spec.
- **Discarded alternatives:** full spec for everything (too slow for small fixes); no documents (the cause of bugs and the why of rules gets lost).
- **What changes:** `docs/`, `.claude/odd.md` and the workflow section of `CLAUDE.md` are created.
- **For non-programmers:** nothing visible; the repo explains what was done and why.

## 002 — Stack and architecture (2026-11-29)

Decided by: Mario Gutierrez.

- **What was decided:**
  - A single Cloudflare Worker (free plan) with Hono + TypeScript serves the API and the React + Vite (TSX) frontend as static assets.
  - Database: Cloudflare D1 (SQLite). Bun for dependencies, scripts and tests; wrangler for development and deployment.
  - The agent runs inside the Worker with the Vercel AI SDK and function-calling tools (`buscar_producto`, `proponer_actualizacion`, `proponer_alta`). Model: Claude Haiku 5.5 (`claude-haiku-5-5`), retried with Claude Sonnet 5.5 (`claude-sonnet-5-5`) when the reading comes back with low confidence.
  - Note photos are processed in memory and not stored; if they are ever stored, they go to Cloudflare R2.
  - Price and new-product proposals live in tables separate from the catalog; every change is audited (who, when, old value, new value, source note).
  - Goal: zero infrastructure cost; the only spend is model usage.
- **Why:** one deployable unit on a free tier, with an agent that cannot touch the catalog without human confirmation.
- **Discarded alternatives:** —
- **What changes:** nothing previous; `docs/guia-tecnica.md` and `docs/funcionamiento.md` describe it.
- **For non-programmers:** the site and the admin panel live on Cloudflare at no infrastructure cost; the AI only suggests changes and the admin approves them.

## 003 — The Claude Design prototype is the screen reference (2026-11-29)

Decided by: Mario Gutierrez.

- **What was decided:** the Claude Design prototype (https://claude.ai/artifact/5Xqu3AzfhUEvTNQdH4WzUi#artboard-126d5bd587f6) is the reference for screens. If it clashes with a decision, the decision wins, and departing from it is a design change. Small improvements are expected as specs are written; each one is recorded as a design change.
- **Why:** screens follow one agreed reference instead of being reinvented per spec.
- **Discarded alternatives:** designing each screen inside its spec.
- **What changes:** `diseno/LEEME.md` is created; the copy is brought in with `/odd:diseno importar`.
- **For non-programmers:** the screens will look like the prototype, with small improvements.

## 004 — Buy price, profit margin and calculated sell price (2026-11-29)

Decided by: Mario Gutierrez.

- **What was decided:**
  - Every part has a **buy price**, a **profit margin percentage** and a **sell price**. The sell price is calculated by the server: `sell = buy × (1 + margin / 100)` (markup on cost, P-09), rounded as P-10 says.
  - The price on a purchase note is the part's **new buy price**.
  - New agent tool `calcular_precio_venta(part_id, new_buy_price)`: server code (not model arithmetic) that reads the part's registered margin and returns the new sell price. The agent calls it before `proponer_actualizacion`.
  - `proponer_actualizacion(part_id, new_buy_price, …)` stores the proposal with old/new buy price, margin used and old/new sell price. The server **recalculates** the sell price itself; the model never sends it.
  - A proposal is created when the note's buy price differs from the registered buy price.
  - On confirmation, the buy price and the sell price are updated together and both are audited.
  - Buy price and margin are internal: the public catalog only shows the sell price.
- **Why:** prices are set from the supplier's cost plus a known margin per part, instead of copying the note price as the sell price.
- **Discarded alternatives:** the model calculates the sell price (LLM arithmetic is not reliable and could be manipulated by the note text — S-07); a single global margin (each part has its own).
- **What changes:** decision 002 (the agent gains a fourth tool). Updated `funcionamiento.md` §4–§6, `guia-tecnica.md` §3–§4, `seguridad.md` (S-07, S-08, new S-13), `preguntas-abiertas.md` (P-01, P-09 to P-12) and the technical rules in `CLAUDE.md`.
- **For non-programmers:** each part stores what it cost and what percentage is added on top; when a new note comes in, the system proposes the new cost and the new sale price, and the admin approves them.

## 005 — No machine models: each part belongs to one brand; public search by name and brand (2026-11-29)

Decided by: Mario Gutierrez.

- **What was decided:**
  - Machine models and part–machine compatibility are removed from the system.
  - Each part belongs to exactly **one brand**, which is also its category (a single entity, "brand"; there is no separate category table).
  - The public catalog is searched **by name** and filtered **by brand**. The filters by machine model, system, part type and price range, and the public search by code or manufacturer part number, are removed.
  - The agent's `buscar_producto` still matches by name, code and synonyms / supplier codes, because notes use supplier names and codes; that search is internal to the panel.
  - `proponer_alta` suggests a brand (no machine).
- **Why:** simpler catalog that matches how parts are actually organized and searched.
- **Discarded alternatives:** keeping machine models as optional data (more to maintain with no use for now).
- **What changes:** the project brief (modules 1–3). The margin stays **per part** (decision 004): two parts of the same brand can have different margins (e.g. 10% and 40%); the brand carries no margin. Updated `funcionamiento.md` §4–§6, `guia-tecnica.md` §4, `preguntas-abiertas.md` (P-11) and `docs/specs/LEEME.md` (specs 005, 006, 007, 009, 010). The design prototype may show machine or other filters: departing from it is a design change covered by this decision.
- **For non-programmers:** customers look for a part by typing its name or choosing a brand; parts are no longer linked to specific machine models.

## 006 — No default margin; the admin sets it inside the new-product proposal (2026-11-29)

Decided by: Mario Gutierrez. Answers P-11.

- **What was decided:**
  - There is no default margin (neither global nor per brand).
  - The margin is a required field of every part, so an existing part always has one.
  - `proponer_alta` stores the proposal without a margin; the agent never suggests one.
  - In the "Possible new products" table the admin types the margin inside the proposal itself; the sell price is calculated from the buy price and that margin. A proposal without a margin shows "needs margin" and cannot be confirmed. The server validates the margin and recalculates the sell price on confirmation (S-08).
- **Why:** each part has its own margin (10%, 40%…), so any default would be wrong for most parts; the admin decides it once, when the part enters the catalog.
- **Discarded alternatives:** global default margin; default per brand; the agent suggesting a margin.
- **What changes:** closes P-11; completes decision 004. Updated `funcionamiento.md` §5 and §6, `preguntas-abiertas.md` and the spec index (013, 014).
- **For non-programmers:** when the AI finds a new product on a note, the admin writes its profit percentage right there before approving it.

## 007 — Adopt the new odd version: release by tag Action, CI and release specs (2026-11-29)

Decided by: Mario Gutierrez.

- **What was decided:**
  - The project adopts the updated odd plugin (`/odd:init adoptar`).
  - Production is released by **Action by tag**: pushing `vX.Y.Z` triggers a GitHub workflow that applies D1 migrations and deploys the Worker; never from a local machine.
  - Two base specs are added to Phase 0, right after 001: **015 CI** (tests, types, `bun audit`, Semgrep, a second scanner per P-13, Dependabot) and **016 Release**.
  - Spec numbers don't decide order; specs are never renumbered.
- **Why:** quality and security checks run on every PR without depending on someone remembering them; releases are repeatable and the Cloudflare credentials stay in GitHub, not on a laptop.
- **Discarded alternatives:** manual release from the local machine (easier to skip a step or use the wrong account).
- **What changes:** decision 001 (new plugin version). Updated `.claude/odd.md` (Publication), `docs/deploy.md` (release steps), `docs/specs/LEEME.md` (order rule, specs 015 and 016), `docs/preguntas-abiertas.md` (P-13).
- **For non-programmers:** every change is checked automatically before it is merged, and publishing a version is done by creating a version tag on GitHub.

## 008 — Security scanners in CI: Semgrep, gitleaks and OSV-Scanner (2026-11-29)

Decided by: Mario Gutierrez. Answers P-13.

- **What was decided:** the CI of spec 015 runs on every PR:
  - **Semgrep** (community edition): static analysis of the code.
  - **gitleaks:** secrets committed by mistake (Cloudflare token, Anthropic API key…), over the PR and the history.
  - **OSV-Scanner:** dependencies with known vulnerabilities, from `bun.lock`.
  - **Dependabot:** automatic update PRs for dependencies and for the workflow actions.
  - A critical or high finding fails the CI (same severity table as `seguridad.md`).
- **Why:** they cover code, secrets and dependencies, and are free for a private repo, keeping infrastructure cost at zero.
- **Discarded alternatives:** CodeQL (needs a paid GitHub plan on private repos); Snyk (monthly scan limits); SonarQube Cloud (free mainly for public repos); `bun audit` as the CI scanner (OSV-Scanner covers it; it can still be used locally). Free conditions to be confirmed when writing spec 015.
- **What changes:** closes P-13; completes decision 007. Updated `docs/specs/LEEME.md` (015), `docs/seguridad.md` (Pending) and `.claude/odd.md` (Automatic security).
- **For non-programmers:** every change is checked automatically for code mistakes, leaked passwords and outdated libraries before it is merged.
- **Note (2026-12-02):** the repo turned out to be public, where CodeQL is free. When approving spec 015, Mario kept this decision as it is.

## 009 — Security references updated: LLM Top 10 2026 and Agentic Top 10 (2026-11-29)

Decided by: Mario Gutierrez.

- **What was decided:** `docs/seguridad.md` references OWASP Top 10:2025 and ASVS 5.0.0 (both confirmed as current), the **OWASP Top 10 for LLM Applications 2026** (instead of 2025) and the **OWASP Top 10 for Agentic Applications 2026**. Codes updated: Excessive Agency LLM06 → LLM03:2026, Unbounded Consumption LLM10 → LLM06:2026, Improper Output Handling LLM10:2026 added to S-05, ASI01/ASI02 added to S-07. New threat S-14 (vulnerable or tampered dependencies, A03:2025) with minimum versions from current advisories. Cloudflare free-plan limits written into P-07.
- **Why:** the 2026 LLM edition renumbered the entries; the agent is exactly the kind of application the Agentic list covers; no threat covered supply chain, the third category of the Top 10:2025.
- **Discarded alternatives:** staying on the LLM 2025 edition.
- **What changes:** `docs/seguridad.md` (references, S-01, S-05, S-07, S-09, S-10, new S-14), `docs/preguntas-abiertas.md` (P-07), `docs/guia-tecnica.md` §6. The ASI01/ASI02 names come from secondary summaries; confirm them against the official document when writing spec 011.
- **For non-programmers:** the security checklist now follows the latest OWASP lists for AI applications and also checks the libraries the project uses.

## 010 — Parts table contract: only id, name, brand and prices (2026-11-29)

Decided by: Mario Gutierrez. Answers P-01 and P-08.

- **What was decided:**
  - A part has only: **id** (UUID), **name**, **brand** (decision 005), **buy price**, **margin %** and **sell price** calculated from them (decisions 004 and 006). Technical timestamps are allowed.
  - No internal code, manufacturer part number, supplier codes, synonyms, measurements, description or image. The purchase notes don't carry codes.
  - The agent extracts name, quantity and price from each line; `buscar_producto` matches by name only (tolerant to abbreviations and spelling), so doubtful matches are expected to be more common and go to the review table.
  - The supplier and the source note are kept on the proposal and in the audit log, not on the part.
  - The public catalog and the product page show name, brand and sell price.
- **Why:** the real notes only have the product name and price; fewer fields keep the catalog easy to maintain.
- **Discarded alternatives:** keeping codes, synonyms and measurements as optional fields (no data to fill them); images in R2 (P-08: not needed for now).
- **What changes:** closes P-01 and P-08 (images no longer apply). Brief and decision 005 (the agent no longer matches by code or synonyms). Updated `funcionamiento.md` §4–§6, `guia-tecnica.md` §4, `preguntas-abiertas.md`, the spec index (006, 008, 009, 010, 012, 013) and the design departures in `diseno/LEEME.md`.
- **For non-programmers:** each part is just its name, brand, cost, profit percentage and sale price; the catalog shows the name, brand and price.

## 011 — Sell price formula: markup on cost, VAT inside the margin, rounded up to $5, editable in proposals (2026-11-29)

Decided by: Mario Gutierrez. Answers P-09 and P-10; answers P-12 for proposals.

- **What was decided:**
  - **Formula (P-09):** markup on cost. `sell = buy × (1 + margin / 100)`.
  - **VAT (P-10):** the margin already includes the 16% VAT; the system does not add or split VAT. Example given by Mario: a 40% margin is 24% profit and 16% VAT. The note price is taken as written as the buy price.
  - **Rounding (P-10):** the result is rounded **up to the next multiple of $5** (a price that already is a multiple of $5 stays). In cents: `ceil(buy_cents × (100 + margin) / 100 / 500) × 500`.
    - $100 at 30% → $130.00 → **$130**; $1,237 at 35% → $1,669.95 → **$1,670**; $95 at 50% → $142.50 → **$145**.
  - **Edit in the proposal (P-12, proposals):** in both review tables (price updates and possible new products) the calculated sell price is a suggestion the admin can change before confirming (e.g. when the multiple of $5 is not enough). The typed value must be greater than zero and **not below the buy price**; the server validates it, and the audit log records that the sell price was set by hand and what the calculated value was.
  - The part's margin is not changed by an edited price; the next note recalculates from the margin again (and the admin can edit it again in that proposal).
- **Why:** prices end in round amounts, and the admin keeps the last word when the rounding falls short.
- **Discarded alternatives:** margin on sale price (P-09 option B); rounding to the cent or to the peso; handling VAT separately.
- **What changes:** closes P-09 and P-10; P-12 stays open only for typing the sell price from the admin panel (spec 008). Updated `funcionamiento.md` §5–§6, `guia-tecnica.md` §3–§4, `seguridad.md` (S-08), `preguntas-abiertas.md`, the spec index (006, 008, 012, 014) and `diseno/LEEME.md`.
- **For non-programmers:** the sale price is the cost plus the profit percentage (which already includes VAT), rounded up to the next $5; when reviewing the AI's proposals the admin can still type a different price.

## 012 — Margin or sell price: the admin types one and the other is calculated (2026-11-29)

Decided by: Mario Gutierrez. Answers P-12; completes decisions 006 and 011.

- **What was decided:**
  - There are no promotions.
  - When creating or editing a part by hand in the panel, the admin gives the buy price and **either** the margin **or** the sell price:
    - margin typed → sell price calculated (decision 011: markup on cost, rounded up to the next $5);
    - sell price typed → margin calculated: `margin = (sell − buy) / buy × 100`, rounded to two decimals; the typed sell price is stored exactly as typed (it is not rounded to $5). Example: buy $1,237, sell $1,700 → margin 37.43%, sell price $1,700.
    - In the form both fields are linked: the last one typed wins and the other is filled in.
  - The same applies inside a possible-new-product proposal: the admin types the margin or the sell price, and the other is calculated. A row with neither shows "needs margin".
  - The typed sell price must be greater than zero and not below the buy price (so the margin is never negative).
  - The stored margin is the one derived from the stored sell price (to two decimals); the next purchase note with a different buy price recalculates the sell price from that margin, rounded up to $5.
- **Why:** sometimes the admin thinks in final price and sometimes in percentage; either way the part keeps a margin for the next note.
- **Discarded alternatives:** margin always required as typed input (decision 006 as first written); keeping a hand-typed sell price that doesn't match the margin.
- **What changes:** closes P-12. Decision 006 (the margin can come from the typed sell price) and decision 011 (in proposals, a typed sell price also recalculates the margin of a new product; in price updates it doesn't change the part's margin). Updated `funcionamiento.md` §5–§6, `guia-tecnica.md` §3, `preguntas-abiertas.md`, the spec index (008) and `diseno/LEEME.md`.
- **For non-programmers:** when adding a part, write the profit percentage or the sale price; the system calculates the other one.

## 013 — Adopt odd's architecture document (2026-11-29)

Decided by: Mario Gutierrez.

- **What was decided:** the project adopts the new odd version (`/odd:init adoptar`) and its `docs/arquitectura.md`: components, layers with dependency rules **A-1 to A-6**, main flows (login, note → agent → proposals, confirmation, release), integrations and deployment. Specs now state which components they touch.
  - A-1 routes → services → data access; A-2 one pure price function; A-3 agent tools never call catalog-writing services; A-4 only admin actions write the catalog, batched with the audit log; A-5 public schemas without cost or margin; A-6 shared zod contracts.
- **Why:** the boundaries that protect prices and the catalog (the agent only proposes, the server calculates) become rules that can be checked in each diff.
- **Discarded alternatives:** keeping the structure only in `guia-tecnica.md` §2.
- **What changes:** decision 001 (new plugin version). New `docs/arquitectura.md`; updated `CLAUDE.md` (what to read), `.claude/odd.md` (skills, documents), `guia-tecnica.md` §2 and §7, and both spec templates (Architecture section). Folder names are to be confirmed in spec 001.
- **For non-programmers:** there is now a map of the system's pieces, with diagrams that GitHub shows directly.

## 014 — Measure the consumption of each command, spec and fix (2026-12-02)

Decided by: Mario Gutierrez.

- **What was decided:** the project adopts odd 0.2.0 (`/odd:init adoptar`). Its hooks record, with no manual step, the tokens per model, who used them (main session or each agent), active minutes and estimated cost in USD: per odd command in `docs/consumo.md`, and per `spec/…` or `fix/…` branch in a "Consumption" section of its document. Prices come from `.claude/odd-precios.json`, taken from the official Anthropic pricing page (platform.claude.com/docs/en/about-claude/pricing) on 2026-12-02.
- **Why:** to know what each spec costs in model usage and whether delegating to cheaper agents pays off; the project's only spend is model usage.
- **Discarded alternatives:** tokens and minutes only, without cost.
- **What changes:** decision 001 (new plugin version). New "Consumption" section in `.claude/odd.md`; "Consumption" section at the end of both spec templates and of the fix template; new `.claude/odd-precios.json`. When Anthropic changes its prices, that file is updated with the new date. The cost is an estimate at API prices and only counts sessions on the computer where the work was done.
- **For non-programmers:** each spec will now say how much model usage it took and roughly how much it cost.

## 015 — Design fonts are self-hosted (2026-12-02)

Decided by: Mario Gutierrez (approving spec 001).

- **What was decided:** Baloo 2 and Nunito Sans are installed as npm packages (`@fontsource/…`) and served from the Worker's static assets, not loaded from Google Fonts. The CSP allows only `'self'` for fonts and styles.
- **Why:** a strict CSP with no third-party origins, no visitor IPs sent to Google, one less external service, and it stays at zero cost.
- **Discarded alternatives:** `<link>` to Google Fonts (CSP must allow two Google domains; depends on an outside service).
- **What changes:** profile "Colors and font"; `arquitectura.md` §1 and §5 (Google Fonts removed). It is a technical departure from how the design loads the fonts, not from how the screens look.
- **For non-programmers:** the site looks the same; the fonts come from our own server.

## 016 — Biome for lint and format (2026-12-02)

Decided by: Mario Gutierrez (approving spec 001).

- **What was decided:** Biome is the project's linter and formatter, configured in spec 001 so all code starts formatted; spec 015 runs it in CI.
- **Why:** one fast tool for both jobs, with little configuration.
- **Discarded alternatives:** ESLint + Prettier (two tools, more configuration); leaving the choice to spec 015 (code written before it would need a mass reformat).
- **What changes:** profile commands (Lint and Format); spec 001 gains CA-13.
- **For non-programmers:** nothing visible; the code follows one consistent style.

## 017 — The AI works through an MCP server for Claude Desktop, not an agent on the API (2026-12-04)

Decided by: Mario Gutierrez, in the exploration of 2026-12-04.

- **What was decided:**
  - There is no agent inside the Worker: no Anthropic API client, no API key, no AI SDK and no tool-calling loop of our own.
  - Instead, the Worker exposes a **remote MCP server** at `/mcp` (Streamable HTTP). The admin adds it to **Claude Desktop** as a custom connector and uses it with their Claude subscription.
  - The AI never touches the database: it only calls tools, and each tool calls a service. Read tools: `buscar_refaccion`, `obtener_detalle`, `listar_propuestas`. Proposal tools: `proponer_cambio_precio` (single or batch), `proponer_alta`, `proponer_baja` (rules in decision 018).
  - Note photos and price lists are given to Claude Desktop; they never reach our server.
  - Write tools never apply changes: they create pending proposals that the admin approves or rejects in the admin app.
  - The MCP installation steps are documented in `docs/mcp-instalacion.md` (written by the MCP base spec).
- **Why:** no dependency on the Anthropic API or its per-token cost; the admin already has a Claude subscription and can talk to the catalog in plain language ("raise brand X rollers 10%"), not only through note photos.
- **Discarded alternatives:** keeping the agent on the API (decision 002; adds the only variable cost and a key to protect); a local stdio MCP server on the admin's PC calling our API with a token (needs Node and an install on every computer; the token lives in a config file).
- **What changes:** decision 002 (agent, AI SDK, Haiku/Sonnet models and API key removed); decision 004 (the `calcular_precio_venta` tool is removed: proposal tools return the calculated price; the server still calculates every price); decision 005 (`buscar_producto` becomes `buscar_refaccion`). Closes P-05 and P-06 (no longer apply). Updated `funcionamiento.md` §1, §2 and §6, `arquitectura.md`, `guia-tecnica.md` §1–§4 and §6, `seguridad.md` (S-01, S-07, S-09, S-10, S-11, new S-15), `preguntas-abiertas.md`, the profile (project, risk, publicar), `CLAUDE.md` and the spec index (011, 012, 013 no longer apply; new 017, 018, 019; 014 grows).
- **For non-programmers:** the AI is now used from the Claude Desktop app the admin already pays for. It can look up parts and suggest changes, but every change still waits for the admin to approve it in the panel.

## 018 — Proposal types and their rules (2026-12-04)

Decided by: Mario Gutierrez, in the exploration of 2026-12-04.

- **What was decided:**
  - Three proposal types: **price change**, **new product** and **deactivation**. Every proposal stores the current value (read by the server when it is created), the proposed value, a required reason and an origin.
  - **Origin:** a bounded text sent by Claude ("Note Supplier X 2026-12-01", "admin order") plus a stamp the server adds and Claude can't change: channel (MCP), admin and timestamp.
  - **Price change:** each proposal says whether it changes the **buy price** (the sell price is recalculated from the part's margin, decision 011) or the **sell price** (rounded up to $5, margin derived, decision 012). Claude sends a percentage or an absolute value and **the server does the arithmetic**; the model never calculates a price. If the admin's order is ambiguous, Claude asks which price.
  - **Batch:** a change over several parts creates one proposal per part grouped in a **batch** with one origin; the admin approves the whole batch or row by row.
  - **Superseded:** a new proposal for the same part and the same kind of change marks the older pending one as **superseded** (kept, not deleted); only the newest can be approved.
  - **New product:** same as decision 006: no margin; the admin types the margin or the sell price when approving.
  - **Deactivation:** see decision 019.
  - **Reject:** changes nothing in the catalog; the proposal is marked rejected with who and when.
  - Out of scope: stock (`proponer_cambio_stock` was asked for and left out, so decision 010 and `funcionamiento.md` §7 stay); a separate supplier-price-list import tool (a list is handled with the batch price change and `proponer_alta`).
- **Why:** the admin can review a mass change as one unit without losing per-part control, and two pending prices for the same part can never both be applied.
- **Discarded alternatives:** a tool that always changes the buy price or always the sell price (each fits only half of the orders); batches approved only whole or only row by row; rejecting a new proposal when one is pending; structured origin fields (supplier, document date) for now.
- **What changes:** decision 004 (a price change can also start from the sell price, as in decision 012) and the price/new-product proposal flow of `funcionamiento.md` §6. Updated `funcionamiento.md` §6, `guia-tecnica.md` §4 and `arquitectura.md` §4.
- **For non-programmers:** "raise brand X 10%" makes one batch with one line per part; the admin approves everything or line by line, and nothing changes until then.

## 019 — Removing a part deactivates it (2026-12-04)

Decided by: Mario Gutierrez, in the exploration of 2026-12-04.

- **What was decided:** approving a deactivation proposal (`proponer_baja`) marks the part **inactive**: it leaves the public catalog, keeps its audit history and can be reactivated from the panel. The parts table gains a technical `active` flag.
- **Why:** the audit log keeps pointing to an existing part, and a mistaken removal is undone with one click.
- **Discarded alternatives:** deleting the row (the part can't be recovered and history points to nothing).
- **What changes:** decision 010 (the parts contract gains the technical `active` flag; it is not a business field and is never public). Updated `funcionamiento.md` §4–§6, `guia-tecnica.md` §4 and the spec index (008, 009 respect inactive parts).
- **For non-programmers:** a removed part disappears from the catalog but can be brought back.

## 020 — MCP access by OAuth with the admin login, and proposal limits (2026-12-04)

Decided by: Mario Gutierrez, in the exploration of 2026-12-04.

- **What was decided:**
  - Claude Desktop connects to `/mcp` with **OAuth**: when connecting, it opens our admin login page; the tokens are short-lived, bound to the admin, revocable from the panel and stored hashed. Without a valid token `/mcp` answers 401.
  - Every proposal is recorded in the name of the admin who owns the token.
  - Limits: at most **200 lines per batch call** and **1,000 new proposals per day per admin**; over the limit the tool answers an error and creates nothing.
- **Why:** Claude Desktop's custom connectors use OAuth; reusing the admin login means no extra password and a stolen token can be revoked. The limits stop a mistake or an injected instruction (for example, text in a note photo) from flooding the proposals.
- **Discarded alternatives:** a long token generated in the panel and pasted into the configuration (stays in plain text on the PC); per-call limit only; no limits.
- **What changes:** P-04 (the agent's rate limit becomes these MCP limits). Updated `funcionamiento.md` §2 and §6, `arquitectura.md`, `seguridad.md` (S-01, S-10, new S-15) and the profile (high-risk domains).
- **For non-programmers:** to connect Claude Desktop the admin logs in once with their panel password; access can be cut from the panel at any time.

## 021 — Release details: Time Travel restore point, approval in GitHub, no staging, workers.dev with HSTS (2026-12-04)

Decided by: Mario Gutierrez (approving spec 016).

- **What was decided:**
  - **Restore point:** before applying migrations, the release workflow records the D1 Time Travel bookmark of the production database and writes it to the run summary. Restoring is `wrangler d1 time-travel restore refacciones --bookmark=<bookmark>`, with Mario's approval. Time Travel is always on, keeps 7 days on the free plan and costs nothing.
  - **Approval:** the deploy job uses the GitHub environment `production`, whose secrets are the Cloudflare API token and account id, with Mario as required reviewer. Only admins can create `v*` tags (tag ruleset).
  - **No staging** for now: local and production only.
  - **Address:** production lives on `refacciones-tortilleras.<account>.workers.dev`; every response carries `Strict-Transport-Security: max-age=31536000` (no `includeSubDomains`, no `preload`).
- **Why:** the repo is public, so a database export uploaded as a workflow artifact could be downloaded by anyone (it holds password hashes and buy prices); Time Travel keeps the data inside Cloudflare. The approval step means a tag pushed by mistake, or by a stolen account, doesn't deploy alone. A staging copy adds secrets and upkeep with no real data to protect yet. A custom domain costs money (zero-cost rule).
- **Discarded alternatives:** exporting the database in the workflow as an encrypted artifact (a key to look after); manual export before the tag (depends on remembering it); staging deployed on every push to `main`; deploying on the tag with no approval; a custom domain now.
- **What changes:** decision 007 (completes how the release runs). `docs/deploy.md` (release and revert steps), `arquitectura.md` §4.5 and §6, `seguridad.md` (new S-16; the HSTS item leaves "Pending"), profile (Remote database, publicar rules). Staging and a custom domain each come with their own decision.
- **For non-programmers:** to publish, Mario creates a version tag and then approves the release on GitHub. Before touching the database, the release notes a point to go back to, kept for 7 days.

## 022 — Admin login: lockout by email + IP, 8 h sessions, PBKDF2 sized to the free plan, admin script (2026-12-04)

Decided by: Mario Gutierrez (approving spec 002). Answers P-02 and P-03; answers the hashing part of P-07.

- **What was decided:**
  - **Lockout (P-02):** counted by **typed email + IP**: 5 failures in 15 minutes lock that pair for 15 minutes, even with the right password; a success resets the count.
  - **Remaining attempts:** the login error says how many attempts are left ("Te quedan N intentos…"), as the design shows. It is counted by the typed email, whether it exists or not, so it doesn't reveal which emails exist.
  - **Session (P-03):** 8 hours at most from login, or 1 hour without use. Random 32-byte token in the `__Host-session` cookie (`HttpOnly; Secure; SameSite=Strict`), stored only as its SHA-256.
  - **Passwords (P-07, hashing):** PBKDF2-SHA256 with a 16-byte random salt, starting at **50,000 iterations**, stored with each hash so the count can be raised later. Measured on 2026-12-04: about 13 ms per hash at 100,000 iterations (the Workers maximum) and 7 ms at 60,000, against the free plan's 10 ms of CPU. The CPU of a production login is checked with `wrangler tail` after the next release; if it doesn't fit, the count is lowered with a new decision.
  - **Admins from the console:** `scripts/create-admin.ts` creates an admin or resets its password, generating a random 24-character password that it prints once. Locally it uses the local D1; for production it uses the D1 HTTP API with bound parameters and the Cloudflare token from the shell. Resetting revokes the admin's sessions.
- **Why:** with a single admin, locking the account itself would let anyone keep the admin out; locking by email + IP stops guessing from one place, and spec 003's rate limit stops it from many. Fewer iterations than OWASP's 600,000 are offset by long generated passwords, which can't be guessed even from a leaked hash, and keep the login inside the free plan.
- **Discarded alternatives:** lockout by account and by IP (the previous P-02 assumption); hiding the remaining attempts; 100,000 iterations and the paid plan if needed; 12 h / 2 h sessions; building SQL text in the admin script.
- **What changes:** closes P-02 and P-03. Updated `funcionamiento.md` §3, `arquitectura.md` §4.1, `preguntas-abiertas.md` and the spec index (002).
- **For non-programmers:** the admin logs in with a long password the system generates; after 5 mistakes from the same place, that place waits 15 minutes; the session lasts a work day.

## 023 — Design change: the login follows the "Sello pintado" design, with two departures (2026-12-04)

Decided by: Mario Gutierrez.

- **What was decided:**
  - The "Inicio de sesión" screen follows the new copy of the design (`diseno/prototipo/Acceso.dc.html`, "Sello pintado", brought in on 2026-12-04):
    - the painted seal "Por su color y sabor · Siempre será la mejor";
    - the card with a black border and a yellow shadow;
    - the red brand tag;
    - the button "Entrar al panel" and the show-password button;
    - the note "Tu sesión se cierra sola tras un rato sin uso…";
    - the checkered strip.
  - Two departures from that design:
    - the title stays **"Acceso al panel"** (the design says "¡Qué gusto verte!");
    - the brand tag says **"Refaccionaria Gutiérrez"** (the design says "Gutiérrez").
  - The behavior doesn't change (decision 022): remaining attempts and the 15-minute lockout are shown as before.
- **Why:** Mario prefers the new look; the title keeps saying plainly what the page is, and the tag carries the business's full name.
- **Discarded alternatives:** keeping the first design; taking the new design word for word.
- **What changes:** decision 003 (one screen of the reference changed). Updated `diseno/LEEME.md` (screens, departures, copies), the profile's design copy date and spec 002 (Screens, CA-11). The other screens still show the "Juquilita" brand of the first copy; the brand on the rest of the site is decided when their specs come (P-17).
- **For non-programmers:** the login page has the new look, with the title "Acceso al panel" and the name "Refaccionaria Gutiérrez".

## 024 — Drizzle ORM for D1 data access; drizzle-kit generates migrations, wrangler applies them (2026-12-04)

Decided by: Mario Gutierrez (approving spec 020).

- **What was decided:**
  - **Queries:** every D1 query uses Drizzle ORM's query builder (`drizzle-orm` ≥ 0.45.2) inside `src/worker/db/`. Raw SQL is allowed only through Drizzle's `sql` template tag, which binds values as parameters. `sql.raw()`, `sql.identifier()` and SQL built from strings with any input are never used. Dynamic sorting and filters map to schema columns through allow-lists.
  - **Schema and migrations:** the schema lives in `src/worker/db/schema.ts`. `drizzle-kit generate` writes the migration `.sql` files into `migrations/`, and `wrangler d1 migrations apply` keeps applying them, locally and in the release workflow (decision 021 doesn't change). drizzle-kit never connects to a database (`migrate`, `push` and Studio are not used).
  - **Contracts:** the zod contracts in `shared/` stay hand-written (A-6); no drizzle-zod, so public schemas keep listing allowed fields one by one (S-13).
  - **Existing code:** the data access of spec 002 and `scripts/create-admin.ts` move to Drizzle in spec 020, with no change in behavior.
- **Why:** typed queries and row types that come from one schema, and generated migrations, before the catalog tables (spec 006 and later) multiply the queries; wrangler keeps applying the files so the release and its restore point stay as they are.
- **Discarded alternatives:** keeping hand-written `prepare().bind()` (no types from the schema, hand-written migrations); `drizzle-kit migrate` (the release workflow would change and drizzle-kit would need the Cloudflare token); Drizzle only for new tables (two styles side by side); drizzle-zod (easy to leak the buy price in a public schema).
- **What changes:** decision 002 (stack: data access with Drizzle). The technical rule "always `prepare(...).bind(...)`" in `CLAUDE.md`, `guia-tecnica.md` §3 and `seguridad.md` S-06 is replaced by the rule above. Also updated: `guia-tecnica.md` §1, §2 and §6, `arquitectura.md` §2, `seguridad.md` S-14 (minimum version), the profile (Migrations) and the spec index (020).
- **For non-programmers:** nothing visible; the code talks to the database through a library that checks the queries' types and writes the database changes.

## 025 — Design change: no seal on the login on narrow screens; the session goes in the panel's side navigation (2026-12-08)

Decided by: Mario Gutierrez, when approving spec 021.

- **What was decided:**
  - **Login:** below 900 px wide (where the seal and the card no longer fit side by side) the seal is hidden and only the card shows. The design puts the seal above the card on mobile.
  - **Panel:** the yellow top bar shows only the store name. The admin's email and "Cerrar sesión" go at the end of the side navigation, at every width. The design puts them at the right of the top bar.
  - The side navigation is built now with only "Ver catálogo público" and the session block; each section (Refacciones, Marcas, Conexiones MCP, Propuestas, Bitácora) is added by the spec that builds its screen.
  - On narrow screens the side navigation sits above the content, always visible, as in the design (no hamburger menu).
- **Why:** on a phone the seal pushed the form below the fold; the admin prefers to keep the top bar clean and have the session with the navigation.
- **Discarded alternatives:** putting every section in the navigation now, disabled or "Próximamente"; waiting for spec 008 to build the navigation; moving the session only on mobile; a hamburger menu.
- **What changes:** decision 003 (two departures from the reference). Updated `diseno/LEEME.md` (departures table and the spec column) and spec 002 is unchanged (its screens are adjusted by spec 021).
- **For non-programmers:** on a phone the login shows only the form; in the panel, the email and "Cerrar sesión" are in the side menu instead of the top bar.

## 026 — Request rate limits with the Workers Rate Limiting binding (2026-12-08)

Decided by: Mario Gutierrez, answering P-04 while spec 003 was drafted and approving the spec.

- **What was decided:**
  - Request counters live in the Cloudflare **Workers Rate Limiting** binding: no table, no D1 writes, a 60-second window. Counts are approximate and per Cloudflare location, not one worldwide count.
  - Counted per client IP (`CF-Connecting-IP`); an IPv6 address by its /64 block, so a client can't skip the limit by changing addresses inside its block (security review of spec 003).
  - Limits per 60 s: **10 logins per IP**; **120 requests per IP** for the rest of `/api/*` (except `/api/catalog/*`: 30, decision 038); **60 requests per token** for `/mcp` (applied in spec 017).
  - Over the limit: 429 `{ "error": "rate_limited" }` with `Retry-After: 60`, checked before the Origin check, the body and any service.
  - If the binding is missing or fails, the request goes on and a log line says so (fail open); the login lockout (decision 022) still protects passwords.
  - Design addition: the login screen shows "Demasiados intentos seguidos. Espera un minuto y vuelve a intentarlo." in the same amber box as the lockout; the design has no such state.
- **Why:** zero cost and no D1 writes per request (the free plan has 100,000 a day); an exact limit isn't needed, only a bound on what one source can spend.
- **Note (2026-12-09, decision 041):** in production these limits turned out to be best effort; one source got well past them.
- **Discarded alternatives:** counters in D1 (exact and global, but one write per request and a migration); in-memory per isolate (each instance counts alone, almost no protection); stricter numbers (5 / 60 / 30).
- **Assumption:** the binding is available on Workers Free at no cost (Cloudflare's page doesn't say). Confirmed at the next release's deploy; if refused, nothing else changed in production and the fallback (login counters in D1) needs a new decision.
- **What changes:** `arquitectura.md` (§4.1 login flow, §5 integrations), `seguridad.md` (S-02, S-10, Pending), `guia-tecnica.md` §6, P-04 answered; spec 003.
- **For non-programmers:** someone trying many logins from one place gets "wait a minute" after 10 tries in a minute; the rest of the site allows 120 requests a minute per visitor.

## 027 — PBKDF2 down to 25,000 iterations; passwords are rehashed at login (2026-12-08)

Decided by: Mario Gutierrez, approving fix 001.

- **What was decided:**
  - PBKDF2-SHA256 for admin passwords goes from 50,000 to **25,000 iterations** (decision 022 said: if a production login doesn't fit the 10 ms of CPU, the count is lowered with a new decision).
  - After a correct password, if the stored hash has a different count than the current one, the password is hashed again with a new salt and the current count and saved. Sessions are not revoked. The same path works if the count is raised some day.
- **Why:** after release 0.2.0, `wrangler tail` showed production logins at 11–18 ms of CPU (fix 001). The 50,000 had been sized on the development machine. Passwords are generated with 24 random characters (144 bits), so 25,000 iterations keep a leaked hash impractical to crack.
- **Discarded alternatives:** resetting the existing admin's password with the script instead of rehashing; moving the database or the auth to Supabase (it doesn't remove the Worker's CPU limit and loses the free restore point).
- **Effects, once per admin:** the first login after the release costs the old verify plus the new hash (about 1.5×); until then, a wrong password for that email takes longer than one for an unknown email. Both end at that admin's first login.
- **What changes:** decision 022 (the count); `src/worker/services/password.ts`, `src/worker/services/auth.ts`, `src/worker/db/admins.ts`; spec 002 (CA-12 note); `docs/funcionamiento.md` if it names the count.
- **For non-programmers:** logging in to the panel costs less server time, so it fits the free plan; the admin doesn't need to change the password.

## 028 — Accept the login's CPU over the free plan's 10 ms, and watch it (2026-12-08)

Decided by: Mario Gutierrez, after the measurements of release 0.2.1.

- **What was decided:**
  - The admin login's CPU over 10 ms is accepted as a low risk (`seguridad.md`, "Accepted risks"). PBKDF2 stays at 25,000 iterations (decision 027).
  - It is watched: after each release, and whenever the admin reports a failed login, the Worker logs are checked for "exceeded CPU" (error 1102). If it appears, the work starts again from the options below.
- **Why:** with 25,000 iterations (0.2.1) a correct login measured 14–22 ms of CPU (median 17 ms, 7 samples), against 13–18 ms at 50,000 (0.2.0); `me` and `logout`, which also go through Drizzle, D1 and the rate limit, take 1–4 ms. Halving the iterations didn't lower the login, so the iteration count isn't what drives it, and the Worker can't measure its own CPU (the clock stops while code runs). Cloudflare cut none of ~30 production logins, including one at 38 ms. One admin; login limited to 10 per minute per IP.
- **Discarded alternatives:** lowering the iterations further (10,000): the data say it probably wouldn't help, and it weakens the hash; diagnosing piece by piece in production (a release per experiment) for a problem that has no effect today; moving to another provider (talked about the same day; it doesn't remove the Worker's CPU limit).
- **If it has to be revisited:** isolate the login's pieces one at a time in a spec (hash, login-attempt queries, session insert), or move password checking off the Worker.
- **What changes:** `seguridad.md` (Accepted risks); fix 001 and spec 002 (CA-12 notes).
- **For non-programmers:** the panel login uses a bit more server time than the free plan's stated limit, but Cloudflare isn't stopping it; it is watched, and acted on if logins start failing.

## 029 — Audit log: append-only in the database; design change for the "Bitácora" screen (2026-12-08)

Decided by: Mario Gutierrez, approving spec 004.

- **What was decided:**
  - The audit log is one table, `audit_log`, that the database itself keeps append-only: triggers refuse any `UPDATE` or `DELETE`. Entries are written only through `auditStatement`, which returns the insert for the caller's own D1 batch, so a catalog change and its entry are saved together or not at all (A-4, S-12).
  - Each entry: when, admin (id and email snapshot), kind (`price`, `create`, `edit`, `deactivate`, `reactivate`), part (id and name snapshot), old and new values as JSON with a fixed set of keys (prices in cents, margin in hundredths of a percent), origin (`manual` or `proposal`, with the proposal id and Claude's origin text). Kept forever.
  - No foreign key to `parts` (it doesn't exist yet and SQLite can't add one later without rebuilding the table).
  - Design change, screen "Bitácora": no "Exportar CSV"; "Eliminación" becomes "Desactivación" and "Reactivación" is added (decision 019); origin "Nota de compra" becomes "Propuesta de Claude" with its origin text (decisions 017, 018); no part codes (decision 010); the admin shown by email.
- **Why:** a price must be traceable to who changed it, when, from what to what and from which proposal; an audit trail that the application could edit would not prove anything. CSV export isn't needed yet.
- **Discarded alternatives:** append-only only by convention in the code (a bug or a future route could change entries); CSV export now (later through `/odd:cambio`, escaping formula cells).
- **What changes:** spec 004; `diseno/LEEME.md` (departures); `guia-tecnica.md` (custom migrations for triggers); `seguridad.md` (S-12).
- **For non-programmers:** the panel gets a "Bitácora" page listing every catalog change; nobody, not even the system, can edit or delete what it records.

## 030 — Brand names: the same brand ignoring capitals, accents and spaces (2026-12-08)

Decided by: Mario Gutierrez, while spec 005 was drafted and when approving it.

- **What was decided:** two brand names are the same brand when they only differ in capitals, accents or spaces ("Lenin", "lenin", "LENÍN" and " Lenin " are one brand). Each brand stores its name as typed (trimmed, inner spaces collapsed, 1–60 characters) and a comparison key (lowercase, without accents); the key is unique in the database. Renaming a brand to the same key with another spelling is allowed.
- **Why:** avoid duplicate brands from how a name was typed, above all when Claude suggests a brand from a supplier's note (P-15).
- **Discarded alternatives:** ignoring only capitals ("Lenin" and "Lenín" would be two brands); exact names (allows "Celorio" and "celorio").
- **What changes:** spec 005; specs 007, 014 and 019 match brands by this key.
- **For non-programmers:** the system won't let you create "lenín" if "Lenin" already exists.

## 031 — Parts table and price limits, rounding and storage (2026-12-08)

Decided by: Mario Gutierrez, approving spec 006.

- **What was decided:**
  - Parts store prices as integer cents (`buy_cents`, `sell_cents`) and the margin as integer hundredths of a percent (`margin_bp`: 35.5 % → 3550), with an `active` flag and a foreign key to the brand. The database refuses a buy price of 0 or less, a negative margin and a sell price below the buy price.
  - Limits: buy and sell price from $0.01 to $1,000,000.00; margin from 0 % to 1,000 %; changes by percentage from −90 % to +1,000 %. Anything out of range is refused, never clamped.
  - Rounding: the sell price from a margin or from a percentage is rounded **up** to the next multiple of $5 (decision 011); the margin derived from a sell price is rounded to two decimals, half up (decision 012); a buy price changed by a percentage is rounded to the cent, half up. A sell price given as an absolute value is kept as given.
  - All price rules live in `shared/pricing.ts` as pure integer functions. The server recalculates with them on every write; the panel may use them to preview.
- **Why:** money without floating-point errors; one place for every price rule (decision 004); limits wide enough for any tortilla-machine part and narrow enough to catch typos and runaway percentages.
- **Discarded alternatives:** storing pesos with decimals or the margin as a float; clamping out-of-range values.
- **What changes:** spec 006; `guia-tecnica.md` §4 (column names); `funcionamiento.md` §5 (limits).
- **For non-programmers:** prices go from one cent to a million pesos and margins up to 1,000 %; anything outside that is refused so a typo can't slip into the catalog.

## 032 — Parts in the panel: stale edits refused; design change for "Refacciones" and "Editar refacción" (2026-12-08)

Decided by: Mario Gutierrez, approving spec 008.

- **What was decided:**
  - Every edit, deactivation and reactivation of a part carries the `updatedAt` the admin saw; if the part changed since, the request is refused (409 `stale`) and neither the change nor an audit entry is written. The audit insert is conditional on the update having happened, in the same batch (A-4).
  - Parts are never deleted from the panel (decision 019); a no-op edit writes nothing.
  - The list keeps the design's quick price edit ("Editando precio"), with buy price and margin or sell price and a live preview (Mario, 2026-12-08).
  - Design change: no codes, part numbers, systems, part types, synonyms, measurements, machines or photo (decision 010); buy price + margin or sell price instead of one "Precio vigente" (decisions 004, 012); "Eliminar" becomes "Desactivar"/"Reactivar" (decision 019); filters Buscar, Marca, Estado and Ordenar (no "Sistema"); no proposals banner and no "Ver ficha pública" until specs 014 and 010.
- **Why:** an audit entry must record the value that was really replaced; with two people (or two tabs) editing, the second save would otherwise log a wrong "old value".
- **Discarded alternatives:** last write wins; editing the price only in the part's page.
- **What changes:** spec 008; `db/audit.ts` gains a guarded insert; `diseno/LEEME.md`.
- **For non-programmers:** if someone else changed a part while you were editing it, the system asks you to reload instead of overwriting.

## 033 — Design change: the panel header shows the design's logo with the brand tag "Refaccionaria Gutiérrez" (2026-12-08)

Decided by: Mario Gutierrez, in fix 002.

- **What was decided:** the panel's yellow bar shows the design's logo (tortilla seal), the red tag "Refaccionaria Gutiérrez" and below it "PANEL DE ADMINISTRACIÓN". The design says "Juquilita".
- **Why:** the same brand the login shows (decision 023); the panel and the login look like one product.
- **Discarded alternatives:** "Juquilita" as in the design (different from the login); "Refacciones Tortilleras" (the previous plain text).
- **What changes:** decision 025 ("store name only" now means logo + brand tag + panel line); `diseno/LEEME.md` departures table.
- **For non-programmers:** the panel's top bar now has the logo and the same name as the login page.

## 034 — Design change: the design's "Versión 2 (rotulado)" is the reference, with a written design system (2026-12-08)

Decided by: Mario Gutierrez, with `/odd:diseno actualizar`.

- **What was decided:**
  - The page "Versión 2 (rotulado)" of the Claude Design prototype replaces "Versión 1" as the screen reference (`diseno/prototipo/V2-*.dc.html`).
  - `diseno/sistema-de-diseno.md` (version 1 · Rotulado) is the reviewed version of those files: screens follow it. If it and the design files disagree, the system wins; if it and a decision disagree, the decision wins.
  - **Panel on phones:** the sections go in a bottom tab bar (as v2), replacing "the side navigation sits above the content" of decision 025. From 1024 px, a side bar with the session (avatar, name, email) at the top and "Cerrar sesión" at the bottom; that keeps decision 025's "session in the side navigation".
  - **Brand and login text:** the brand is "Gutiérrez" (login card and panel top bar) and the login title is "¡Qué gusto verte!", as in v2. This replaces the texts of decisions 023 ("Acceso al panel", "Refaccionaria Gutiérrez") and 033.
  - **Public catalog:** v2 calls it "Consulta de precios" with texts for the counter; it stays the **public** catalog, with texts for any customer (spec 009).
  - **Vocabulary:** "refacción" in the panel, "pieza" in public pages and counts.
  - Departures that still hold (decisions 004, 005, 010, 017, 019, 029) are listed in `diseno/LEEME.md`.
- **Why:** a more legible, sign-like look for a parts counter, and one written set of tokens and components so screens stop drifting from the design (fix 002).
- **Discarded alternatives:** keeping both versions in the repo (v1 stays in git history); the menu above the content on phones; keeping "Acceso al panel" / "Refaccionaria Gutiérrez"; turning the catalog into a counter tool.
- **What changes:** decisions 023, 025 (navigation on phones) and 033 (texts); `diseno/LEEME.md`; `.claude/odd.md` (Design). The done screens (specs 002/021, 004, 007, 008) no longer match the design: one new spec moves them to design system v1. Specs 009, 010 and 014 are written against v2.
- **For non-programmers:** the site gets a new look (black and yellow, condensed letters, big prices). On a phone the panel's menu moves to buttons at the bottom of the screen. The store name shown is "Gutiérrez".

## 035 — The project adopts the updated odd plugin: design system as a second design source (2026-12-08)

Decided by: Mario Gutierrez, with `/odd:init adoptar`.

- **What was decided:** the project follows the updated odd plugin. What changed: the design system (`diseno/sistema-de-diseno.md`, decision 034) is registered in the profile as the reviewed design source; `CLAUDE.md` and the spec templates (full and mini) cite it next to the design files; the project's own "compare each screen with its board" rule (fix 002) is dropped from the profile because the plugin's spec skill now has a design review step; the rule that keeps the system's pieces in shared CSS stays.
- **Why:** after fix 002, keep screens tied to one written set of tokens and components, checked by the workflow instead of by memory.
- **Discarded alternatives:** keeping the project rule next to the plugin's step (two versions of the same check).
- **What changes:** `.claude/odd.md` (Design, spec rules), `CLAUDE.md`, `docs/specs/plantilla.md`, `docs/specs/plantilla-mini.md`.
- **For non-programmers:** every new screen now has to say which parts of the design system it uses, and it is checked against it before it is merged.

## 036 — Design change: the built screens on design system v1, with four departures (2026-12-08)

Decided by: Mario Gutierrez, approving spec 022.

- **What was decided:** the login and the built panel screens move to design system v1 · Rotulado (spec 022), with these departures from the V2 boards:
  - the side bar's avatar shows the email's first letter and the email (the system stores no admin name or role);
  - the phone tab bar has the built sections — Refacciones, Marcas, Bitácora, Más ("Más" holds the email, "Ver catálogo público" and "Cerrar sesión"); Propuestas joins with spec 014; there is no Agente (decision 017);
  - Refacciones' table has the columns Refacción (buy price and margin under the name), Marca, Precio, Actualizado, Acciones (no Sistema or Máquinas, decisions 005, 010);
  - Bitácora keeps one line per changed field (spec 004 CA-8).
  - The panel breakpoint moves from 900 px to 1024 px; the login seal still hides below 900 px (decision 025).
- **Why:** the boards show data and sections the system doesn't have; the rest follows the design.
- **Discarded alternatives:** adding an admin name field now; showing disabled tabs for sections not built.
- **What changes:** spec 022; `diseno/LEEME.md` (departures and spec column); decision 025 (breakpoint of the panel).
- **For non-programmers:** the new look is applied to every screen already built; where the design shows things the system doesn't have, the screen shows what exists.


## 037 — Public catalog search: accent-insensitive, every word; design change for "Consulta de precios" (2026-12-09)

Decided by: Mario Gutierrez, approving spec 009.

- **What was decided:**
  - Public search ignores capitals and accents ("camara" finds "Cámara") and a part matches when every typed word appears in its name. Parts get a derived technical column `search_key` (the name lowered, without accents), written by the server on create and rename; it is not a field of the part (decision 010 stays: name, brand, prices).
  - The public catalog doesn't show when a price was last updated (decision 010; `updated_at` also changes on a rename).
  - Design changes for "Consulta de precios": search by name only ("Buscar pieza por nombre"); brand chips instead of systems; rows with name, brand and sell price only (no code, part number, machines, thumbnail, date or old-price warning); no detail panel at the right or expanding row (the product page, spec 010, is the detail); pages of 24 with "Ver más"; texts for any customer.
- **Why:** customers type on phones without accents; the detail panel only repeated the row with three fields.
- **Discarded alternatives:** case-only search without a migration; showing the updated date; building the detail panel.
- **What changes:** `funcionamiento.md` §4; `diseno/LEEME.md` (departures); spec 009; parts service of spec 008 (writes `search_key`).
- **For non-programmers:** the public page finds a part even if you type it without accents or with the words in another order, and shows only name, brand and price.

## 038 — Public catalog requests get their own limit of 30 per minute per IP (2026-12-09)

Decided by: Mario Gutierrez, approving spec 023 after the spec 009 security review (S-17).

- **What was decided:** `/api/catalog/*` is counted on its own Rate Limiting binding, `RATE_LIMIT_CATALOG`, **30 requests per 60 s per IP** (same key as decision 026: `CF-Connecting-IP`, IPv6 by /64), and not on the 120/min of the rest of `/api`. Same 429 answer, `Retry-After: 60` and fail open as decision 026. Changes decision 026's list of limits.
- **Why:** each public search reads the whole `parts` table (S-17); with a catalog of 500–1,000 parts (Mario, 2026-12-09), one IP at 120/min could use up the free plan's daily D1 reads in ~40 minutes and stop the catalog and the panel until the next day. At 30/min it takes ~3 h, and normal use (2 requests per visit, one per search pause) stays under it.
- **Discarded alternatives:** a full-text index (FTS5) now — not needed at this size, kept for later in Pending; a cache — the Cloudflare cache doesn't work on `workers.dev`; lowering the whole API to 30/min — would also slow the admin panel.
- **What changes:** decision 026 (limits); `wrangler.jsonc`; `src/worker/middleware/rateLimit.ts`; `docs/seguridad.md` (S-17); `arquitectura.md`, `guia-tecnica.md` §6.
- **For non-programmers:** someone who searches the public catalog more than 30 times in a minute has to wait a minute; normal customers won't notice.

## 039 — Design change: the product page shows brand, name and sell price only (2026-12-09)

Decided by: Mario Gutierrez, approving spec 010.

- **What was decided:** the "Ficha de pieza" (`/pieza/<id>`) shows the brand as a neutral badge (where the design has the system), the name as the title and the sell price in one card at 48 px (design system §3.2; the board has 64 px), with "Buscar otra pieza" back to the previous search. Not built: code, part number and their "Copiar" buttons, "Máquinas", "Datos", photo, "Actualizado el … Antes: …". An inactive or unknown part answers 404 from the API, the same for both, and the page says "Esta pieza no está en el catálogo."
- **Why:** a part is only name, brand and prices (decision 010); no updated date in public (decision 037); the design system wins over the boards (decision 034).
- **Discarded alternatives:** server-rendered HTML with a real 404 status (the site is a single-page app; not needed now).
- **What changes:** `diseno/LEEME.md` (departures); spec 010.
- **For non-programmers:** each part has its own page with its brand, name and price, which can be shared as a link.

## 040 — Public catalog read from a cache in the Worker's memory, reloaded on change (2026-12-09)

Decided by: Mario Gutierrez (his proposal), approving spec 024.

- **What was decided:** the public search, brand list and product page read the active parts from a copy in each Worker instance's memory. Every request checks a version (the latest `updated_at` of parts and of brands, read through two new indexes) and reloads the whole catalog only when it changed, or when the copy is 60 s old (safety net against clocks that disagree). The panel keeps reading D1 directly.
- **Why:** each public search read the whole `parts` table (S-17); the catalog is small (500–1,000 parts, Mario 2026-12-09), so it fits in memory and searches in well under a millisecond; reloading only on change keeps D1 reads near zero while prices stay current on the next request.
- **Discarded alternatives:** a fixed 60 s expiry alone (a price change could show late); a copy in the visitor's browser (each visit would still read the whole table); Cloudflare's cache (doesn't work on `workers.dev`); KV (daily write limits).
- **What changes:** `services/catalog.ts`, `db/catalog.ts`, schema and one migration (indexes only); `arquitectura.md` (Services row); `seguridad.md` (S-17 leaves Pending).
- **For non-programmers:** the public catalog answers from memory and only asks the database for everything again when something changed in the panel.

## 041 — The per-minute request limits are best effort (2026-12-09)

Decided by: Mario Gutierrez, after checking release 0.3.0 in production.

- **What was observed:** after release 0.3.0, from one IP (IPv4 forced, one Cloudflare location), 40 catalog requests in ~22 s, 60 in a row and 135 `/api/health` requests in a row all answered 200. `wrangler tail` (run by Mario) showed every request "Ok" and no `rate_limit_unavailable` line, and the deploy log lists the three bindings: the binding answers, but it let every request through. Locally the same code refuses the 31st catalog request. In release 0.2.0 the login limit also let the first 28 attempts through and refused later.
- **What was decided:** the Workers Rate Limiting limits of decisions 026 and 038 stay as they are, documented as **best effort**: Cloudflare counts approximately (per location, apparently per machine), so at these low numbers one source can go past them. Nothing relies on them alone: the public catalog is protected by its memory cache (spec 024: each request reads two index entries), and passwords by the exact login lockout in D1 (decision 022) and 24-character generated passwords.
- **Why:** an exact counter in D1 costs one write per request (the free plan has 100,000 a day), which was discarded in decision 026; the remaining exposure is spending the Worker's daily request quota, already a low risk.
- **Discarded alternatives:** exact counters in D1; investigating further now. **For later:** with a custom domain, a Cloudflare rate limiting rule (WAF) counts exactly before the Worker runs.
- **What changes:** decisions 026 and 038 (notes), `seguridad.md` (S-02, S-10, S-17, Accepted risks).
- **For non-programmers:** the "too many requests" limits help but aren't exact; the catalog and the login have their own protections that are.

## 042 — MCP stack and OAuth tokens; design change: "Conectar Claude Desktop" page (2026-12-09)

Decided by: Mario Gutierrez, approving spec 017 (answers P-14 and P-16).

- **What was decided:**
  - The MCP server is Cloudflare's stateless `createMcpHandler` (package `agents`), with no Durable Objects; the OAuth authorization server is `@cloudflare/workers-oauth-provider`, which keeps grants and hashed tokens in a KV namespace `OAUTH_KV`. Claude registers itself (dynamic client registration) and uses PKCE.
  - Tokens: access 1 h; refresh 30 days, rotated on every use.
  - Mario's Claude plan (Pro or Max) has custom connectors; no fallback to a local stdio server is needed.
  - Design change: a new page `/oauth/authorize`, "Conectar Claude Desktop", built from the login card and a consent card ("Permitir" / "Cancelar"); not in the design boards.
  - The "Conexiones MCP" screen (list and revoke) is split into spec 025, placed right after 017 and before 018.
- **Why:** both libraries run on the free plan without Durable Objects; one admin's use is far under KV's 1,000 writes a day; short access tokens with rotating refresh tokens limit what a stolen token can do.
- **Discarded alternatives:** a stateful MCP with Durable Objects (not needed); OAuth grants in D1 (we'd write the authorization server ourselves); longer or shorter token lifetimes (90 days; 15 min and 7 days).
- **What changes:** P-14 and P-16 answered; `arquitectura.md` (OAuth provider and flow 4.2); `seguridad.md` (S-14 minimum versions, S-15); `deploy.md` (one-time setup: KV namespace); `guia-tecnica.md` (stack); spec index (025).
- **For non-programmers:** Claude Desktop connects to the panel with the same email and password; the connection renews itself every hour and expires after 30 days without use.

## 043 — OAuth endpoints limited per IP; "Cancelar" goes through the server; consent card shows where access goes (2026-12-11)

Decided by: Mario Gutierrez, while implementing spec 017.

- **What was decided:**
  - `/register` and `/token` count on the login binding (`RATE_LIMIT_LOGIN`, 10 per minute per IP, IPv6 by /64) under their own key, apart from the login's. Over the limit: 429 `rate_limited` with `Retry-After: 60`, before the library reads the body or KV.
  - New route `POST /api/oauth/deny` (admin session + Origin, like `approve`): spends the pending consent and answers the redirect back to Claude with `access_denied`.
  - Design change: the consent card also shows the redirect host ("Los permisos se envían a claude.ai") and a warning when it is `localhost`.
- **Why:** both endpoints are public and write to KV, whose free plan allows 1,000 writes a day; without a limit one address could use it up and leave the admin unable to connect for the day. The library's consent handle is single use and bound to the browser, so cancelling must spend it on the server. The MCP authorization guidance asks the consent page to show where tokens go.
- **Discarded alternatives:** the general API limit (120/min: one address could use the day's KV writes in about 9 minutes); no limit, accepted as a risk; cancelling without the server (the pending consent would live 10 minutes); a new binding (the login one, with its own key, is enough).
- **What changes:** spec 017 (API table, Screens, R-5, CA-6, CA-9); `seguridad.md` S-10 in T6.
- **For non-programmers:** the connection pages can't be hammered to use up the free quota, and the "Conectar Claude Desktop" page now says where the access is sent.

## 044 — Only Claude may register as an OAuth client (2026-12-11)

Decided by: Mario Gutierrez, after the security review of spec 017 (`/odd:seguridad`).

- **What was decided:** `/register` accepts a client only if every redirect URI is `https` on `claude.ai` or `claude.com` (no other port, no subdomain); anything else gets 400 and nothing is stored.
- **Why:** registration is open (Claude registers itself), so anyone could register a client named "Claude" with their own site as the redirect. An admin with an open session who opened such a link would see "Claude Desktop quiere conectarse a tu panel" and could hand that site a token. With the filter, only Claude's callback can receive the code, and the card's fixed title is true. It also stops strangers' registrations from spending KV writes.
- **Discarded alternatives:** keep registration open and title the card with the client's self-asserted name plus "nombre no verificado" (the admin would have to read the host every time); accept the risk.
- **What changes:** `src/worker/oauth/provider.ts` (`clientRegistrationCallback`); spec 017 notes; `seguridad.md` S-15. Other MCP clients (for example Claude Code with a `localhost` callback) can't connect; that needs a new decision.
- **For non-programmers:** only Claude can connect to the panel; a link from anyone else to "Conectar Claude Desktop" fails before showing the button.

## 045 — A password reset ends MCP connections by date; design change: "Conexiones MCP" screen (2026-12-11)

Decided by: Mario Gutierrez, approving spec 025.

- **What was decided:**
  - Resetting an admin's password (`scripts/create-admin.ts`) records `admins.password_changed_at`. Each new connection carries `connectedAt` in its grant props; `/mcp` answers 401 when a connection was made before the admin's last reset. When the panel lists connections it revokes the ones older than the last reset. Connections made before spec 025 (no `connectedAt`) stay valid until the admin's next reset.
  - Design change: a new panel screen "Conexiones MCP" (`/admin/conexiones`), not in the boards, built from existing components (Brands skeleton, card with rows, `btn-del btn-sm`, inline confirm as in Marcas); item in the side bar and under "Más".
- **Why:** the check runs in the same D1 read `/mcp` already does, so the reset needs no new permission on the Cloudflare API token and cannot fail halfway with connections left alive.
- **Discarded alternatives:** the script deletes the admin's grants and tokens in KV through Cloudflare's API (needs "Workers KV Storage: Edit" on the token; a partial failure leaves connections working).
- **What changes:** spec 025; migration `admins.password_changed_at`; `funcionamiento.md` §6.1, `seguridad.md` S-15, `arquitectura.md` flow 4.2 (in T4); `diseno/LEEME.md` (spec column).
- **For non-programmers:** the panel shows where Claude Desktop is connected and lets you cut it off; changing the password also cuts every connection.

## 046 — The panel opens on Refacciones (2026-12-11)

Decided by: Mario Gutierrez, after seeing the placeholder at `/admin` in the browser.

- **What was decided:** `/admin`, the panel login and the panel logo lead to `/admin/refacciones`. The placeholder "Las secciones del panel llegan en las siguientes versiones." (spec 021) is removed.
- **Why:** the panel has had sections since specs 007, 008 and 004; the placeholder made every login land on an empty page. The design has no panel home and Refacciones is its first section, where the proposals banner goes.
- **Discarded alternatives:** a panel home with a summary (not in the design; can come after spec 014).
- **What changes:** spec 026; `src/web` (App, Login, AdminHome).
- **For non-programmers:** after logging in you go straight to the parts list.

## 047 — How the MCP search tool matches parts (2026-12-12)

Decided by: Mario Gutierrez, approving spec 018.

- **What was decided:** `buscar_refaccion` (MCP, admin only) ignores capitals, accents and punctuation, and scores each typed word against the words of a part's name: same word 1.0; abbreviation (a name word starts with it, 2+ letters) 0.9; contained in a name word 0.8; spelling (one letter off for words of 4–6 letters, two for 7+) 0.7. A part's score is the average; it is a result when **at least half** of the typed words match (rounded up). Results go by score, then name. A brand, if given, must match word by word with the same rules. Inactive parts are included, marked. Prices go in cents and as text in pesos; the margin in basis points and as a percentage.
- **Why:** the admin searches from supplier notes and price lists, with abbreviations, misspellings and extra words ("pza", sizes); requiring every word would miss parts the note names. Showing the score lets Claude tell a sure match from a guess before proposing a change.
- **Discarded alternatives:** every word must match, as the public search (decision 037; too strict for notes); a full-text index (not needed for ≤ 1,000 parts); prices in cents only (the model may misread them).
- **What changes:** `funcionamiento.md` §6.2; spec 018. The public search (decision 037) doesn't change.
- **For non-programmers:** Claude finds a part even if the note says "rod. sup." or "rodiyo", and tells you how sure the match is.

## 048 — The MCP tools may use more CPU than the free plan's 10 ms, for now (2026-12-12)

Decided by: Mario Gutierrez, after CA-12 of spec 018 in production.

- **What was decided:** keep the MCP read tools as released in 0.6.0, although one `buscar_refaccion` call measured **87 ms CPU** (Worker log: `cpuTimeMs: 87`, outcome `ok`) against the free plan's 10 ms per request (P-07). No change now. If calls start failing for CPU (`exceededCpu`) or the tools stop being useful, revisit; one option Mario names is moving this part to something local, for example together with a point-of-sale system that may be installed.
- **Why:** the tools work and answer; the admin is the only user, at a few calls at a time; Cloudflare let the call finish. Optimizing (profiling the MCP setup per request, an in-memory copy like spec 024) costs work that may not be needed if the setup changes.
- **Discarded alternatives:** optimizing now; the Workers paid plan (zero-cost rule).
- **What changes:** spec 018 (CA-12); P-07 (note; still open).
- **For non-programmers:** Claude's catalog search uses more computing time per request than the free plan promises; it works today, and we'll look again if it starts failing.

## 049 — A new-product proposal keeps an unknown brand as text (2026-12-12)

Decided by: Mario Gutierrez. Answers P-15.

- **What was decided:** when `proponer_alta` suggests a brand that isn't in the catalog, the tool doesn't refuse it: the proposal keeps the brand as text, and the admin picks an existing brand or creates it when approving (spec 014).
- **Why:** supplier notes bring new brands; refusing would make Claude drop the product or force a wrong brand.
- **Discarded alternatives:** the tool refuses unknown brands (Claude could only propose products of existing brands).
- **What changes:** `funcionamiento.md` §6.5; specs 019 and 014 (the assumption becomes the rule).
- **For non-programmers:** if a note has a brand you don't have yet, the proposal keeps its name and you choose or create the brand when you approve it.

## 050 — Price proposals from Claude: all or nothing, inactive parts refused, 24-hour limit (2026-12-12)

Decided by: Mario Gutierrez, approving spec 019.

- **What was decided:**
  - A `proponer_cambio_precio` call is **all or nothing**: if any line is invalid (unknown or inactive part, the same part twice, out of range, sell below buy), nothing is created and the answer lists each bad line with its reason. Lines whose prices wouldn't change are not errors: they are reported as "sin cambio".
  - **Inactive parts are refused**: reactivate the part in the panel first.
  - The limit of 1,000 new proposals per admin (decision 020) counts the **last 24 hours**, not a calendar day.
  - Every call that creates proposals creates one batch, even with one line.
  - `listar_propuestas` lists every admin's proposals, without admin data.
- **Why:** a half-created batch is harder to review than a corrected call; inactive parts aren't sold; a rolling window doesn't depend on time zones or reset all at once.
- **Discarded alternatives:** creating the valid lines and skipping the bad ones; allowing proposals for inactive parts; a calendar day in Mexico's time.
- **What changes:** `funcionamiento.md` §6.4; spec 019.
- **For non-programmers:** if one line of Claude's proposal is wrong, nothing is saved and Claude is told which line to fix; inactive parts can't get price proposals.

## 051 — Approving price proposals in the panel; design changes for "Propuestas por revisar" (2026-12-12)

Decided by: Mario Gutierrez, approving spec 014.

- **What was decided:**
  - Approving a price proposal always recalculates from the part's **current** prices with the stored change (percentage or value); the admin may type another sell price (decision 011), validated like a typed one. If the result equals the current price, the proposal is marked approved with no catalog change and no audit entry.
  - The part, its audit entry and the proposal state are written in one D1 batch, guarded by the part's stamp and by the proposal still being pending. Approving or rejecting again changes nothing.
  - Approving a **batch** applies every pending row with the same rules; a row whose part is inactive, or changed in the same instant, stays pending and is reported.
  - An inactive part's proposal can only be rejected.
  - **Design changes** for "Propuestas por revisar": no row checkboxes or "Confirmar seleccionados" (batch and row actions instead); no "Confirmar las de coincidencia alta"; only the sell price is editable before approving; batch cards show Claude's origin text and the server stamp.
- **Why:** the stored prices are a suggestion made from values that may have changed (S-08); a batch of 200 rows must be reviewable in one step without losing per-row control.
- **Discarded alternatives:** applying the stored proposed price as is; failing a whole batch when one row can't be applied; selection checkboxes.
- **What changes:** `funcionamiento.md` §6.7–6.8; `diseno/LEEME.md` (departures); spec 014.
- **For non-programmers:** you confirm or reject Claude's price changes in the panel, one by one or by batch, and you can adjust the sell price first; nothing changes until you confirm.

## 052 — Visible "Buscar" label in Refacciones; Claude's text starts with a capital (2026-12-12)

Decided by: Mario Gutierrez, after seeing 0.8.0 in production.

- **What was decided:** design change: the search field of "Refacciones" shows its label "Buscar" above it, like the other filters (the design has it hidden). Text written by Claude (batch origin, proposal reason, Bitácora origin text) is displayed with its first letter in capitals; it is stored as sent.
- **Why:** the filters row looked uneven, and the placeholder disappears once the admin types; Claude may start a sentence in lowercase ("orden del admin en el chat").
- **Discarded alternatives:** keeping the hidden label; capitalizing when storing (it would change the data Claude sent and the audit text).
- **What changes:** `diseno/LEEME.md` (departures); spec 028; `Refacciones.tsx`, `Propuestas.tsx`, `Bitacora.tsx`.
- **For non-programmers:** the search box in Refacciones now says "Buscar" above it, and texts from Claude start with a capital letter.

## 053 — New-product proposals warn about possible duplicates without blocking (2026-12-12)

Decided by: Mario Gutierrez, approving spec 027.

- **What was decided:** when `proponer_alta` proposes a name whose search key (no capitals or accents) matches an existing part, active or inactive, the proposal is still created, and the answer (and later the panel, spec 029) marks it as a possible duplicate with that part's id. The admin decides when reviewing. Spec 027 also splits the panel review of new products and deactivations into spec 029; the 24-hour limit of decision 050 counts every kind of proposal.
- **Why:** a note may name an existing part slightly differently, or a genuinely new variant; refusing would lose a real product, while a warning lets Claude suggest a price change instead.
- **Discarded alternatives:** refusing the line when the name exists.
- **What changes:** `funcionamiento.md` §6.5; specs 027 and 029.
- **For non-programmers:** if Claude proposes a product that looks like one you already have, it tells you, and you decide.

## 054 — Approving new products and deactivations in the panel (2026-12-12)

Decided by: Mario Gutierrez, approving spec 029.

- **What was decided:**
  - A new product is created with the name and buy price **of the proposal**; the admin chooses the brand (an existing one, or creates the one Claude sent; an existing name key is reused) and types the margin or the sell price (decisions 006, 012).
  - A deactivation is applied if the part is still active, even if its prices or name changed after the proposal.
  - Approving a batch applies its price changes and deactivations; a new product is created only when its margin (or sell price) and brand come with the request; otherwise it stays pending as "needs margin".
  - Every approval writes its audit entry (`create` or `deactivate`, origin "proposal") in the same D1 batch.
- **Why:** the margin can't have a default (decision 006); a deactivation doesn't depend on the price; a batch must not stall on the rows that need a decision.
- **Discarded alternatives:** editing name or buy price before creating; refusing a deactivation when the part changed; failing the whole batch.
- **What changes:** `funcionamiento.md` §6.7–6.8; spec 029.
- **For non-programmers:** to create a product Claude proposed you pick the brand and the margin; deactivations apply with one click; a batch confirms everything that is ready.

## 055 — On desktop the panel's top bar stays while scrolling (2026-12-12)

Decided by: Mario Gutierrez, after seeing 0.9.1.

- **What was decided:** design change: from 1024 px the panel's black top bar is fixed at the top while scrolling, and the side bar sits right below it, filling the rest of the screen. On phones the top bar scrolls away as before.
- **Why:** with the top bar scrolling away, the fixed side bar ended short of the bottom of the window (fix 004).
- **Discarded alternatives:** making the side bar grow when the top bar leaves (needs script); a fixed top bar on phones too (takes screen space; Mario prefers it scrolling there).
- **What changes:** `src/web/admin/admin.css`; `diseno/LEEME.md` (departures); fix 004.
- **For non-programmers:** on the computer the black bar stays at the top and the side menu always reaches the bottom; on the phone nothing changes.

## 056 — The project adopts odd 0.4.0 with the production profile (2026-12-12)

Decided by: Mario Gutierrez (asked for `/odd:init adoptar` after updating the plugin).

- **What was decided:** the odd plugin moves from 0.2.0 to 0.4.0. `.claude/odd.md` gains the "Profile" section: profile **production** (every requirement E-01 to E-10 active: CI, release to production, full threat list and review, architecture and design reviews that block, one test per criterion, task plans) and the **minimum fixed** (M-1 secrets, M-2 input validation, M-3 main flow tested, backup), mapped to what the project already has. `docs/funcionamiento.md` names the main flow (§1.1); the spec templates ask about the minimum fixed. `docs/seguridad.md` maps the minimum to existing threats instead of renumbering.
- **Why:** the project already runs CI, releases to production with approval and has a real user; the mvp profile would only relax rules already in place. The main flow had no single end-to-end test.
- **Discarded alternatives:** the mvp profile; renumbering the threat list to the template's S-01 to S-03.
- **What changes:** `.claude/odd.md`, `CLAUDE.md`, `docs/funcionamiento.md` §1.1, `docs/seguridad.md`, `docs/specs/plantilla*.md`. The end-to-end test of the main flow comes in its own change.
- **For non-programmers:** the way of working stays as strict as it was; it now says so in one place, and the most important flow will have a test that checks it from start to end.
