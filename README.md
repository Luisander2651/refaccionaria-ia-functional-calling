# Refacciones Tortilleras

Public web catalog of spare parts for tortilla machines, with an admin panel and an AI agent that updates prices from photos of purchase notes using function calling.

## Run locally

Requires [Bun](https://bun.com). From the root of the repo:

```bash
bun install
cp .dev.vars.example .dev.vars   # then fill in the local secrets; never committed
bun run db:migrate:local         # applies migrations/ to the local D1
bun run dev                      # builds the web app and starts wrangler dev
```

## Checks

```bash
bun test                  # unit and route tests
bun run typecheck         # TypeScript, all three tsconfig files
bun run lint              # Biome lint
bunx biome format .       # Biome format check (fix: bunx biome format --write .)
```

## Documentation

- [`CLAUDE.md`](CLAUDE.md): project rules, how we work and who decides.
- [`docs/`](docs/): what the system does (`funcionamiento.md`), how it is built (`guia-tecnica.md`), how its parts fit together (`arquitectura.md`), the decisions (`decisiones.md`) and the specs and fixes (`specs/`, `fixes/`).
