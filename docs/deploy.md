# Release

How Refacciones Tortilleras is released. The `odd:publicar` skill follows this document and **this document wins over the skill**: if the steps change, change them here.

## Environments

| Environment | Where | When it is released |
| ----------- | ----- | ------------------- |
| Local       | `bunx wrangler dev` with local D1 | Always |
| Staging     | — (none yet) | — |
| Production  | Cloudflare Workers + D1 | Only with `/odd:publicar` |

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
2. What is going to be released was already checked in staging (if there is staging).
3. Tests, lint, format and `/odd:seguridad` without critical or high findings.
4. New migrations since the last tag are backward compatible (below).
5. Release notes are in `docs/versiones.md`.

## Backward-compatible migrations

- **Allowed:** adding a table, a column that accepts `NULL` or has a default, an index.
- **Not allowed in a single version:** dropping or renaming a column or table, changing its type, adding a `NOT NULL` without a default. It's done in two versions: first the code stops using it; then the migration drops it.

## Steps to release to production

<!-- Mode: Action by tag (decision 007). The workflow, its secrets (Cloudflare API token and account id as GitHub secrets) and the database name are defined in spec 016. -->

1. Remote database backup: `bunx wrangler d1 export <DB_NAME> --remote --output=backups/<YYYY-MM-DD>.sql` (backups are not committed). Spec 016 decides whether the workflow does it as its first step.
2. Pending migrations: check with `bunx wrangler d1 migrations list <DB_NAME> --remote`; the workflow applies them (`wrangler d1 migrations apply <DB_NAME> --remote`) before deploying.
3. Tag `vX.Y.Z` on the release commit and push the tag. **Pushing the tag triggers the workflow that builds and deploys; production is never deployed from a local machine.**
4. Follow-up: the workflow run on GitHub Actions, then `bunx wrangler tail` for a few minutes looking for errors.

## Verify after releasing

- The public catalog loads and search works.
- Login works and the panel without a session responds 401.
- Security headers are present on the response.

## Revert

- Code: `bunx wrangler rollback` to the previous Worker version (emergency), then release the fix as the next tag.
- Database: migrations are backward compatible, so the previous code works with the new schema. If data was damaged, restore from the backup of step 1 (with Mario Gutierrez's approval).
- A published tag is never deleted or moved: if a version goes wrong, revert and release the next one.
