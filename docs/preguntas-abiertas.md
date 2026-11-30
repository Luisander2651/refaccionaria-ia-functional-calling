# Open questions

What is still to be decided. Each question has a fixed number and is cross-referenced with the spec index (`docs/specs/LEEME.md`, "Questions" column):

- **Blocks:** specs that **cannot be written** without the answer. They stay **Blocked** and the question is answered when that spec's turn comes.
- **Affects (with assumption):** specs that are written taking the assumption in the last column; if the answer differs, they are reviewed.

A question that neither blocks nor affects any spec says "—" and why it is still open. When answered, a question moves to "Answered" with the decision that closed it, and the specs it blocked become **To write**.

| #    | Question | To whom | Blocks | Affects (with assumption) | Assumption meanwhile |
| ---- | -------- | ------- | ------ | ------------------------- | -------------------- |
| P-02 | Login lockout: how many failed attempts, in what window, and for how long is it locked? Per account, per IP or both? | Mario Gutierrez | — | 002 | 5 failures in 15 min → 15 min lock, per account and per IP. |
| P-03 | Session lifetime: absolute expiry and idle expiry. | Mario Gutierrez | — | 002 | 8 h absolute, 1 h idle. |
| P-04 | Rate limit numbers (general, login, agent) and how to store counters at zero cost (Workers Rate Limiting binding, D1, or in-memory per isolate). | Mario Gutierrez | — | 002, 003, 011 | Login 10/min per IP; agent 10 notes/hour per session; public 120/min per IP. |
| P-05 | Low-confidence criterion for retrying with Sonnet 5.5: who decides it (the model reports confidence, or rules such as unreadable lines/totals that don't add up) and the threshold. | Mario Gutierrez | — | 011 | Retry if the model reports confidence < 0.7 or line totals don't match the note total. |
| P-06 | Maximum photo size and resolution. | Mario Gutierrez | — | 011 | 5 MB; JPEG, PNG, WebP. |
| P-07 | Does the free plan fit? Workers free (confirmed 2026-11-29): **10 ms CPU per request** (waiting on `fetch` doesn't count), **50 subrequests per invocation**, 100,000 requests/day, 128 MB memory. Password hashing (PBKDF2) may exceed 10 ms; an agent loop with many lines may exceed 50 subrequests. | Mario Gutierrez | — | 001, 002, 011 | Measure in the first spec of each module; split the agent into steps if needed. |
| P-12 | Can the admin type the sell price by hand from the admin panel (outside a proposal), e.g. for a promotion? In proposals it is already allowed (decision 011). | Mario Gutierrez | — | 008 | Same rule as in proposals: allowed, > 0 and ≥ buy price, audited as set by hand; the next note recalculates from the margin. |

## Answered

| # | Question | Answer | Decision | Specs unblocked |
| - | -------- | ------ | -------- | --------------- |
| P-11 | Margin when a part has none, and for new products from `proponer_alta`: default or set by the admin? | No default. The margin is required on every part; for new products the admin types it inside the new-product proposal before confirming. | 006 | 013, once P-01 was answered (decision 010) |
| P-13 | Code scanners in CI besides Semgrep? | gitleaks (secrets) and OSV-Scanner (vulnerable dependencies), together with Semgrep and Dependabot. No CodeQL, Snyk or SonarQube. | 008 | None (it only affected 015, which was already To write) |
| P-01 | Contract of the parts table. | Only id (UUID), name, brand, buy price, margin % and calculated sell price; no codes, synonyms, measurements or image. | 010 | 008, 009, 012, 013 (006 still blocked by P-09 and P-10) |
| P-08 | Product images: R2 or external URLs? | No longer applies: parts have no image. | 010 | — |
| P-09 | Margin formula: on cost or on sale price? | Markup on cost: `sell = buy × (1 + margin/100)`. | 011 | 006 (with P-10) |
| P-10 | Rounding and VAT. | Rounded up to the next multiple of $5; the margin already includes the 16% VAT, the system doesn't add it. | 011 | 006 (with P-09) |
