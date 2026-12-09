import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test';
import { Hono } from 'hono';
import type { AppEnv, Env } from '../env';
import {
  addressKey,
  clientKey,
  limiterFor,
  RETRY_AFTER_SECONDS,
  rateLimit,
  resetRateLimitLog,
} from './rateLimit';

/** A limiter like the binding: `limit` refusals after `max` calls per key. Records the keys. */
export function fakeLimiter(max: number) {
  const counts = new Map<string, number>();
  const keys: string[] = [];
  return {
    keys,
    limit: async ({ key }: { key: string }) => {
      keys.push(key);
      const n = (counts.get(key) ?? 0) + 1;
      if (n > max) return { success: false };
      counts.set(key, n);
      return { success: true };
    },
  } as unknown as RateLimit & { keys: string[] };
}

function app() {
  const a = new Hono<AppEnv>();
  a.use('/api/*', rateLimit);
  a.post('/api/auth/login', (c) => c.text('login'));
  a.all('/api/*', (c) => c.text('api'));
  return a;
}

function env(login?: RateLimit, api?: RateLimit, catalog?: RateLimit): Env {
  return {
    DB: {} as D1Database,
    RATE_LIMIT_LOGIN: login,
    RATE_LIMIT_API: api,
    RATE_LIMIT_CATALOG: catalog,
  };
}

const ip = (v: string) => ({ 'CF-Connecting-IP': v });

