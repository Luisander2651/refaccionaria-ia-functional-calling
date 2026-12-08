import type { MiddlewareHandler } from 'hono';
import type { ApiError } from '../../../shared/errors';
import type { AppEnv, Env } from '../env';

/** Seconds the client is told to wait; the bindings' window (decision 026). */
export const RETRY_AFTER_SECONDS = 60;

type LimiterName = 'RATE_LIMIT_LOGIN' | 'RATE_LIMIT_API';

/**
 * The key a request is counted under: the client IP that Cloudflare sets in CF-Connecting-IP,
 * or `local` when there is none (wrangler dev). Never X-Forwarded-For or any header the client
 * controls (spec 003, CA-3).
 */
export function clientKey(header: (name: string) => string | undefined): string {
  return header('CF-Connecting-IP') ?? 'local';
}

const reported = new Set<LimiterName>();

/** Tests only: lets a test see the first "unavailable" log line again. */
export function resetRateLimitLog(): void {
  reported.clear();
}

/** Logged once per binding and isolate, with the binding name only: no IP, no key (S-11). */
function reportUnavailable(name: LimiterName): void {
  if (reported.has(name)) return;
  reported.add(name);
  console.error('rate_limit_unavailable', { binding: name });
}

/**
 * Checks one request against a limiter. True when it may go on: under the limit, or the
 * limiter is missing or failing (fail open; the login lockout still protects passwords).
 */
async function allowed(env: Env | undefined, name: LimiterName, key: string): Promise<boolean> {
  const limiter = env?.[name];
  if (!limiter) {
    reportUnavailable(name);
    return true;
  }
  try {
    const { success } = await limiter.limit({ key });
    return success;
  } catch {
    reportUnavailable(name);
    return true;
  }
}

/** True for the one route with the stricter limit. */
function isLogin(method: string, path: string): boolean {
  return method === 'POST' && path === '/api/auth/login';
}

/**
 * Request rate limit for /api/* (spec 003, decision 026). Runs before every other /api
 * middleware: login is counted on RATE_LIMIT_LOGIN only, everything else on RATE_LIMIT_API.
 * Over the limit: 429 rate_limited with Retry-After, before the body is read.
 */
export const rateLimit: MiddlewareHandler<AppEnv> = async (c, next) => {
  const name: LimiterName = isLogin(c.req.method, c.req.path)
    ? 'RATE_LIMIT_LOGIN'
    : 'RATE_LIMIT_API';
  const key = clientKey((h) => c.req.header(h));
  if (await allowed(c.env, name, key)) return next();
  c.header('Retry-After', String(RETRY_AFTER_SECONDS));
  return c.json<ApiError>({ error: 'rate_limited' }, 429);
};
