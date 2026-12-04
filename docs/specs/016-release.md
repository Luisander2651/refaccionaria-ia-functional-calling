# Spec 016 — Release: Action by tag

- **Status:** Done (PR #9, merged 2026-12-04)
- **Size:** L
- **Branch:** `spec/016-release`
- **Depends on:** specs 001 and 015
- **Approved by:** Mario Gutierrez, 2026-12-04

## Goal

Pushing a tag `vX.Y.Z` on `main` starts a GitHub workflow that, after Mario approves it in GitHub:

1. checks the code;
2. records a restore point of the production database;
3. applies the pending D1 migrations;
4. deploys the Worker;
5. checks that production answers.

Production is never deployed from a local machine (decision 007). `docs/deploy.md` has every one-time setup step, the release steps and the way back.

## References

- Decision 007 (release by tag Action); decision 008 and spec 015 (pinned actions, workflow tests).
- `docs/deploy.md` (this spec rewrites "Steps to release to production" and "Revert").
- Profile: "Branches and versions" (Publication, what breaks compatibility), "Remote database".
- `docs/seguridad.md`: S-05 (HSTS, item in "Pending"), S-11, S-14; new S-16 (below).
- Design: doesn't touch screens.

## Architecture

- **CI / Release workflows** (`arquitectura.md` §2): adds `.github/workflows/release.yml`.
- The release flow (`arquitectura.md` §4.5) gains the approval, restore point and health check steps; its diagram is updated in this branch.
- §6 Deployment: production on `workers.dev`, no staging.
- Respects A-1 to A-7; no other component changes.

## Scope

- `.github/workflows/release.yml` (triggers, two jobs, environment, secrets).
- `wrangler.jsonc`: the real production `database_id` (an id, not a secret).
- `Strict-Transport-Security` in `shared/securityHeaders.ts` (API and `_headers`). Closes the HSTS item in "Pending".
- `scripts/workflows.test.ts`: the "no secrets" rule allows exactly the release secrets, and nowhere else.
- `docs/deploy.md`, `arquitectura.md` §4.5 and §6, `seguridad.md` (S-16, Pending), profile (Publication, publicar rules).

## Out of scope

- **Staging environment:** none for now (decision 021). It is added with its own decision when there is real data to protect.
- **Custom domain:** production lives on `refacciones-tortilleras.<account>.workers.dev`; a domain comes later with its own decision.
- **Creating the admin user** (spec 002) and the **OAuth secret** (spec 017).
- **Releasing a version:** writing `docs/versiones.md` and choosing the number belong to `/odd:publicar`. The first real release (`v0.1.0`) is done with it after this merge, and it is the end-to-end check of this spec.
- Preview deployments per PR.
- Exporting the database as a file in the workflow. The repo is public, so an artifact would be downloadable; the restore point is D1 Time Travel instead (decision 021).

## Data

No tables or migrations. `wrangler.jsonc` points the `DB` binding to the production database `refacciones` (created by Mario, step in `docs/deploy.md`). Local development keeps using `--local`.

## API

No new routes. Every response (API and static files) adds `Strict-Transport-Security: max-age=31536000`, without `includeSubDomains` or `preload`.

## Screens

None.

## Rules the server validates

None new (the workflow checks are in the criteria).

## Security

| Threat | What is required here | Criterion |
| ------ | --------------------- | --------- |
| S-05 | HSTS on every response | CA-9 |
| S-11 | Cloudflare token and account id only as secrets of the GitHub environment `production`; never printed; no other workflow uses secrets | CA-4, CA-10 |
| S-14 | Actions pinned by SHA, `bun install --frozen-lockfile`, read-only top-level permissions | CA-2, CA-10 |
| **S-16 (new)** — release pipeline or deploy credentials misused | Only admins can create `v*` tags (ruleset); the environment needs Mario's approval; the API token has only the permissions it needs (Workers Scripts edit, D1 edit) on one account; a tag that is not on `main` doesn't deploy | CA-1, CA-3, CA-4, CA-11 |

## Acceptance criteria

- **CA-1: Trigger.** Given a push of a tag matching `v<major>.<minor>.<patch>`, the release workflow starts.
  - Pushes to branches, PRs and other tags don't start it.
  - If the tag's commit is not in the history of `main`, the workflow fails before any step that uses secrets.
- **CA-2: Checks first.** A `checks` job runs, in order:
  - `bun install --frozen-lockfile`;
  - `bun run typecheck`;
  - `bunx biome ci .`;
  - `bun test`;
  - `bun run build`.

  The `deploy` job `needs` it; if a check fails, nothing is deployed.
- **CA-3: Approval.** The `deploy` job uses the GitHub environment `production`, which has Mario as required reviewer. Until he approves, nothing touches Cloudflare.
- **CA-4: Secrets.** `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are environment secrets.
  - They are used only by the `deploy` job, and only as environment variables of the wrangler steps.
  - No step prints them; GitHub masks them in logs anyway.
  - Top-level permissions stay `contents: read`.
- **CA-5: Restore point.** Before migrating, the workflow reads the D1 Time Travel bookmark of `refacciones` and writes it, with the restore command, to the job summary. If reading it fails, the job stops before migrating.
- **CA-6: Migrations, then deploy.** The workflow runs `wrangler d1 migrations apply refacciones --remote` and then `wrangler deploy`.
  - The deploy is labeled with the tag (as its version message or tag; the exact flag is confirmed while coding).
  - If the migrations fail, there is no deploy.
- **CA-7: Health check.** After deploying, the workflow calls `GET <production URL>/api/health`. The URL comes from the repo variable `PRODUCTION_URL`, which is a variable, not a secret.
  - It expects 200 and the security headers, including HSTS.
  - If the check fails, the job fails and the summary shows the rollback command.
- **CA-8: One release at a time.** Concurrency group `release` without `cancel-in-progress`. A second tag waits; it never cancels a release in the middle.
- **CA-9: HSTS.** `securityHeaders` includes `Strict-Transport-Security: max-age=31536000`, and both the API responses and `dist/_headers` carry it.
- **CA-10: Workflow tests.** `scripts/workflows.test.ts` keeps its rules for every workflow (actions pinned by SHA, read-only permissions, no `pull_request_target`) and adds:
  - `ci.yml` uses no secret;
  - `release.yml` uses only `secrets.CLOUDFLARE_API_TOKEN` and `secrets.CLOUDFLARE_ACCOUNT_ID`, only in the job with `environment: production`;
  - the release order matches CA-2, CA-5 and CA-6.
- **CA-11: `docs/deploy.md`.** The document has, step by step:
  - **one-time setup:**
    - create the D1 database and put its id in `wrangler.jsonc`;
    - create the API token with minimal permissions;
    - create the environment `production` with its secrets and Mario as reviewer;
    - create the `v*` tag ruleset limited to admins;
    - create the repo variable `PRODUCTION_URL`;
    - turn on branch protection with the four CI checks;
  - **the release:** tag → approve → follow the run → `wrangler tail`;
  - **the way back:** `wrangler rollback` for code, and `wrangler d1 time-travel restore` with the bookmark from the summary for data (with Mario's approval).

  The "Revert" section matches it. Manual check.

## Tests

| Criterion | Test |
| --------- | ---- |
| CA-1 | `scripts/workflows.test.ts` (trigger only on tags with the semver pattern; the ancestry check comes before the deploy job) + **manual:** a tag on a branch outside `main` fails without deploying |
| CA-2 | `scripts/workflows.test.ts` (steps and order; `deploy` needs `checks`) |
| CA-3 | `scripts/workflows.test.ts` (`environment: production`) + **manual:** the reviewer setting in GitHub, and the run waiting for approval on the first release |
| CA-4 | `scripts/workflows.test.ts` (only those two secrets, only in `deploy`, only in `env`) |
| CA-5 | `scripts/workflows.test.ts` (step order) + **manual:** the summary of the first release shows the bookmark |
| CA-6 | `scripts/workflows.test.ts` (migrations before deploy) + **manual:** the first release |
| CA-7 | `scripts/workflows.test.ts` (step exists and uses `vars.PRODUCTION_URL`) + **manual:** the first release |
| CA-8 | `scripts/workflows.test.ts` (concurrency) |
| CA-9 | `shared/securityHeaders.test.ts` and the existing header tests (API and `_headers`) |
| CA-10 | `scripts/workflows.test.ts` |
| CA-11 | **Manual:** Mario follows `docs/deploy.md` from zero for the first release (`v0.1.0` with `/odd:publicar`) |

## Task plan

Not delegated: every task touches secrets, the release pipeline or a security header (high risk), and each one is small.

| Task | Files | Criteria | Risk | Done by | Depends on |
| ---- | ----- | -------- | ---- | ------- | ---------- |
| T1 | `shared/securityHeaders.ts`, `src/worker/middleware/securityHeaders.test.ts` | CA-9 | High (S-05) | Main session | — |
| T2 | `.github/workflows/release.yml`, `scripts/health-check.ts` and its test | CA-1 to CA-8 | High (S-11, S-16) | Main session | T1 |
| T3 | `scripts/workflows.test.ts` | CA-10 | High (S-16) | Main session | T2 |
| T4 | `docs/deploy.md`, `arquitectura.md`, `seguridad.md`, profile, decision 021 | CA-11 | High (setup of secrets and permissions) | Main session | T2 |
| T5 | `wrangler.jsonc` (production `database_id`) | Data | Medium | Mario creates the database; main session writes the id | One-time setup step 1 |

## Open questions that affect it

- None. P-07 (free plan limits) doesn't apply here: the release runs in GitHub Actions, not in the Worker.

**Assumptions to confirm while coding** (if one fails, stop and decide with Mario):

- ~~D1 Time Travel works on the free plan~~ **Confirmed 2026-12-04:** always on, 7 days on Free, no cost; `time-travel info --json` returns a bookmark; restore with `--bookmark` overwrites in place and can be undone by restoring the previous bookmark ([D1 Time Travel docs](https://developers.cloudflare.com/d1/reference/time-travel/)).
- ~~`wrangler deploy` accepts a version message or tag~~ **Confirmed:** `--tag` and `--message` (wrangler 4.170).
- GitHub environments with required reviewers, and tag rulesets, are available for this public repo on the free plan.

## Implementation notes

- **Confirmed before coding:** D1 Time Travel on the free plan (7 days, no cost; `time-travel info --json`; restore with `--bookmark` overwrites in place and can be undone) and `wrangler deploy --tag/--message` (wrangler 4.170).
- **Changes from the plan:**
  - The health check is a script, `scripts/health-check.ts`, with its own tests: it checks status 200, the `HealthResponse` contract and every shared security header, with 5 retries 5 s apart while the new version spreads.
  - On any failure, a last step writes the rollback and restore commands (with the bookmark) to the run summary.
  - The "no secrets" rule of spec 015 now says: no workflow except `release.yml` uses secrets; `release.yml` uses only the two Cloudflare ones, only in the `env` of wrangler steps of `deploy`, written as `${{ secrets.NAME }}`.
  - Biome also formats YAML (double quotes in the tag pattern).
- **Architecture:** respects A-1 to A-7; `arquitectura.md` §2 (CI / Release workflows row), §4.5 (release flow diagram), §5 and §6 updated.
- **Security (`/odd:seguridad`):** no critical, high or medium findings.
  - Low, fixed: the Time Travel bookmark read from Cloudflare was written to `GITHUB_ENV` without checking its format; now only `[A-Za-z0-9-]` passes, otherwise the job stops before migrating (tested).
  - Checked without findings: S-05 (HSTS on API and `_headers`), S-11 (secrets only in the environment, only in wrangler step env, never echoed; tag and SHA passed through environment variables, not interpolated into scripts), S-14 (actions pinned by SHA, frozen lockfile; Bun doesn't run dependency lifecycle scripts because there is no `trustedDependencies`), S-16 (trigger pattern, ancestry check before the deploy job, `environment: production`).
  - Tools: `bun audit` 0 vulnerabilities (219 packages); the CI scanners run on the PR.
  - Known limits: the environment reviewer, the environment's tag rule and the tag ruleset are GitHub settings that no repo test can see (manual, `docs/deploy.md`). A health-check failure leaves the new version live; the summary says how to roll back.
- **Tests:** 87 pass (19 new); types and Biome pass.
- **T5 done:** Mario created the production database; its id is in `wrangler.jsonc`. `wrangler d1 create` had rewritten the file (tabs) and added a second binding `refacciones` with `"remote": true`, which would have pointed `wrangler dev` and the tests at production. It was removed. `docs/deploy.md` now says to answer No, and `scripts/wrangler-config.test.ts` checks there is only the `DB` binding, with a real id, and no `"remote": true`.
- **Untested (manual, first release `v0.1.0`):** CA-1 with a tag off `main`, CA-3 approval, CA-5 summary, CA-6, CA-7 against production, CA-11 setup from zero.

### Consumption

<!-- Written automatically by odd's hooks on the spec branch. -->

### Consumo

<!-- odd-consumo:rama:spec/016-release -->
Rama `spec/016-release` en este equipo (plugin odd 0.2.0). Lo actualizan solos los hooks de odd al terminar cada respuesta.

| Quién | Modelo | Respuestas | Entrada (sin caché + escritura) | Lectura de caché | Salida | Minutos activos | Costo estimado (USD) |
| ----- | ------ | ---------- | ------------------------------- | ---------------- | ------ | --------------- | -------------------- |
| Sesión principal | claude-opus-5-5 | 54 | 65,635 | 12,270,540 | 47,741 | 28 | $3.74 |
| web-fetch: Check D1 Time Travel free plan | claude-haiku-5-5 | 2 | 10,360 | 4,510 | 1,662 | 0 | $0.00 |
| **Total** | claude-opus-5-5 | 54 | 65,635 | 12,270,540 | 47,741 |  | $3.74 |
| **Total** | claude-haiku-5-5 | 2 | 10,360 | 4,510 | 1,662 |  | $0.00 |

**Costo estimado total:** $3.74 (precios del 2026-12-02 de `.claude/odd-precios.json`).
<!-- odd-datos:{"tipo":"rama","rama":"spec/016-release","carril":null,"version":"0.2.0","desde":"2026-12-04T21:21:44.388Z","respuestas":56,"entrada":128,"escrituraCache":75867,"lecturaCache":12275050,"salida":49403,"minutos":28,"costo":3.73915,"porModelo":{"claude-opus-5-5":{"respuestas":54,"entrada":124,"escrituraCache":65511,"lecturaCache":12270540,"salida":47741},"claude-haiku-5-5":{"respuestas":2,"entrada":4,"escrituraCache":10356,"lecturaCache":4510,"salida":1662}}} -->
<!-- /odd-consumo:rama:spec/016-release -->
