/**
 * D1 schema in TypeScript (decision 024): the single source for drizzle-kit, which generates
 * the migrations in migrations/ (applied by wrangler). Property names are the column names,
 * snake_case, so row types read the same as the SQL. Dates are ISO 8601 UTC text.
 */
import { sql } from 'drizzle-orm';
import { check, index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

/** Spec 002: panel admins. Email stored trimmed and lowercase. */
export const admins = sqliteTable('admins', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  password_hash: text('password_hash').notNull(),
  password_salt: text('password_salt').notNull(),
  password_iterations: integer('password_iterations').notNull(),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
  /**
   * Spec 025 (decision 045): when the password was last reset with `scripts/create-admin.ts`.
   * NULL until the first reset. `/mcp` refuses connections made before it. The rehash at login
   * (decision 027) does not set it.
   */
  password_changed_at: text('password_changed_at'),
});

/** Spec 002: sessions; only the SHA-256 of the token is stored. */
export const sessions = sqliteTable(
  'sessions',
  {
    token_hash: text('token_hash').primaryKey(),
    admin_id: text('admin_id')
      .notNull()
      .references(() => admins.id),
    created_at: text('created_at').notNull(),
    last_seen_at: text('last_seen_at').notNull(),
    expires_at: text('expires_at').notNull(),
    revoked_at: text('revoked_at'),
  },
  (t) => [index('sessions_admin').on(t.admin_id)],
);

/** Spec 002: login attempts for the email + IP lockout (decision 022). */
export const login_attempts = sqliteTable(
  'login_attempts',
  {
    id: integer('id').primaryKey(),
    email: text('email').notNull(),
    ip: text('ip').notNull(),
    attempted_at: text('attempted_at').notNull(),
    succeeded: integer('succeeded').notNull(),
  },
  (t) => [index('login_attempts_pair').on(t.email, t.ip, t.attempted_at)],
);

/**
 * Spec 004 (decision 029): audit log, append-only. Triggers in a custom migration refuse
 * UPDATE and DELETE. No FK to parts (spec 006; SQLite can't add one later). Values are JSON
 * text validated by `shared/audit.ts`.
 */
export const audit_log = sqliteTable(
  'audit_log',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    at: text('at').notNull(),
    admin_id: text('admin_id')
      .notNull()
      .references(() => admins.id),
    admin_email: text('admin_email').notNull(),
    kind: text('kind').notNull(),
    part_id: text('part_id').notNull(),
    part_name: text('part_name').notNull(),
    old_value: text('old_value'),
    new_value: text('new_value').notNull(),
    origin: text('origin').notNull(),
    proposal_id: text('proposal_id'),
    origin_text: text('origin_text'),
  },
  (t) => [index('audit_log_at').on(t.at), index('audit_log_kind_at').on(t.kind, t.at)],
);

/**
 * Spec 005 (decisions 005 and 030): brands, also the category of their parts. `name` as typed
 * (tidied); `name_key` without capitals, accents or extra spaces, unique: one brand per key.
 */
export const brands = sqliteTable(
  'brands',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    name_key: text('name_key').notNull(),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (t) => [
    uniqueIndex('brands_name_key_unique').on(t.name_key),
    // Spec 024 (decision 040): the public catalog's version reads max(updated_at) from it.
    index('brands_updated_at').on(t.updated_at),
  ],
);

/**
 * Spec 006 (decisions 010, 019 and 031): parts. Prices in integer cents, margin in hundredths of
 * a percent; the database itself refuses impossible prices. Every price comes from
 * `shared/pricing.ts`.
 */
export const parts = sqliteTable(
  'parts',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    brand_id: text('brand_id')
      .notNull()
      .references(() => brands.id),
    buy_cents: integer('buy_cents').notNull(),
    margin_bp: integer('margin_bp').notNull(),
    sell_cents: integer('sell_cents').notNull(),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
    // Spec 009 (decision 037): the name without capitals or accents (`searchKey`), for the public
    // search. Technical, not a field of the part; data access writes it with every name.
    search_key: text('search_key').notNull().default(''),
  },
  (t) => [
    index('parts_brand').on(t.brand_id),
    // Spec 024 (decision 040): the public catalog's version reads max(updated_at) from it.
    index('parts_updated_at').on(t.updated_at),
    check('parts_buy_positive', sql`${t.buy_cents} > 0`),
    check('parts_margin_not_negative', sql`${t.margin_bp} >= 0`),
    check('parts_sell_not_below_buy', sql`${t.sell_cents} >= ${t.buy_cents}`),
  ],
);

/**
 * Spec 019 (decisions 018, 020, 050): proposals live apart from the catalog. A batch is one tool
 * call: Claude's origin text plus the server stamp (channel, admin from the token, time).
 */
export const proposal_batches = sqliteTable(
  'proposal_batches',
  {
    id: text('id').primaryKey(),
    admin_id: text('admin_id')
      .notNull()
      .references(() => admins.id),
    channel: text('channel').notNull(),
    origin: text('origin').notNull(),
    created_at: text('created_at').notNull(),
  },
  (t) => [
    index('proposal_batches_admin_created').on(t.admin_id, t.created_at),
    check('proposal_batches_channel', sql`${t.channel} IN ('mcp')`),
  ],
);

