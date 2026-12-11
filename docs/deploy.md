# Release

How Refacciones Tortilleras is released. The `odd:publicar` skill follows this document and **this document wins over the skill**: if the steps change, change them here.

## Environments

| Environment | Where | When it is released |
| ----------- | ----- | ------------------- |
| Local       | `bunx wrangler dev` with local D1 | Always |
| Staging     | — (none: decision 021) | — |
| Production  | Cloudflare Workers (`workers.dev`) + D1 `refacciones` | Only with `/odd:publicar`: tag `vX.Y.Z` → release workflow, approved by Mario |

## Versions (semver)

Each production release has a version `MAJOR.MINOR.PATCH` and a tag `vMAJOR.MINOR.PATCH`.

| Bump      | When                                                    |
| --------- | ------------------------------------------------------- |
| **MAJOR** | Breaks compatibility: a D1 migration that is not backward compatible; removing or renaming a public catalog route or a field it returns; a change that invalidates existing admin sessions or pending proposals |
| **MINOR** | New functionality; everything previous keeps working   |
| **PATCH** | Fix of a bug (every fix is PATCH)                       |

- While the system is in `0.x`, MINOR plays the role of MAJOR.
- If only fixes go in, it's PATCH; if any spec goes in, the spec decides.

## Before releasing

1. The main branch is clean and up to date.
2. There is no staging (decision 021): what is released was checked locally with `bun run dev`.
3. Tests, lint, format and `/odd:seguridad` without critical or high findings.
4. New migrations since the last tag are backward compatible (below).
5. Release notes are in `docs/versiones.md`.

## Backward-compatible migrations

- **Allowed:** adding a table, a column that accepts `NULL` or has a default, an index.
- **Not allowed in a single version:** dropping or renaming a column or table, changing its type, adding a `NOT NULL` without a default. It's done in two versions: first the code stops using it; then the migration drops it.

## One-time setup (before the first release)

Done once by Mario, in this order (spec 016, decision 021). Nothing here goes in the repo except the database id.

1. **Production database.** `bunx wrangler login`, then `bunx wrangler d1 create refacciones`. If wrangler offers to add the binding to the configuration, answer **No**: it adds a second binding with `"remote": true`, which would send `wrangler dev` and the tests to the production database. Copy the `database_id` it prints into `wrangler.jsonc` (`d1_databases[0].database_id`), in a PR. The id is not a secret. `scripts/wrangler-config.test.ts` fails if a remote binding sneaks in. (Done 2026-12-04: `50b8dd28-721d-42f4-a1d7-7511b28bc0fe`.)
2. **Cloudflare API token.** Cloudflare dashboard → My Profile → API Tokens → Create Token → Custom token:
   - Permissions: **Account · Workers Scripts · Edit** and **Account · D1 · Edit**. Nothing else; if wrangler asks for another permission, add only that one and write it down here.
   - Account resources: only this account. No IP filter (GitHub runners change IP). An expiry date is recommended (for example, one year); write it down to renew it.
   - Copy the token once; it is not shown again. Also copy the **account id** (dashboard → Workers & Pages → right column).
