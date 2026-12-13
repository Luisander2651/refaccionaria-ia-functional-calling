# How the system must work

What the system does, screen by screen or case by case, with its rules. It describes the **real** system: when a decision changes how something works, update it here. Specs cite these sections by number; they don't copy their rules.

Rules are written so they can be checked with a test: "a proposal never changes the catalog price until an admin confirms it", not "prices must be correct".

> Pre-filled from the project brief (2026-11-29). Nothing is built yet; each section is confirmed or adjusted by the spec that implements it.

## 1. What it is and for whom

A web catalog of spare parts for tortilla machines. Anyone can browse it without logging in. An admin maintains the catalog and, from Claude Desktop, uses an MCP server that lets Claude look up parts and propose price changes, new products and removals (for example from photos of purchase notes); the admin approves or rejects each proposal in the panel (decision 017).

## 1.1 Main flow

The flow the system exists for, walked end to end by an automated test (minimum fixed M-3, decision 056):

1. From Claude Desktop, the admin asks for a price change; Claude finds the part (`buscar_refaccion`) and proposes it (`proponer_cambio_precio`) through `/mcp` with the admin's OAuth token.
2. In the panel, "Propuestas por revisar", the admin confirms it.
3. The public catalog shows the new price; the Bitácora shows the change as "Propuesta de Claude".

Nothing changes in the catalog between steps 1 and 2.

## 2. Users, roles and permissions

| Role              | Can                                                                 | Cannot                          |
| ----------------- | ------------------------------------------------------------------- | ------------------------------- |
| Visitor / customer (also employees) | Search and view the catalog (read only, no AI) | Anything in the panel or the MCP server |
| Admin             | Everything in the panel: catalog CRUD, prices, review and approval of proposals; connecting Claude Desktop to the MCP server | — |

- There is only one role with access to the panel and the MCP server: admin. Admins are created from the console; there is no sign-up.
- Every panel endpoint without a valid session responds **401**. The MCP endpoint without a valid OAuth token bound to an admin responds **401** (decision 020).

## 3. Module 0 — Login

- Admin logs in with email and password. Passwords are stored hashed, never in plain text.
- The session is a cookie with `HttpOnly`, `Secure`, `SameSite=Strict`; it lasts 8 h at most from login, or 1 h without use (decision 022).
- The admin can log out; after logout the session no longer works on the server.
- After 5 failed attempts in 15 minutes for the same typed email from the same IP, that pair is locked for 15 minutes, even with the right password; a success resets the count (decision 022). The error message is the same for unknown email and wrong password, and it says how many attempts are left, counted the same way whether the email exists or not.
- Admins are created, and their passwords reset, from the console with `scripts/create-admin.ts`, which generates a 24-character password (decision 022).
- Password recovery by email: out of scope; the admin resets it from the console.

## 4. Module 1 — Public catalog

- Search by part name, ignoring capitals and accents; a part matches when every typed word appears in its name (decision 037).
- Filter by brand; only brands with active parts are offered. Search and filter can be combined (decision 005).
- Results are sorted by name, 24 at a time ("Ver más"); each shows name, brand and sell price, never a last-updated date (decision 037).
- Product page: name, brand and current sell price. No codes, measurements or image (decision 010).
- The public catalog is read only: no public route modifies data.
- The public catalog shows only the **sell price**; buy price and margin never appear in any public response (decision 004).
- Inactive parts (decision 019) don't appear in search, brand filter or product page (the product page of an inactive part answers 404).

## 5. Module 2 — Admin panel