let logSpy: ReturnType<typeof spyOn>;
beforeEach(() => {
  resetRateLimitLog();
  logSpy = spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => logSpy.mockRestore());

describe('CA-1: login limit', () => {
  test('the 11th login from one IP gets 429 rate_limited with Retry-After; another IP goes on', async () => {
    const e = env(fakeLimiter(10), fakeLimiter(120));
    const a = app();
    for (let i = 0; i < 10; i++) {
      const ok = await a.request('/api/auth/login', { method: 'POST', headers: ip('1.1.1.1') }, e);
      expect(ok.status).toBe(200);
    }
    const res = await a.request('/api/auth/login', { method: 'POST', headers: ip('1.1.1.1') }, e);
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe(String(RETRY_AFTER_SECONDS));
    expect(await res.json()).toEqual({ error: 'rate_limited' });
    const other = await a.request('/api/auth/login', { method: 'POST', headers: ip('2.2.2.2') }, e);
    expect(other.status).toBe(200);
  });
});

describe('CA-2: API limit, separate from login', () => {
  test('the 121st API request gets 429; login and API use different bindings', async () => {
    const login = fakeLimiter(10);
    const api = fakeLimiter(120);
    const e = env(login, api);
    const a = app();
    for (let i = 0; i < 120; i++) {
      expect((await a.request('/api/thing', { headers: ip('1.1.1.1') }, e)).status).toBe(200);
    }
    expect((await a.request('/api/thing', { headers: ip('1.1.1.1') }, e)).status).toBe(429);
    // The API being full doesn't stop login, and login calls never touched the API binding.
    const res = await a.request('/api/auth/login', { method: 'POST', headers: ip('1.1.1.1') }, e);
    expect(res.status).toBe(200);
    expect(login.keys).toEqual(['1.1.1.1']);
    expect(api.keys).toHaveLength(121);
    // GET on the login path is not "login": it counts on the API binding.
    await a.request('/api/auth/login', { headers: ip('3.3.3.3') }, e);
    expect(api.keys.at(-1)).toBe('3.3.3.3');
  });
});

describe('CA-3: key', () => {
  test('CF-Connecting-IP, or local; X-Forwarded-For is ignored', async () => {
    const h = (o: Record<string, string>) => (n: string) => o[n];
    expect(clientKey(h({ 'CF-Connecting-IP': '9.9.9.9' }))).toBe('9.9.9.9');
    expect(clientKey(h({}))).toBe('local');
    expect(clientKey(h({ 'X-Forwarded-For': '8.8.8.8' }))).toBe('local');
    const login = fakeLimiter(10);
    await app().request(
      '/api/auth/login',
      { method: 'POST', headers: { 'X-Forwarded-For': '8.8.8.8', 'CF-Connecting-IP': '7.7.7.7' } },
      env(login, fakeLimiter(120)),
    );
    expect(login.keys).toEqual(['7.7.7.7']);
  });
});

describe('CA-3: IPv6 counts by its /64 block', () => {
  test('addresses of one /64 share a key; another /64 does not', () => {
    expect(addressKey('2001:db8:1:2:aaaa::1')).toBe('2001:db8:1:2::/64');
    expect(addressKey('2001:0DB8:0001:0002:ffff:ffff:ffff:ffff')).toBe('2001:db8:1:2::/64');
    expect(addressKey('2001:db8:1:3::1')).toBe('2001:db8:1:3::/64');
    expect(addressKey('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(addressKey('::1')).toBe('0:0:0:0::/64');
  });
  test('IPv4 as it is; IPv4-mapped IPv6 as its IPv4; unparseable as it is', () => {
    expect(addressKey('203.0.113.7')).toBe('203.0.113.7');
    expect(addressKey('::ffff:203.0.113.7')).toBe('203.0.113.7');
    expect(addressKey('1::2::3')).toBe('1::2::3');
    expect(addressKey('2001:db8:zz::1')).toBe('2001:db8:zz::1');
    expect(addressKey('1:2:3:4:5:6:7')).toBe('1:2:3:4:5:6:7');
  });
  test('rotating addresses inside one /64 hits the login limit', async () => {
    const e = env(fakeLimiter(10), fakeLimiter(120));
    const a = app();
    const statuses: number[] = [];
    for (let i = 1; i <= 11; i++) {
      const r = await a.request(
        '/api/auth/login',
        { method: 'POST', headers: ip(`2001:db8:1:2::${i.toString(16)}`) },
        e,
      );
      statuses.push(r.status);
    }
    expect(statuses.slice(0, 10).every((s) => s === 200)).toBe(true);
    expect(statuses[10]).toBe(429);
  });
});

describe('CA-5: fail open', () => {
  test('missing binding: the request goes on; one log line with the binding name only', async () => {
    const a = app();
    const e = env(undefined, undefined);
    for (let i = 0; i < 3; i++) {
      expect(
        (await a.request('/api/auth/login', { method: 'POST', headers: ip('5.5.5.5') }, e)).status,
      ).toBe(200);
    }
    expect(logSpy).toHaveBeenCalledTimes(1);
    expect(logSpy.mock.calls[0]).toEqual([
      'rate_limit_unavailable',
      { binding: 'RATE_LIMIT_LOGIN' },
    ]);
    expect(JSON.stringify(logSpy.mock.calls)).not.toContain('5.5.5.5');
  });

  test('limit() throws: the request goes on and the log has no IP', async () => {
    const broken = {
      limit: async () => {
        throw new Error('boom for 6.6.6.6');
      },
    } as unknown as RateLimit;
    const res = await app().request(
      '/api/thing',
      { headers: ip('6.6.6.6') },
      env(undefined, broken),
    );
    expect(res.status).toBe(200);
    expect(logSpy.mock.calls[0]).toEqual(['rate_limit_unavailable', { binding: 'RATE_LIMIT_API' }]);
    expect(JSON.stringify(logSpy.mock.calls)).not.toContain('6.6.6.6');
  });
});

describe('spec 023: public catalog limit (decision 038)', () => {
  test('CA-1: the 31st catalog request in a minute gets 429 with Retry-After', async () => {
    const e = env(fakeLimiter(10), fakeLimiter(120), fakeLimiter(30));
    const a = app();
    for (let i = 0; i < 30; i++) {
      const path = i % 2 ? '/api/catalog/parts?q=x' : '/api/catalog/brands';
      expect((await a.request(path, { headers: ip('1.1.1.1') }, e)).status).toBe(200);
    }
    const res = await a.request('/api/catalog/parts', { headers: ip('1.1.1.1') }, e);
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe(String(RETRY_AFTER_SECONDS));
    expect(await res.json()).toEqual({ error: 'rate_limited' });
    expect((await a.request('/api/catalog/parts', { headers: ip('2.2.2.2') }, e)).status).toBe(200);
  });

  test('CA-2: catalog and the rest of /api count apart', async () => {
    const api = fakeLimiter(120);
    const catalog = fakeLimiter(30);
    const e = env(fakeLimiter(10), api, catalog);
    const a = app();
    for (let i = 0; i < 31; i++)
      await a.request('/api/catalog/parts', { headers: ip('1.1.1.1') }, e);
    // The catalog is full, the panel API is not, and the catalog never spent the API's count.
    expect((await a.request('/api/auth/me', { headers: ip('1.1.1.1') }, e)).status).toBe(200);
    expect((await a.request('/api/health', { headers: ip('1.1.1.1') }, e)).status).toBe(200);
    expect(api.keys).toHaveLength(2);
    expect(catalog.keys).toHaveLength(31);
  });

  test('CA-2: which limiter each path counts on', () => {
    expect(limiterFor('GET', '/api/catalog/parts')).toBe('RATE_LIMIT_CATALOG');
    expect(limiterFor('POST', '/api/catalog/parts')).toBe('RATE_LIMIT_CATALOG');
    expect(limiterFor('GET', '/api/catalog')).toBe('RATE_LIMIT_CATALOG');
    expect(limiterFor('GET', '/api/catalogue')).toBe('RATE_LIMIT_API');
    expect(limiterFor('GET', '/api/admin/parts')).toBe('RATE_LIMIT_API');
    expect(limiterFor('POST', '/api/auth/login')).toBe('RATE_LIMIT_LOGIN');
  });

  test('CA-3: same key as the rest (CF-Connecting-IP, IPv6 by /64)', async () => {
    const catalog = fakeLimiter(30);
    const e = env(fakeLimiter(10), fakeLimiter(120), catalog);
    const a = app();
    await a.request(
      '/api/catalog/parts',
      { headers: { 'CF-Connecting-IP': '2001:db8:1:2::9', 'X-Forwarded-For': '8.8.8.8' } },
      e,
    );
    expect(catalog.keys).toEqual(['2001:db8:1:2::/64']);
  });

  test('CA-4: without the catalog binding, requests go on and one log line names it', async () => {
    const a = app();
    const e = env(fakeLimiter(10), fakeLimiter(120), undefined);
    expect((await a.request('/api/catalog/parts', { headers: ip('1.1.1.1') }, e)).status).toBe(200);
    expect((await a.request('/api/catalog/parts', { headers: ip('1.1.1.1') }, e)).status).toBe(200);
    expect(logSpy).toHaveBeenCalledTimes(1);
    expect(logSpy).toHaveBeenCalledWith('rate_limit_unavailable', {
      binding: 'RATE_LIMIT_CATALOG',
    });
    expect(JSON.stringify(logSpy.mock.calls)).not.toContain('1.1.1.1');
  });

  test('CA-4: a failing catalog binding also fails open', async () => {
    const broken = {
      limit: async () => {
        throw new Error('down');
      },
    } as unknown as RateLimit;
    const e = env(fakeLimiter(10), fakeLimiter(120), broken);
    expect((await app().request('/api/catalog/parts', { headers: ip('1.1.1.1') }, e)).status).toBe(
      200,
    );
  });
});
