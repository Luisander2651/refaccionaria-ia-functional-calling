import { afterEach, describe, expect, mock, test } from 'bun:test';
import { fetchAudit } from './audit';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function mockFetch(res: Response | Error) {
  const fn = mock(async (_url: string, _init?: RequestInit) => {
    if (res instanceof Error) throw res;
    return res;
  });
  globalThis.fetch = fn as unknown as typeof fetch;
  return fn;
}

const entry = {
  id: 3,
  at: '2026-11-28T18:41:00.000Z',
  adminEmail: 'a@x.com',
  kind: 'deactivate',
  partId: 'p1',
  partName: 'Rodillo',
  oldValue: { active: true },
  newValue: { active: false },
  origin: 'manual',
  proposalId: null,
  originText: null,
};

describe('fetchAudit', () => {
  test('CA-8: sends only the defined fields, with the session cookie', async () => {
    const fn = mockFetch(Response.json({ entries: [], nextBefore: null }));
    await fetchAudit({ kind: 'price', q: undefined, before: 9 });
    const [url, init] = fn.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/admin/audit?kind=price&before=9');
    expect(init.credentials).toBe('same-origin');
  });

  test('CA-8: no query string when there are no filters', async () => {
    const fn = mockFetch(Response.json({ entries: [], nextBefore: null }));
    await fetchAudit({});
    expect((fn.mock.calls[0] as [string])[0]).toBe('/api/admin/audit');
  });

  test('CA-8: a valid 200 returns the page', async () => {
    mockFetch(Response.json({ entries: [entry], nextBefore: 3 }));
    const r = await fetchAudit({});
    expect(r.kind).toBe('ok');
    if (r.kind === 'ok') expect(r.page.nextBefore).toBe(3);
  });

  test('CA-8: 401 is unauthorized', async () => {
    mockFetch(Response.json({ error: 'unauthorized' }, { status: 401 }));
    expect(await fetchAudit({})).toEqual({ kind: 'unauthorized' });
  });

  test('CA-8: other statuses, bad bodies and network errors are errors', async () => {
    mockFetch(Response.json({}, { status: 500 }));
    expect(await fetchAudit({})).toEqual({ kind: 'error' });
    mockFetch(Response.json({ entries: [{ id: 'x' }], nextBefore: null }));
    expect(await fetchAudit({})).toEqual({ kind: 'error' });
    mockFetch(new Error('offline'));
    expect(await fetchAudit({})).toEqual({ kind: 'error' });
  });
});
