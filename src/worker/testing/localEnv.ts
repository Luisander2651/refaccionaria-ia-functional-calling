import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { getPlatformProxy } from 'wrangler';
import type { Env } from '../env';

const root = resolve(import.meta.dirname, '../../..');

const BREAKPOINT = '--> statement-breakpoint';

/**
 * Statements of a migration file. drizzle-kit files mark them with `--> statement-breakpoint`
 * (needed for triggers, whose bodies contain `;`, spec 004); the hand-written 0001/0002 files
 * have no marker and are split on `;`.
 */
export function splitStatements(sql: string): string[] {
  const withoutComments = (text: string) =>
    text
      .split('\n')
      .filter((line) => !line.trim().startsWith('--'))
      .join('\n');
  // Comments go first in the ';' case: a comment may contain ';'. The marker is itself a
  // comment, so in the drizzle-kit case the file is split before comments are removed.
  const chunks = sql.includes(BREAKPOINT)
    ? sql.split(BREAKPOINT).map(withoutComments)
    : withoutComments(sql).split(';');
  return chunks.map((s) => s.trim()).filter(Boolean);
}

/**
 * A local, in-memory D1 (Miniflare, through wrangler) with every migration in migrations/
 * applied in order. Call `dispose()` when done.
 */
export async function createLocalEnv(): Promise<{ env: Env; dispose: () => Promise<void> }> {
  const proxy = await getPlatformProxy<Env>({
    configPath: resolve(root, 'wrangler.jsonc'),
    persist: false,
  });
  const dir = resolve(root, 'migrations');
  for (const file of readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort()) {
    const statements = splitStatements(readFileSync(resolve(dir, file), 'utf8'));
    for (const statement of statements) {
      await proxy.env.DB.prepare(statement).run();
    }
  }
  return { env: proxy.env, dispose: proxy.dispose };
}
