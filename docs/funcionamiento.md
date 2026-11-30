# How the system must work

What the system does, screen by screen or case by case, with its rules. It describes the **real** system: when a decision changes how something works, update it here. Specs cite these sections by number; they don't copy their rules.

Rules are written so they can be checked with a test: "a proposal never changes the catalog price until an admin confirms it", not "prices must be correct".

> Pre-filled from the project brief (2026-11-29). Nothing is built yet; each section is confirmed or adjusted by the spec that implements it.

## 1. What it is and for whom

A web catalog of spare parts for tortilla machines. Anyone can browse it without logging in. An admin maintains the catalog and uses an AI agent that reads photos of purchase notes to propose price updates and new products.

## 2. Users, roles and permissions

| Role              | Can                                                                 | Cannot                          |
| ----------------- | ------------------------------------------------------------------- | ------------------------------- |
| Visitor / customer | Search and view the catalog (read only)                            | Anything in the panel or agent  |
| Admin             | Everything in the panel: catalog CRUD, prices, agent, review tables | —                               |

- There is only one role with access to the panel: admin. Admins are created from the console; there is no sign-up.
- Every panel and agent endpoint without a valid session responds **401**.

## 3. Module 0 — Login

- Admin logs in with email and password. Passwords are stored hashed, never in plain text.
- The session is a cookie with `HttpOnly`, `Secure`, `SameSite=Strict` and an expiry (P-03).
- The admin can log out; after logout the session no longer works on the server.
- After several failed attempts, login is temporarily locked (P-02). The error message is the same for unknown email and wrong password.
- Password recovery: out of scope.

## 4. Module 1 — Public catalog

- Search by part name.
- Filter by brand. Search and filter can be combined (decision 005).
- Product page: name, brand and current sell price. No codes, measurements or image (decision 010).
- The public catalog is read only: no public route modifies data.
- The public catalog shows only the **sell price**; buy price and margin never appear in any public response (decision 004).

## 5. Module 2 — Admin panel

- CRUD of parts and brands. A part has only: id (UUID), name, brand, buy price, margin % and sell price (decision 010). Each part belongs to exactly one brand, which is also its category (decision 005). A brand with parts cannot be deleted.
- Every part has a **buy price**, a **margin %** and a **sell price** (decision 004). The margin belongs to each part, not to its brand: two parts of the same brand can have different margins.
- The margin is required: a part cannot be created (by hand or from a new-product proposal) without one, and there is no default margin (decision 006).
- When creating or editing a part, the admin types the buy price and **either the margin or the sell price**; the other is calculated (decision 012). Sell price from margin: rounded up to the next $5. Margin from sell price: `(sell − buy) / buy × 100`, two decimals, and the typed sell price is kept as typed (buy $1,237 and sell $1,700 → 37.43%, sell $1,700). The sell price can't be below the buy price. There are no promotions.
- The sell price is calculated by the server as `buy × (1 + margin / 100)` and rounded **up to the next multiple of $5** (decision 011). Example: $1,237 at 35% → $1,669.95 → $1,670. The margin already includes the 16% VAT; the system doesn't add VAT. Editing the buy price or the margin recalculates it (or the admin types the sell price and the margin is calculated — decision 012).
- Manual price editing. Every change is written to the audit log (who, when, old value, new value).

## 6. Module 3 — AI agent chat

1. The admin uploads a photo of a purchase note to the chat (JPEG, PNG or WebP, limited size — P-06). The photo is processed in memory and not stored.
2. The agent extracts each line: product name, quantity and price (notes don't carry codes — decision 010). The note price is the **new buy price** (decision 004).
3. For each line it calls `buscar_producto`, which searches parts by name, tolerating abbreviations and spelling differences (e.g. "Rodillo masa 8 inox" vs "Rodillo de masa 8\" acero inoxidable"), and returns the closest candidates with a match score (decision 010).
4. If it finds the product and the new buy price differs from the registered buy price:
   1. it calls `calcular_precio_venta(part_id, new_buy_price)`, which reads the part's registered margin and returns the new sell price (server code, not model arithmetic);
   2. it calls `proponer_actualizacion(part_id, new_buy_price, …)`. The server recalculates the sell price with the same function and stores the proposal: old/new buy price, margin used, old/new sell price, source note. The real prices do not change.
   3. Every part in the catalog has a margin (required field, decision 006), so the calculation always applies.
5. If it doesn't find the product, it calls `proponer_alta`, which stores the possible new product with the extracted data (name, buy price, supplier and source note — supplier and note stay on the proposal and the audit log, not on the part), a suggested brand, and **no margin**: the agent never suggests one and there is no default (decision 006).
6. If it is not sure about a match, it marks it as **doubtful** and offers the closest options, or sends it to possible new products.
7. The panel shows two review tables:
   - **Price updates:** product, old → new buy price, margin %, old → new sell price, and match (certain / doubtful). The new sell price is a suggestion the admin can change before confirming (decision 011).
   - **Possible new products:** extracted and suggested data, editable before approving. The row has **margin %** and **sell price** fields: the admin types one and the other is calculated (decisions 011 and 012). Until it has one of them, the row shows "needs margin" and cannot be confirmed (decision 006).
8. The admin confirms, edits or discards each row. **Only on confirmation** are the buy and sell prices updated or the product created, and that change is audited with the source note.
9. If the reading comes back with low confidence, it is retried with the stronger model (P-05).

Rules:

- Agent tools only read the catalog, calculate, or create proposals; none can modify the catalog.
- The sell price in a proposal is always the one the server calculates; a value sent by the model is ignored. Only the admin can change it, when confirming: it must be greater than zero and not below the buy price, and the audit log records it as set by hand next to the calculated value (decision 011).
- If the margin of a part changes between the proposal and the confirmation, the proposal is shown as outdated and its sell price recalculated before confirming (assumption until the Module 3 spec).
- Text extracted by the agent is shown as plain text, never interpreted as HTML.
- Agent use has a stricter rate limit; when exceeded it responds **429** (P-04).

## 7. What it does not do (yet)

- Inventory and stock.
- Sales, cart or payments.
- Password recovery by email.
