/**
 * Post-deploy health check for the release workflow (spec 016, CA-7).
 * Calls GET <url>/api/health and checks the status, the body contract and every shared
 * security header (including HSTS). Retries a few times while the new version propagates.
 *
 * Usage: bun scripts/health-check.ts <production URL>
 */
import { HealthResponse } from '../shared/health';
import { securityHeaders } from '../shared/securityHeaders';

export type CheckResult = { ok: true } | { ok: false; problems: string[] };

export async function checkOnce(
  baseUrl: string,
  fetchFn: typeof fetch = fetch,
): Promise<CheckResult> {
  const problems: string[] = [];
  let res: Response;
  try {
    res = await fetchFn(new URL('/api/health', baseUrl), { redirect: 'manual' });
  } catch (e) {
    return { ok: false, problems: [`request failed: ${(e as Error).message}`] };
  }
  if (res.status !== 200) problems.push(`status ${res.status}, expected 200`);
  for (const [name, value] of Object.entries(securityHeaders)) {
    if (res.headers.get(name) !== value) problems.push(`header ${name} missing or different`);
  }
  try {
    if (!HealthResponse.safeParse(await res.json()).success)
      problems.push('body is not a HealthResponse');
  } catch {
    problems.push('body is not JSON');
  }
  return problems.length === 0 ? { ok: true } : { ok: false, problems };
}

export async function checkWithRetries(
  baseUrl: string,
  { attempts = 5, delayMs = 5000, fetchFn = fetch as typeof fetch } = {},
): Promise<CheckResult> {
  let last: CheckResult = { ok: false, problems: ['not run'] };
  for (let i = 0; i < attempts; i++) {
    last = await checkOnce(baseUrl, fetchFn);
    if (last.ok) return last;
    if (i < attempts - 1) await Bun.sleep(delayMs);
  }
  return last;
}

if (import.meta.main) {
  const url = process.argv[2];
  if (!url?.startsWith('https://')) {
    console.error('Usage: bun scripts/health-check.ts https://<production host>');
    process.exit(2);
  }
  const result = await checkWithRetries(url);
  if (result.ok) {
    console.log(`Health check passed: ${url}/api/health`);
  } else {
    console.error(`Health check failed:\n- ${result.problems.join('\n- ')}`);
    process.exit(1);
  }
}