- CRUD of parts and brands. A part has only: id (UUID), name, brand, buy price, margin % and sell price (decision 010). Each part belongs to exactly one brand, which is also its category (decision 005). A brand with parts cannot be deleted.
- Every part has a **buy price**, a **margin %** and a **sell price** (decision 004). The margin belongs to each part, not to its brand: two parts of the same brand can have different margins.
- The margin is required: a part cannot be created (by hand or from a new-product proposal) without one, and there is no default margin (decision 006).
- When creating or editing a part, the admin types the buy price and **either the margin or the sell price**; the other is calculated (decision 012). Sell price from margin: rounded up to the next $5. Margin from sell price: `(sell − buy) / buy × 100`, two decimals, and the typed sell price is kept as typed (buy $1,237 and sell $1,700 → 37.43%, sell $1,700). The sell price can't be below the buy price. There are no promotions.
- Limits (decision 031): buy and sell price from $0.01 to $1,000,000.00, margin from 0 % to 1,000 %, price changes by percentage from −90 % to +1,000 %; anything outside is refused, never adjusted.
- The sell price is calculated by the server as `buy × (1 + margin / 100)` and rounded **up to the next multiple of $5** (decision 011). Example: $1,237 at 35% → $1,669.95 → $1,670. The margin already includes the 16% VAT; the system doesn't add VAT. Editing the buy price or the margin recalculates it (or the admin types the sell price and the margin is calculated — decision 012).
- Manual price editing. Every change is written to the audit log (who, when, old value, new value).
- A part can be **deactivated** and **reactivated** (decision 019); both are audited. Parts are never deleted from the panel once they have audit history.
- MCP access: the panel lists the admin's connected Claude Desktop sessions (OAuth grants) and can revoke them; after revoking, `/mcp` answers 401 to that token (decision 020).

## 6. Module 3 — AI through an MCP server (Claude Desktop)

> Until 2026-12-04 this module was an agent inside the Worker calling the Anthropic API from photos uploaded to the panel. Decision 017 replaced it with an MCP server; the old description is in the git history and in decisions 002 and 004.

### 6.1 Connection

1. The admin adds the MCP server (`https://<domain>/mcp`) to Claude Desktop as a custom connector, following `docs/mcp-instalacion.md`, and uses it with their own Claude subscription. The system makes no call to the Anthropic API and holds no model key (decision 017).
2. When connecting, Claude Desktop opens our page "Conectar Claude Desktop" (OAuth): the admin logs in with the panel's rules, and a consent card shows the client's name and where the access is sent, with "Permitir" and "Cancelar" (decisions 042 and 043). Without a valid, unexpired, unrevoked token bound to an admin who still exists, `/mcp` answers **401** (decision 020). The access token lasts 1 hour and renews itself; the connection expires after 30 days without use. `/mcp` takes up to 60 requests a minute per token (429 over it).
3. The panel's "Conexiones MCP" screen lists the admin's connections (client name, where access is sent, date connected) and disconnects any of them; `/mcp` and the token renewal refuse that connection at once. Resetting an admin's password with `scripts/create-admin.ts` ends every connection made before the reset (decision 045; spec 025).
4. Note photos, price lists and the conversation stay in Claude Desktop; they never reach our server. Our server only receives tool calls.

### 6.2 Tools

The AI never touches the database: it only calls these tools, and each one calls a service. There are no other tools.

| Tool | Kind | What it does |
| ---- | ---- | ------------ |
| `buscar_refaccion` | Read | Searches parts by name (tolerant to abbreviations and spelling) and/or brand; returns id, name, brand, buy price, margin, sell price, active flag and a match score. Includes inactive parts, marked as such. |
| `obtener_detalle` | Read | One part with its prices, margin, active flag and its pending proposals. |
| `listar_propuestas` | Read | Proposals filtered by state (pending, approved, rejected, superseded), batch or part; newest first, 50 by default, 100 at most. Lists every admin's proposals, without admin data (decision 050). Price changes since spec 019; new products and deactivations with spec 027. |
| `proponer_cambio_precio` | Proposal | One part or a batch of parts: new buy price or new sell price (6.4). |
| `proponer_alta` | Proposal | A possible new product (6.5). |
| `proponer_baja` | Proposal | Deactivating a part (6.6). |