3. **GitHub environment.** Repo → Settings → Environments → New environment `production`:
   - Required reviewers: Mario. Enable "Prevent self-review" only if someone else ever releases.
   - Deployment branches and tags: "Selected branches and tags" → add the tag rule `v*`.
   - Environment secrets: `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. **Not** as repository secrets.
4. **Tag ruleset.** Repo → Settings → Rules → Rulesets → New tag ruleset `release tags`: target `v*`, enforcement Active, rules "Restrict creations", "Restrict updates" and "Restrict deletions", bypass list only Repository admin. A published tag can't be moved or deleted.
5. **Production URL.** As a variable of the environment `production` (Settings → Environments → production → Environment variables; done this way on 2026-12-04) or of the repo (Settings → Secrets and variables → Actions → **Variables**): `PRODUCTION_URL` = `https://refacciones-tortilleras.<account subdomain>.workers.dev` (no trailing slash). It is a variable, not a secret. The subdomain appears in Workers & Pages → the account's `workers.dev` subdomain.
6. **Branch protection on `main`** (if not done after spec 015): Settings → Branches → rule for `main` → "Require status checks to pass" with `quality`, `semgrep`, `gitleaks` and `osv-scanner`.
7. **Admin user** (after the release that includes spec 002 has applied migration `0002_auth.sql`): in a shell with `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` set (the same token works: it has D1 edit), run `bun scripts/create-admin.ts <email> --remote`. It prints the password once; keep it in a password manager. Running it again with the same email resets the password and closes that admin's sessions (decision 022).
8. **OAuth KV namespace** (before the release that includes spec 017, decision 042): `bunx wrangler kv namespace create OAUTH_KV`. If wrangler offers to add the binding to the configuration, answer **No**. Copy the `id` it prints into `wrangler.jsonc` (`kv_namespaces[0].id`, next to `"binding": "OAUTH_KV"`), in a PR. The id is not a secret. Without it, `wrangler deploy` would try to create a namespace on its own with the release token. The API token of step 2 stays as it is: binding an existing namespace needs no KV permission; if wrangler asks for one, add only **Account · Workers KV Storage · Edit** and write it down here. Nothing else is needed for OAuth: there is no OAuth secret (the library keeps everything in KV). (Done 2026-12-11: `2935774e3eff46ae8ef35d091a456556`.)

## Steps to release to production

Mode: Action by tag (decisions 007 and 021). The workflow is `.github/workflows/release.yml`.

1. `main` is up to date and its CI is green; `docs/versiones.md` has the notes for the version (`/odd:publicar` writes them).
2. Check the pending migrations: `bunx wrangler d1 migrations list refacciones --remote`. They must be backward compatible (above).
3. Create and push the tag on the release commit of `main`: `git tag vX.Y.Z && git push origin vX.Y.Z`. **Pushing the tag starts the workflow; production is never deployed from a local machine.**
4. The `checks` job runs: the tag must be on `main`, then install, types, Biome, tests and build.
5. The `deploy` job waits for approval: GitHub → Actions → the run → "Review deployments" → approve `production`.
6. The `deploy` job, in order:
   1. records the D1 **Time Travel bookmark** (the restore point) in the run summary;
   2. applies the migrations (`wrangler d1 migrations apply refacciones --remote`);
   3. deploys the Worker, labeled with the tag (`wrangler deploy --tag vX.Y.Z`);
   4. calls `GET $PRODUCTION_URL/api/health` and checks 200, the body and the security headers (`scripts/health-check.ts`).
7. Follow-up: `bunx wrangler tail` for a few minutes looking for errors.

If a step fails, the following ones don't run: a failed migration doesn't deploy, and a failed check leaves the summary with the way back.

## Verify after releasing

- The workflow run is green and its summary shows the restore point.
- The public catalog loads and search works.
- Login works and the panel without a session responds 401 (once spec 002 exists).
- Security headers, including `Strict-Transport-Security`, are present on the response (the health check already verifies them on `/api/health`).
- MCP (once spec 017 is released): `GET $PRODUCTION_URL/.well-known/oauth-authorization-server` answers 200 and names `/oauth/authorize`, `/token` and `/register`; `POST $PRODUCTION_URL/mcp` without a token answers 401 with `WWW-Authenticate`. Then connect Claude Desktop following `docs/mcp-instalacion.md` (spec 017 CA-11).

## Revert

- **Code:** `bunx wrangler rollback` to the previous Worker version (emergency; `bunx wrangler deployments list` shows the versions with their tag). Then fix and release the next tag.
- **Database:** migrations are backward compatible, so the previous code works with the new schema; rolling back the code doesn't need a restore.
- **Damaged data:** only with Mario's approval, restore the bookmark from the release summary: `bunx wrangler d1 time-travel restore refacciones --bookmark=<bookmark>`. It overwrites the database in place and cancels queries in flight; anything written after the bookmark is lost. The restore prints the previous bookmark, so it can itself be undone. Bookmarks are kept **7 days** on the free plan (decision 021).
- A published tag is never deleted or moved (the ruleset blocks it): if a version goes wrong, revert and release the next one.
