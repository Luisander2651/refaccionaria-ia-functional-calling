# Fixes

A **fix** corrects a bug in something already merged into the main branch: the system doesn't do what `funcionamiento.md`, `decisiones.md` or a done spec says. It doesn't change what the system must do; that's what a spec is for.

- Each fix writes down the **cause**, the **test that reproduces the bug** and **where else it happened**, not just the fix.
- There are two formats (decided by `/odd:cambio`):
  - **Card (S):** [tarjeta.md](tarjeta.md). Small bug, no contracts, migrations or high-risk domains. Doesn't wait for approval, unless there are two reasonable solutions.
  - **Full:** [plantilla.md](plantilla.md). Touches a high-risk domain, data already stored wrong or a migration. Waits for approval before correcting.
- The procedure is in the `odd:fix` skill (`/odd:fix`).
- A bug found in the review of a spec whose PR is still open is **not** a fix: it is corrected in that spec.

## Version

A fix is **always PATCH**: it doesn't break contracts, doesn't add functionality and only carries backward-compatible migrations. If that's not possible, it moves to **Converted** and continues as a spec. The fix doesn't create the tag: `odd:publicar` gathers the **Done** fixes without "Released in".

## Statuses

| Status          | Means                                                            |
| --------------- | ---------------------------------------------------------------- |
| **Reported**    | The symptom was written down; it still has to be reproduced      |
| **Diagnosed**   | There is a test that reproduces it and a root cause; waiting for review (full only) |
| **Approved**    | The solution was approved (full only)                            |
| **In progress** | There is a `fix/NNN-name` branch with work                       |
| **Done**        | The PR was merged and the regression test passes                 |
| **Converted**   | Fixing it required changing a rule: it became a spec (which)     |

## Index

| Fix | Name | Format | Origin | Status | Released in | Notes |
| --- | ---- | ------ | ------ | ------ | ----------- | ----- |
| [001](001-login-cpu.md) | Login uses more CPU than the free plan allows | Full | 002 | Done | 0.2.1 | CA-12 of spec 002; PBKDF2 to 25,000 and rehash at login (decision 027) |
| [002](002-panel-design.md) | Panel screens do not follow the approved design | Full | 021, 004, 007 | Done | 0.3.0 | Shared `panel-*` styles from the design; spec 008 adopts them; header brand (decision 033) |
| [003](003-proposals-headings.md) | Proposal kind headings stuck to the left edge; price changes without a heading | Card | 029 | Done | 0.9.1 | Seen by Mario in 0.9.0 |
| [004](004-sticky-panel-header.md) | The panel side bar ends short of the bottom after scrolling (desktop) | Card | 022 | In progress | — | Seen by Mario in 0.9.1; design change, decision 055 |
