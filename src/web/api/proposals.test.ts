import { afterEach, describe, expect, test } from 'bun:test';
import {
  approve,
  approveBatch,
  listProposals,
  pendingCount,
  reject,
  rejectBatch,
} from './proposals';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function mock(status: number, body?: unknown) {
  const calls: { url: string; init?: RequestInit }[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return new Response(body === undefined ? null : JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return calls;
}

const ID = '11111111-1111-4111-8111-111111111111';

describe('listProposals and pendingCount', () => {
  test('parses a valid list; 401 and bad bodies are told apart', async () => {
    const calls = mock(200, { batches: [], pending: 0 });
    expect(await listProposals()).toEqual({ kind: 'ok', list: { batches: [], pending: 0 } });
    expect(calls[0]?.url).toBe('/api/admin/proposals');
    mock(401, { error: 'unauthorized' });
    expect((await listProposals()).kind).toBe('unauthorized');
    mock(200, { nope: 1 });
    expect((await listProposals()).kind).toBe('error');
  });
  test('count', async () => {
    const calls = mock(200, { pending: 3 });
    expect(await pendingCount()).toEqual({ kind: 'ok', pending: 3 });
    expect(calls[0]?.url).toBe('/api/admin/proposals/count');
    mock(500);
    expect((await pendingCount()).kind).toBe('error');
  });
});

describe('approve', () => {
  test('sends sellCents only when given', async () => {
    let calls = mock(200, { state: 'approved', changed: true });
    expect(await approve(ID)).toEqual({ kind: 'ok', changed: true });
    expect(calls[0]?.url).toBe(`/api/admin/proposals/${ID}/approve`);
    expect(calls[0]?.init?.body).toBe('{}');
    calls = mock(200, { state: 'approved', changed: false });
    expect(await approve(ID, 170000)).toEqual({ kind: 'ok', changed: false });
    expect(calls[0]?.init?.body).toBe('{"sellCents":170000}');
    expect(calls[0]?.init?.method).toBe('POST');
  });
  test('failures map to kinds', async () => {
    mock(409, { error: 'already', state: 'approved' });
    expect((await approve(ID)).kind).toBe('already');
    mock(409, { error: 'stale' });
    expect((await approve(ID)).kind).toBe('stale');
    mock(409, { error: 'inactive' });
    expect((await approve(ID)).kind).toBe('inactive');
    mock(400, { error: 'invalid_price', reason: 'sell_below_buy' });
    expect(await approve(ID, 1)).toEqual({ kind: 'invalid_price', reason: 'sell_below_buy' });
    mock(404, { error: 'not_found' });
    expect((await approve(ID)).kind).toBe('not_found');
    mock(401, {});
    expect((await approve(ID)).kind).toBe('unauthorized');
    mock(500);
    expect((await approve(ID)).kind).toBe('error');
    globalThis.fetch = (async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    expect((await approve(ID)).kind).toBe('error');
  });
});

describe('approve new products (spec 029)', () => {
  const BRAND = '22222222-2222-4222-8222-222222222222';
  test('sends the margin or the sell price with the brand and returns partId', async () => {
    let calls = mock(200, { state: 'approved', changed: true, partId: BRAND });
    expect(await approve(ID, { marginBp: 4000, brandId: BRAND })).toEqual({
      kind: 'ok',
      changed: true,
      partId: BRAND,
    });
    expect(calls[0]?.init?.body).toBe(JSON.stringify({ marginBp: 4000, brandId: BRAND }));
    calls = mock(200, { state: 'approved', changed: true, partId: BRAND });
    await approve(ID, { sellCents: 2200, newBrand: 'Nueva' });
    expect(calls[0]?.init?.body).toBe(JSON.stringify({ sellCents: 2200, newBrand: 'Nueva' }));
  });
  test('the new error kinds map to their own failure', async () => {
    for (const error of ['needs_margin', 'invalid_brand', 'brand_not_found'] as const) {
      mock(400, { error });
      expect((await approve(ID, { brandId: BRAND })).kind).toBe(error);
    }
  });
  test('approveBatch sends newProducts and counts needs_margin among the left', async () => {
    const calls = mock(200, {
      approved: 1,
      unchanged: 0,
      left: [
        { id: ID, reason: 'needs_margin' },
        { id: BRAND, reason: 'stale' },
      ],
    });
    const nd = { [ID]: { marginBp: 3000, newBrand: 'X' } };
    expect(await approveBatch(ID, undefined, nd)).toEqual({
      kind: 'ok',
      approved: 1,
      unchanged: 0,
      left: 2,
      needsMargin: 1,
    });
    expect(calls[0]?.init?.body).toBe(JSON.stringify({ newProducts: nd }));
  });
});

describe('reject and batches', () => {
  test('reject', async () => {
    const calls = mock(200, { state: 'rejected' });
    expect(await reject(ID)).toEqual({ kind: 'ok' });
    expect(calls[0]?.url).toBe(`/api/admin/proposals/${ID}/reject`);
    mock(409, { error: 'already', state: 'rejected' });
    expect((await reject(ID)).kind).toBe('already');
  });
  test('approveBatch counts the left rows and sends edits only when present', async () => {
    let calls = mock(200, {
      approved: 2,
      unchanged: 1,
      left: [{ id: ID, reason: 'stale' }],
    });
    expect(await approveBatch(ID, { [ID]: 5000 })).toEqual({
      kind: 'ok',
      approved: 2,
      unchanged: 1,
      left: 1,
      needsMargin: 0,
    });
    expect(calls[0]?.url).toBe(`/api/admin/proposal-batches/${ID}/approve`);
    expect(calls[0]?.init?.body).toBe(JSON.stringify({ sellCents: { [ID]: 5000 } }));
    calls = mock(200, { approved: 0, unchanged: 0, left: [] });
    await approveBatch(ID, {});
    expect(calls[0]?.init?.body).toBe('{}');
  });
  test('rejectBatch', async () => {
    const calls = mock(200, { rejected: 4 });
    expect(await rejectBatch(ID)).toEqual({ kind: 'ok', rejected: 4 });
    expect(calls[0]?.url).toBe(`/api/admin/proposal-batches/${ID}/reject`);
    mock(404, {});
    expect((await rejectBatch(ID)).kind).toBe('not_found');
  });
});
