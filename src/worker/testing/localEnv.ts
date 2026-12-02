import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { getPlatformProxy } from 'wrangler';
import type { Env } from '../env';

const root = resolve(import.meta.dirname, '../../..');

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
    const sql = readFileSync(resolve(dir, file), 'utf8');
    const statements = sql
      .split('\n')
      .filter((line) => !line.trim().startsWith('--'))
      .join('\n')
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const statement of statements) {
      await proxy.env.DB.prepare(statement).run();
    }
  }
  return { env: proxy.env, dispose: proxy.dispose };
}