- **How `buscar_refaccion` matches** (decision 047; spec 018): capitals, accents and punctuation don't matter. Each typed word is compared with the words of the name: same word, abbreviation (a name word starts with it), contained, or one letter off (two for words of 7+ letters). A part is a result when at least half of the typed words match; results go by match score, then name. A brand, if given, must match word by word. Up to 20 results by default, 50 at most.
- Since spec 019, `obtener_detalle` lists the part's pending price proposals (up to 20).
- Read tools may return buy price and margin: they go only to the authenticated admin's Claude, never to a public route (S-13 covers public routes).
- Every tool argument is validated with zod on the server: ids must exist, prices > 0 in integer cents, percentages bounded, every string and array length bounded. An invalid call creates nothing and returns an error Claude can read.
- Tool results are data (JSON), never HTML, and text in them is shown as plain text in the panel.

### 6.3 What every proposal stores

- **Current value**, read by the server from the catalog when the proposal is created (never sent by Claude).
- **Proposed value**, calculated or validated by the server.
- **Reason**: required, bounded text sent by Claude (for example "supplier note raised the price").
- **Origin**: a bounded text sent by Claude ("Note Supplier X 2026-12-01", "admin order in chat") plus a stamp the server adds and Claude can't change: channel `mcp`, admin and timestamp (decision 018).
- **State**: pending → approved, rejected or superseded. Only pending proposals can be approved or rejected.
- **Batch**, when it was created together with others in one call.

### 6.4 Price change (`proponer_cambio_precio`)

1. Each line says **which price** changes (decision 018):
   - **buy price**: the sell price is recalculated from the part's margin (decision 011, rounded up to $5);
   - **sell price**: rounded up to the next $5 when it comes from a percentage, kept as given when it is an absolute value, and the margin is derived (decision 012). The sell price can't be below the buy price.
2. Each line gives a **percentage** (e.g. +10) or an **absolute value** in pesos. With a percentage, **the server** calculates the new value from the current one; the model never does price arithmetic. A buy price from a percentage is rounded to the cent.
3. If the admin's order doesn't say which price ("raise brand X 10%"), Claude asks before proposing. (This is an instruction for Claude written in the tool description; the server requires the field either way.)
4. A call with more than one line creates a **batch**: one proposal per part, one origin. At most **200 lines per call** and **1,000 new proposals per day per admin**; over either limit the call creates nothing and answers an error (decision 020).
5. A line whose proposed prices equal the current ones creates no proposal and is reported back as "no change".
   - **All or nothing** (decision 050): if any line is invalid (unknown or **inactive** part, the same part twice, out of range, sell below buy, more than two decimals), the call creates nothing and the answer lists each bad line with its reason. Inactive parts get no price proposals: reactivate them first.
   - Every call that creates proposals creates one batch, even with one line. The daily limit counts the **last 24 hours** (decision 050).
6. If the part already has a **pending price proposal**, the old one becomes **superseded** and only the new one can be approved (decision 018).
7. A purchase note is handled the same way: Claude reads the photo in Claude Desktop, finds each line with `buscar_refaccion` and proposes the note price as the new buy price; lines not found go to `proponer_alta`.

### 6.5 New product (`proponer_alta`)

- Stores name, buy price, suggested brand, reason and origin (supplier and note stay on the proposal and the audit log, not on the part — decision 010).
- **No margin**: the tool doesn't accept one and there is no default (decision 006).
- If the suggested brand doesn't exist, it is kept as text and the admin chooses or creates the brand when approving (decision 049).
- A pending new-product proposal with the same name (case and spaces ignored) is superseded by the new one.
- **As built in spec 027:** a brand that matches an existing one (ignoring capitals, accents and spaces, decision 030) is linked to it; otherwise its text is kept (decision 049). If a part (active or inactive) already has the same name, the proposal is still created and marked as a **possible duplicate** with that part's id (decision 053). All or nothing per call, 200 lines, and the 1,000-in-24-hours limit counts every kind of proposal (decision 050). Reviewing them in the panel is spec 029.

