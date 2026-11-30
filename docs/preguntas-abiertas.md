# Open questions

What is still to be decided. Each question has a fixed number and is cross-referenced with the spec index (`docs/specs/LEEME.md`, "Questions" column):

- **Blocks:** specs that **cannot be written** without the answer. They stay **Blocked** and the question is answered when that spec's turn comes.
- **Affects (with assumption):** specs that are written taking the assumption in the last column; if the answer differs, they are reviewed.

A question that neither blocks nor affects any spec says "—" and why it is still open. When answered, a question moves to "Answered" with the decision that closed it, and the specs it blocked become **To write**.

| #    | Question | To whom | Blocks | Affects (with assumption) | Assumption meanwhile |
| ---- | -------- | ------- | ------ | ------------------------- | -------------------- |
| P-01 | Contract of the parts table: which fields (code, manufacturer part number, supplier codes, measurements, unit, buy price, margin %, sell price — decision 004 —, image…) and their types. Waiting for real purchase notes to define it. | Mario Gutierrez | 006, 008, 009, 012, 013 | — | Blocks any spec that creates the parts table. Login and scaffolding can go first. Blocking: answer it before writing specs 006, 008, 009, 012, 013. |
| P-02 | Login lockout: how many failed attempts, in what window, and for how long is it locked? Per account, per IP or both? | Mario Gutierrez | — | 002 | 5 failures in 15 min → 15 min lock, per account and per IP. |
| P-03 | Session lifetime: absolute expiry and idle expiry. | Mario Gutierrez | — | 002 | 8 h absolute, 1 h idle. |
| P-04 | Rate limit numbers (general, login, agent) and how to store counters at zero cost (Workers Rate Limiting binding, D1, or in-memory per isolate). | Mario Gutierrez | — | 002, 003, 011 | Login 10/min per IP; agent 10 notes/hour per session; public 120/min per IP. |
| P-05 | Low-confidence criterion for retrying with Sonnet 5.5: who decides it (the model reports confidence, or rules such as unreadable lines/totals that don't add up) and the threshold. | Mario Gutierrez | — | 011 | Retry if the model reports confidence < 0.7 or line totals don't match the note total. |
| P-06 | Maximum photo size and resolution. | Mario Gutierrez | — | 011 | 5 MB; JPEG, PNG, WebP. |
| P-07 | Does the free plan fit? Workers free (confirmed 2026-11-29): **10 ms CPU per request** (waiting on `fetch` doesn't count), **50 subrequests per invocation**, 100,000 requests/day, 128 MB memory. Password hashing (PBKDF2) may exceed 10 ms; an agent loop with many lines may exceed 50 subrequests. | Mario Gutierrez | — | 001, 002, 011 | Measure in the first spec of each module; split the agent into steps if needed. |
| P-08 | Product images in the catalog: stored in R2 (free tier) or external URLs? | Mario Gutierrez | — | 006, 008, 010 | R2. |
| P-09 | Margin formula: markup on cost (`sell = buy × (1 + %/100)`; 30% on $100 → $130) or margin on sale (`sell = buy / (1 − %/100)`; 30% on $100 → $142.86)? | Mario Gutierrez | 006 | 008, 012 | Markup on cost. Blocking: answer it before writing spec 006. |
| P-10 | Rounding of the sell price: to the cent, to the whole peso, or to a "nice" price (e.g. up to the next $5)? Do note prices include VAT (IVA), and does the sell price? | Mario Gutierrez | 006 | 008, 012 | Round half up to the cent; prices as written on the note, no VAT handling. Blocking: answer it before writing spec 006. |
| P-12 | Can the admin override the calculated sell price by hand (e.g. a promotion), and if so does a later note recalculate over the override? | Mario Gutierrez | — | 008, 014 | No override: sell price is always calculated; to change it, change the margin. |

## Answered

| # | Question | Answer | Decision | Specs unblocked |
| - | -------- | ------ | -------- | --------------- |
| P-11 | Margin when a part has none, and for new products from `proponer_alta`: default or set by the admin? | No default. The margin is required on every part; for new products the admin types it inside the new-product proposal before confirming. | 006 | None yet: 013 is still blocked by P-01 |
| P-13 | Code scanners in CI besides Semgrep? | gitleaks (secrets) and OSV-Scanner (vulnerable dependencies), together with Semgrep and Dependabot. No CodeQL, Snyk or SonarQube. | 008 | None (it only affected 015, which was already To write) |
