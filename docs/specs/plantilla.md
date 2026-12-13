# Spec NNN — Short name

<!-- Full spec (lane L). Copy this file as docs/specs/NNN-short-name.md. Delete the comments and the sections that don't apply (say so in one line, don't leave them empty). -->

- **Status:** Draft <!-- Draft · Approved · In progress · Done · Blocked (why) -->
- **Size:** L
- **Branch:** `spec/NNN-short-name`
- **Depends on:** specs NNN <!-- or "none" -->
- **Approved by:** — <!-- name, with date -->

## Goal

<!-- One or two sentences: what someone will be able to do when this is done. -->

## References

<!-- Cite, don't copy. -->

- `funcionamiento.md`, section N.
- Decisions NNN.
- Design: screen "…" (main file and, if any, the function in the readable logic; "Diseño" section of the profile).
- Design system: sections that apply (components 7.n, skeleton 8.n, tokens) and its version.

## Architecture

<!-- Components from docs/arquitectura.md it touches and flows it adds or changes. If it adds a component or an integration, or breaks a dependency rule (A-n), say so and cite the decision. If nothing changes, "Respects A-1 to A-n; no changes to arquitectura.md". -->

**Minimum fixed:** does it add inputs (M-2), touch secrets (M-1) or the main flow (M-3)? For each yes, a criterion with its test; otherwise "doesn't touch the minimum fixed". <!-- Applies in any profile (.claude/odd.md, "Profile"). -->

## Scope

## Out of scope

<!-- What looks similar but does NOT go in, and which spec it belongs to. -->

## Data

<!-- New or modified tables and columns, indexes and constraints. Migration name. Must be backward compatible (docs/deploy.md). -->

## API

<!-- One row per route or public function. Contracts go in the profile's contracts path. -->

| Method | Route | Permission | Receives | Returns | Errors |
| ------ | ----- | ---------- | -------- | ------- | ------ |

## Screens

<!-- What is built, with the design's texts, flows, shortcuts and colors. Each difference from the design has its "design change" decision. What the design simplifies (profile) is not copied. -->

## Rules the server validates

<!-- Each rule with the error it returns. -->

## Security

<!-- Threats from docs/seguridad.md it touches and which criterion covers them. If it touches none, say so and why. -->

| Threat | What is required here | Criterion |
| ------ | --------------------- | --------- |
| S-NN   |                       | CA-n      |

## Acceptance criteria

<!-- Numbered and verifiable: Given / When / Then. Up to about 12; if more, split the spec. -->

- **CA-1:** Given …, when …, then ….

## Tests

| Criterion | Test |
| --------- | ---- |
| CA-1      |      |

## Task plan

<!-- Filled when implementation starts. Risk: High (main session) · Medium (odd:implementador) · Low (odd:auxiliar). Tasks without dependencies between them go in parallel. -->

| Task | Files | Criteria | Risk | Done by | Depends on |
| ---- | ----- | -------- | ---- | ------- | ---------- |
| T1   |       | CA-n     |      |         | —          |

## Open questions that affect it

<!-- Number from docs/preguntas-abiertas.md and the assumption taken. -->

## Implementation notes

<!-- When done: what changed from the plan and why, what each agent did, what was corrected in review and what was left untested. -->

### Consumption

<!-- The table is written automatically by odd's hooks at the end of each answer on the spec branch (tokens per model and per who, active minutes and, since .claude/odd-precios.json exists, estimated cost). If work was done on another computer, that computer's table is added at merge time. Below, by hand: -->

- **Parallel tasks:** which ones, and how long the longest took against the sum of all (or "not delegated").
- **Main-session corrections to delegated work:** how many and which.
- **Rework rounds:** how many times something was sent back to an agent.
