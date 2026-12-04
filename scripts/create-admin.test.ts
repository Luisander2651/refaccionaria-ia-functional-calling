import { afterAll, beforeAll, expect, test } from 'bun:test';
import type { Env } from '../src/worker/env';
import { getSession, login } from '../src/worker/services/auth';
import { createLocalEnv } from '../src/worker/testing/localEnv';
import { d1Exec, httpExec, upsertAdmin } from './create-admin';

let env: Env;
let dispose: () => Promise<void>;
beforeAll(async () => {
  ({ env, dispose } = await createLocalEnv());
});
afterAll(() => dispose());

test('CA-10: creates an admin with a generated 24-character password that logs in', async () => {
  const r = await upsertAdmin(d1Exec(env.DB), ' New@Example.com ', new Date(), 1_000);
  expect(r.created).toBe(true);
  expect(r.password).toMatch(/^[A-Za-z0-9_-]{24}$/);
  const row = await env.DB.prepare('SELECT email, password_hash FROM admins').first<{
    email: string;
    password_hash: string;
  }>();
  expect(row?.email).toBe('new@example.com');
  expect(row?.password_hash).not.toContain(r.password);
  const res = await login(env, { email: 'new@example.com', password: r.password }, '1.1.1.1');
  expect(res.kind).toBe('ok');
});

test('CA-10: an existing email gets a new password and its sessions are revoked', async () => {
  const first = await upsertAdmin(d1Exec(env.DB), 'reset@example.com', new Date(), 1_000);
  const s = await login(env, { email: 'reset@example.com', password: first.password }, '1.1.1.2');
  if (s.kind !== 'ok') throw new Error('login failed');
  expect(await getSession(env, s.token)).not.toBeNull();

  const second = await upsertAdmin(d1Exec(env.DB), 'reset@example.com', new Date(), 1_000);
  expect(second.created).toBe(false);
  expect(second.password).not.toBe(first.password);
  expect(await getSession(env, s.token)).toBeNull();
  const old = await login(env, { email: 'reset@example.com', password: first.password }, '1.1.1.3');
  expect(old.kind).toBe('invalid');
  const ok = await login(env, { email: 'reset@example.com', password: second.password }, '1.1.1.4');
  expect(ok.kind).toBe('ok');
});

test('CA-10: an invalid email is refused before touching the database', async () => {
  let calls = 0;
  const exec = async () => {
    calls++;
    return [];
  };
  await expect(upsertAdmin(exec, "x' OR 1=1 --")).rejects.toThrow('invalid email');
  expect(calls).toBe(0);
});

test('CA-10: remote mode sends bound parameters, never values inside the SQL text', async () => {
  const sent: { url: string; auth: string | null; sql: string; params: unknown[] }[] = [];
  const fakeFetch = (async (url: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string);
    sent.push({
      url,
      auth: (init.headers as Record<string, string>).Authorization ?? null,
      sql: body.sql,
      params: body.params,
    });
    return Response.json({ success: true, result: [{ results: [] }] });
  }) as unknown as typeof fetch;

  const exec = httpExec({
    accountId: 'acc',
    databaseId: 'db-id',
    token: 'tkn',
    fetchFn: fakeFetch,
  });
  const r = await upsertAdmin(exec, 'remote@example.com', new Date(), 1_000);
  expect(r.created).toBe(true);
  expect(sent.length).toBe(2);
  for (const call of sent) {
    expect(call.url).toBe(
      'https://api.cloudflare.com/client/v4/accounts/acc/d1/database/db-id/query',
    );
    expect(call.auth).toBe('Bearer tkn');
    expect(call.sql).not.toContain('remote@example.com');
    expect(call.params).toContain('remote@example.com');
  }
  const insert = sent[1];
  expect(insert?.sql).toMatch(/^INSERT INTO admins/);
  for (const p of insert?.params ?? []) expect(insert?.sql).not.toContain(String(p));
});

test('CA-10: a failed remote call stops with a generic error (no token in the message)', async () => {
  const failing = (async () =>
    Response.json(
      { success: false, errors: [{ message: 'auth' }] },
      { status: 403 },
    )) as unknown as typeof fetch;
  const exec = httpExec({
    accountId: 'a',
    databaseId: 'd',
    token: 'secret-token',
    fetchFn: failing,
  });
  const err = await upsertAdmin(exec, 'x@example.com', new Date(), 1_000).catch((e: Error) => e);
  expect((err as Error).message).toBe('D1 HTTP API failed with status 403');
  expect((err as Error).message).not.toContain('secret-token');
});
