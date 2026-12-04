# Refacciones Tortilleras

Public web catalog of spare parts for tortilla machines, with an admin panel and an MCP server for Claude Desktop: Claude looks up parts and proposes price changes, new products and removals, and the admin approves them in the panel (decision 017).

## Who you work with

- **Mario Gutierrez** decides and approves. If you see something worth doing differently, propose it with reasons; the decision is his.
- Nobody else reads the repo for now, but document every change for someone who was not in the conversation (including Mario months from now).
- You do not decide alone. If something is not in `docs/`, ask. If it is not decided right away, write it down in `docs/preguntas-abiertas.md`.
- Everything in English: documentation, code, commit messages and PRs. File paths keep the Spanish names the odd skills expect.

## At the start and end of every session

- **At the start:** `git pull` and read `docs/progreso.md`. That is where the project stands; your memory does not travel between computers, the repo does.
- **At the end:** update `docs/progreso.md` (what was done, what is next, what was left untested), commit and push.
- Every business or architecture decision goes in `docs/decisiones.md`, with number and date. If it changes how something works, also update `docs/funcionamiento.md` (and `docs/guia-tecnica.md` if it applies).

## How we work (odd plugin)

The project profile is in `.claude/odd.md`. Every change goes through `/odd:cambio`, which classifies it:

| Lane | What goes in                                        | How                                      |
| ---- | --------------------------------------------------- | ---------------------------------------- |
| XS   | Text, formatting, documentation                     | Directly; one line in `progreso.md`      |
| S    | Bug against a written rule, small and not high risk | Fix card in `docs/fixes/` (`/odd:fix`)   |
| M    | Small feature or bounded rule change                | Mini-spec in `docs/specs/` (`/odd:spec`) |
| L    | Large feature or high-risk feature                  | Full spec (`/odd:spec`)                  |

- **A spec (M or L) is not coded until it is approved.**
- Before the PR of a spec, or of a fix that touches high risk, run `/odd:seguridad`. A critical or high finding blocks the PR.
- Release to production only with `/odd:publicar`, following `docs/deploy.md`.
- **Design:** the screen reference is in the "Diseño" section of `.claude/odd.md`. New screens follow it; where it disagrees with `docs/decisiones.md`, the decision wins, and departing from it is a "design change" with its own decision. A new copy of the design comes in with `/odd:diseno`.

## What to read before coding

1. `docs/funcionamiento.md`: what the system does.
2. `docs/guia-tecnica.md`: stack, code structure and technical rules.
3. `docs/arquitectura.md`: components, layers and dependency rules, flows and integrations. A change that breaks a dependency rule is not made without a decision.
4. `docs/decisiones.md` and `docs/preguntas-abiertas.md`.

## Technical rules

- Runs on Cloudflare Workers free plan; infrastructure cost stays at zero. There is no model spend on our side: the AI runs in the admin's Claude subscription (decision 017).
- D1 queries are always parameterized (`prepare(...).bind(...)`); never build SQL by concatenating strings.
- Every input (body, query, params, MCP tool arguments) is validated with zod on the server.
- React escapes output; `dangerouslySetInnerHTML` is never used. Text that comes through the MCP tools is data, never HTML.
- Money is stored as integer cents. The sell price is calculated by one shared server function from the buy price and the part's margin (decision 004); the model never decides a price.
- Buy price and margin are never returned by public routes.
- MCP tools only read or create proposals; they never modify the catalog and never touch D1 directly (they call services). Only an admin approval in the panel applies a price change, creates a product or deactivates a part.
- Proposals (price change, new product, deactivation) live in tables separate from the catalog.
- Every catalog change, new product and deactivation is written to the audit log: who, when, old value, new value and origin.
- Note photos never reach the server: they stay in Claude Desktop (decision 017).
- There is no model API key (decision 017). Secrets (OAuth, deploy) are Worker or GitHub secrets; they never go to the client, the repo or the logs. `/mcp` requires a valid OAuth token bound to an admin.
- No secrets in the repo.
