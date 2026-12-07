import { expect, test } from 'bun:test';

test('CA-2 (spec 020): drizzle-kit only generates files: sqlite, our schema, migrations/, no connection', async () => {
  delete process.env.DRIZZLE_OUT;
  const { default: config } = (await import('../drizzle.config')) as {
    default: Record<string, unknown>;
  };
  expect(config.dialect).toBe('sqlite');
  expect(config.schema).toBe('./src/worker/db/schema.ts');
  expect(config.out).toBe('./migrations');
  expect(config.migrations).toEqual({ prefix: 'timestamp' });
  // No driver and no credentials: drizzle-kit never talks to a database (decision 024).
  expect(config).not.toHaveProperty('driver');
  expect(config).not.toHaveProperty('dbCredentials');
});