/**
 * Spec 019: one price change proposed for one part. The current prices are read by the server
 * when it is created; the proposed ones come from `shared/pricing.ts` `changePrice`.
 */
export const price_proposals = sqliteTable(
  'price_proposals',
  {
    id: text('id').primaryKey(),
    batch_id: text('batch_id')
      .notNull()
      .references(() => proposal_batches.id),
    part_id: text('part_id')
      .notNull()
      .references(() => parts.id),
    field: text('field').notNull(),
    change_percent_bp: integer('change_percent_bp'),
    change_value_cents: integer('change_value_cents'),
    current_buy_cents: integer('current_buy_cents').notNull(),
    current_margin_bp: integer('current_margin_bp').notNull(),
    current_sell_cents: integer('current_sell_cents').notNull(),
    current_part_updated_at: text('current_part_updated_at').notNull(),
    proposed_buy_cents: integer('proposed_buy_cents').notNull(),
    proposed_margin_bp: integer('proposed_margin_bp').notNull(),
    proposed_sell_cents: integer('proposed_sell_cents').notNull(),
    reason: text('reason').notNull(),
    state: text('state').notNull().default('pending'),
    decided_by: text('decided_by').references(() => admins.id),
    decided_at: text('decided_at'),
    created_at: text('created_at').notNull(),
  },
  (t) => [
    index('price_proposals_part_state').on(t.part_id, t.state),
    index('price_proposals_batch').on(t.batch_id),
    index('price_proposals_state_created').on(t.state, t.created_at),
    check('price_proposals_field', sql`${t.field} IN ('buy', 'sell')`),
    check(
      'price_proposals_state',
      sql`${t.state} IN ('pending', 'approved', 'rejected', 'superseded')`,
    ),
    check(
      'price_proposals_one_change',
      sql`(${t.change_percent_bp} IS NULL) <> (${t.change_value_cents} IS NULL)`,
    ),
    check('price_proposals_buy_positive', sql`${t.proposed_buy_cents} > 0`),
    check(
      'price_proposals_sell_not_below_buy',
      sql`${t.proposed_sell_cents} >= ${t.proposed_buy_cents}`,
    ),
  ],
);

/**
 * Spec 027 (decisions 006, 049, 053): a possible new product. No margin and no sell price: the
 * admin types one when approving (spec 029). The brand is an existing brand's id or, if none
 * matched, the text Claude sent.
 */
export const new_product_proposals = sqliteTable(
  'new_product_proposals',
  {
    id: text('id').primaryKey(),
    batch_id: text('batch_id')
      .notNull()
      .references(() => proposal_batches.id),
    name: text('name').notNull(),
    name_key: text('name_key').notNull(),
    buy_cents: integer('buy_cents').notNull(),
    brand_text: text('brand_text').notNull(),
    brand_id: text('brand_id').references(() => brands.id),
    duplicate_part_id: text('duplicate_part_id').references(() => parts.id),
    reason: text('reason').notNull(),
    state: text('state').notNull().default('pending'),
    decided_by: text('decided_by').references(() => admins.id),
    decided_at: text('decided_at'),
    created_part_id: text('created_part_id').references(() => parts.id),
    created_at: text('created_at').notNull(),
  },
  (t) => [
    index('new_product_proposals_name_state').on(t.name_key, t.state),
    index('new_product_proposals_batch').on(t.batch_id),
    index('new_product_proposals_state_created').on(t.state, t.created_at),
    check('new_product_proposals_buy_positive', sql`${t.buy_cents} > 0`),
    check(
      'new_product_proposals_state',
      sql`${t.state} IN ('pending', 'approved', 'rejected', 'superseded')`,
    ),
  ],
);

/** Spec 027 (decision 019): deactivating a part, proposed by Claude. */
export const deactivation_proposals = sqliteTable(
  'deactivation_proposals',
  {
    id: text('id').primaryKey(),
    batch_id: text('batch_id')
      .notNull()
      .references(() => proposal_batches.id),
    part_id: text('part_id')
      .notNull()
      .references(() => parts.id),
    current_part_updated_at: text('current_part_updated_at').notNull(),
    reason: text('reason').notNull(),
    state: text('state').notNull().default('pending'),
    decided_by: text('decided_by').references(() => admins.id),
    decided_at: text('decided_at'),
    created_at: text('created_at').notNull(),
  },
  (t) => [
    index('deactivation_proposals_part_state').on(t.part_id, t.state),
    index('deactivation_proposals_batch').on(t.batch_id),
    index('deactivation_proposals_state_created').on(t.state, t.created_at),
    check(
      'deactivation_proposals_state',
      sql`${t.state} IN ('pending', 'approved', 'rejected', 'superseded')`,
    ),
  ],
);

export const schema = {
  admins,
  sessions,
  login_attempts,
  audit_log,
  brands,
  parts,
  proposal_batches,
  price_proposals,
  new_product_proposals,
  deactivation_proposals,
};
