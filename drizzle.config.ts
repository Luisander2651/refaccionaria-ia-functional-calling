import { defineConfig } from 'drizzle-kit';

/**
 * drizzle-kit only generates migration files from the schema (decision 024); wrangler applies
 * them (`bun run db:migrate:local`, release workflow). No credentials and no driver here:
 * drizzle-kit never connects to a database.
 */
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/worker/db/schema.ts',
  out: process.env.DRIZZLE_OUT ?? './migrations',
  // Timestamp prefixes sort after the hand-written 0001_/0002_ files that wrangler already knows.
  migrations: { prefix: 'timestamp' },
});