### 6.6 Deactivation (`proponer_baja`)

- Stores the part, reason and origin. Approving it marks the part inactive (decision 019); it can be reactivated from the panel.
- A proposal for an already inactive part is rejected by the tool with an error.
- **As built in spec 027:** the part's `updated_at` is stored with the proposal (for the outdated check when approving, spec 029); a new deactivation of the same part supersedes the pending one; all or nothing per call.

### 6.7 Review in the admin app

- The panel shows the pending proposals grouped by batch, with current → proposed value, reason, origin (Claude's text and the server stamp) and, for price changes, buy price, margin and sell price before and after.
- **Price changes:** the proposed sell price is a suggestion the admin can change before approving (decision 011).
- **New products:** the row has **margin %** and **sell price** fields; the admin types one and the other is calculated (decisions 011 and 012). Until it has one, it shows "needs margin" and can't be approved (decision 006).
- A batch can be **approved or rejected whole** or **row by row** (decision 018).
- **As built in spec 014** (decision 051), for price changes: the screen "Propuestas por revisar" (`/admin/propuestas`) shows one card per batch with a pending row (origin text and server stamp), and each row with current → proposed buy, margin and sell, the reason, an editable **"Precio de venta"**, and "Confirmar" / "Rechazar"; the batch has "Confirmar lote" / "Rechazar lote". Rows are marked "Desactualizada" (part changed since; prices recalculated), "Refacción inactiva" (only reject) or by their state. The side navigation shows "Propuestas" with the pending count, and "Refacciones" shows "Tienes N propuestas por revisar." No row checkboxes and no approving by match level.

### 6.8 Approve and reject

1. **Approve** applies the change and writes its audit entry (who approved, when, old value, new value, origin and the proposal) in the same D1 batch, and marks the proposal approved. The server re-reads the proposal, checks it is pending and recalculates the prices (S-08).
2. **Reject** changes nothing in the catalog; the proposal is marked rejected with who and when.
3. If the part's current value changed after the proposal was created (another approval, a manual edit, a margin change), the proposal is shown as **outdated** and its prices are recalculated from the current values before approving.
4. Approving or rejecting twice has no further effect.
5. **As built in spec 014** (decision 051): approving always recalculates from the part's current prices with the stored change; if the result equals the current price, the proposal is approved with no catalog change and no audit entry. A batch approves every pending row; rows of inactive parts, or whose part changed in the same instant, stay pending and are reported. An inactive part's proposal can only be rejected.
6. **As built in spec 029** (decision 054): a new product is created with the name and buy price of the proposal; the admin picks the brand (or creates the one Claude sent; an existing name key is reused) and types the margin or the sell price. A deactivation applies while the part is active, even if its price changed. Approving a batch creates only the new products whose margin and brand come with it; the rest stay pending as "needs margin". Every approval writes its audit entry (`create`, `deactivate`) with origin "proposal".

### 6.9 Rules

- No tool can modify the catalog; only an admin approval in the panel applies a price change, creates a product or deactivates a part (decision 017).
- Every price is calculated by the shared server function; a price computed by the model is never accepted (an absolute value the admin dictated is accepted only after the same validation as a typed price).
- Text that comes from Claude (names, reasons, origins) is data and is shown as plain text, never as HTML.
- Example acceptance: "raise brand X rollers 10%" → Claude asks buy or sell, finds the parts with `buscar_refaccion` and calls `proponer_cambio_precio` once → one pending batch; no catalog price changes. Approving the batch applies the prices with one audit entry per part; rejecting it leaves the catalog as it was.

## 7. What it does not do (yet)

- Inventory and stock (a `proponer_cambio_stock` tool was asked for on 2026-12-04 and left out — decision 018).
- Importing a supplier price list as a separate tool (a list is handled with the batch price change and `proponer_alta` — decision 018).
- AI on the public catalog, or any AI call made by our own server (decision 017).
- Sales, cart or payments.
- Password recovery by email.
