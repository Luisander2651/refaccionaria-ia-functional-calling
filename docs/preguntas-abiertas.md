# Open questions

What is still to be decided. Each question has a fixed number and is cross-referenced with the spec index (`docs/specs/LEEME.md`, "Questions" column):

- **Blocks:** specs that **cannot be written** without the answer. They stay **Blocked** and the question is answered when that spec's turn comes.
- **Affects (with assumption):** specs that are written taking the assumption in the last column; if the answer differs, they are reviewed.

A question that neither blocks nor affects any spec says "—" and why it is still open. When answered, a question moves to "Answered" with the decision that closed it, and the specs it blocked become **To write**.

| #    | Question | To whom | Blocks | Affects (with assumption) | Assumption meanwhile |
| ---- | -------- | ------- | ------ | ------------------------- | -------------------- |
| P-07 | Does the free plan fit? Workers free (confirmed 2026-11-29): **10 ms CPU per request** (waiting on `fetch` doesn't count), **50 subrequests per invocation**, 100,000 requests/day, 128 MB memory. Password hashing (PBKDF2) may exceed 10 ms; a 200-line batch proposal call must fit the CPU and subrequest limits. | Mario Gutierrez | — | 002 (CA-12), 017, 019 | Measure in the first spec of each module; one D1 batch per call; lower the 200-line limit if it doesn't fit. |
| P-14 | Does the remote MCP + OAuth setup work as assumed? (a) Claude Desktop custom connectors with OAuth are available on the admin's Claude plan; (b) which libraries (official MCP SDK in stateless Streamable HTTP, Cloudflare `workers-oauth-provider`) and whether they need KV or Durable Objects, and whether those fit the free plan (KV free: 1,000 writes/day, to confirm). | Mario Gutierrez (a); checked in spec 017 (b) | — | 017 | (a) yes on the admin's current plan; (b) stateless MCP without Durable Objects, OAuth grants in KV, all within the free plan. If (a) fails, fall back to the local stdio option of decision 017 and record a new decision. |
| P-15 | `proponer_alta` suggests a brand that doesn't exist: does the tool refuse, or is it kept as text? | Mario Gutierrez | — | 019, 014 | Kept as text; the admin picks an existing brand or creates it when approving. |
| P-16 | OAuth token lifetimes for Claude Desktop. | Mario Gutierrez | — | 017 | Access token 1 h, refresh token 30 days, rotated on use; revocable from the panel. |
| P-17 | Brand name on the public site and the panel: the login says "Refaccionaria Gutiérrez" (decision 023), the first design copy shows "Juquilita" on the other screens, and the app is called "Refacciones Tortilleras". Which name goes on the header and the page title? | Mario Gutierrez | — | 007, 008, 009, 010 | "Refaccionaria Gutiérrez" on the login only; the other screens keep the brand of their design until their spec asks. |

## Answered

| # | Question | Answer | Decision | Specs unblocked |
| - | -------- | ------ | -------- | --------------- |
| P-11 | Margin when a part has none, and for new products from `proponer_alta`: default or set by the admin? | No default. The margin is required on every part; for new products the admin types it inside the new-product proposal before confirming. | 006 | 013, once P-01 was answered (decision 010) |
| P-04 | Rate limit numbers (general, login, MCP) and how to store the counters at zero cost. | Workers Rate Limiting binding (approximate, per Cloudflare location, 60 s window). Login 10 per minute per IP; the rest of `/api` 120 per minute per IP; `/mcp` 60 per minute per token (applied in spec 017). | 026 | None (it only affected 003 and 017, which were To write) |
| P-13 | Code scanners in CI besides Semgrep? | gitleaks (secrets) and OSV-Scanner (vulnerable dependencies), together with Semgrep and Dependabot. No CodeQL, Snyk or SonarQube. | 008 | None (it only affected 015, which was already To write) |
| P-01 | Contract of the parts table. | Only id (UUID), name, brand, buy price, margin % and calculated sell price; no codes, synonyms, measurements or image. | 010 | 008, 009, 012, 013 (006 still blocked by P-09 and P-10) |
| P-08 | Product images: R2 or external URLs? | No longer applies: parts have no image. | 010 | — |
| P-09 | Margin formula: on cost or on sale price? | Markup on cost: `sell = buy × (1 + margin/100)`. | 011 | 006 (with P-10) |
| P-10 | Rounding and VAT. | Rounded up to the next multiple of $5; the margin already includes the 16% VAT, the system doesn't add it. | 011 | 006 (with P-09) |
| P-12 | Can the admin type the sell price by hand? | No promotions. In manual create/edit and in new-product proposals the admin types the margin or the sell price, and the other is calculated; never below the buy price. | 012 | — (008 only affected) |
| P-05 | Low-confidence criterion for retrying with Sonnet 5.5. | No longer applies: there is no model call on our server; Claude Desktop reads the notes. | 017 | — (011 no longer applies) |
| P-06 | Maximum photo size and resolution. | No longer applies: photos never reach our server. | 017 | — (011 no longer applies) |
| P-02 | Login lockout. | 5 failures in 15 min for the same typed email + IP lock that pair for 15 min; a success resets the count; remaining attempts shown the same way for any email. | 022 | — (002 only affected) |
| P-03 | Session lifetime. | 8 h absolute, 1 h idle. | 022 | — (002 only affected) |
