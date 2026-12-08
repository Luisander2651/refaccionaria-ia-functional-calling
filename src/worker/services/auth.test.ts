import { afterAll, beforeAll, expect, test } from 'bun:test';
import type { Env } from '../env';
import { insertTestAdmin } from '../testing/admins';
import { createLocalEnv } from '../testing/localEnv';
import { getSession, login, logout } from './auth';
import { PBKDF2_ITERATIONS, verifyPassword } from './password';

let env: Env;
let dispose: () => Promise<void>;
const MIN = 60_000;
const t0 = new Date('2026-12-04T12:00:00.000Z');
const at = (minutes: number) => new Date(t0.getTime() + minutes * MIN);

beforeAll(async () => {
  ({ env, dispose } = await createLocalEnv());
  await insertTestAdmin(env, 'admin@example.com', 'right-password');
});
afterAll(() => dispose());

const ok = { email: 'admin@example.com', password: 'right-password' };
const bad = { email: 'admin@example.com', password: 'wrong' };

test('CA-3: 5 failures lock the email + IP pair, even for the right password', async () => {
  const ip = '10.0.0.1';
  const remaining: number[] = [];
  for (let i = 0; i < 5; i++) {
    const r = await login(env, bad, ip, at(i));
    expect(r.kind).toBe('invalid');
    if (r.kind === 'invalid') remaining.push(r.remainingAttempts);
  }
  expect(remaining).toEqual([4, 3, 2, 1, 0]);

  const locked = await login(env, ok, ip, at(5));
  expect(locked.kind).toBe('locked');
  if (locked.kind === 'locked') expect(locked.retryAt).toEqual(at(4 + 15));

  // Still locked one minute before retryAt, even though the first failure left the window.
  expect((await login(env, ok, ip, at(18))).kind).toBe('locked');
  // Another IP is not locked.
  expect((await login(env, ok, '10.0.0.2', at(6))).kind).toBe('ok');
  // After retryAt the pair can try again.
  expect((await login(env, ok, ip, at(19))).kind).toBe('ok');
});

test('CA-3: a success resets the count', async () => {
  const ip = '10.0.0.3';
  for (let i = 0; i < 4; i++) await login(env, bad, ip, at(i));
  expect((await login(env, ok, ip, at(4))).kind).toBe('ok');
  const r = await login(env, bad, ip, at(5));
  expect(r).toEqual({ kind: 'invalid', remainingAttempts: 4 });
});

test('CA-2 / CA-3: an unknown email counts the same way as a known one', async () => {
  const ip = '10.0.0.4';
  const unknown = { email: 'nobody@example.com', password: 'x' };
  const r1 = await login(env, unknown, ip, at(0));
  const r2 = await login(env, bad, '10.0.0.5', at(0));
  expect(r1).toEqual({ kind: 'invalid', remainingAttempts: 4 });
  expect(r2).toEqual(r1);
  for (let i = 1; i < 5; i++) await login(env, unknown, ip, at(i));
  expect((await login(env, unknown, ip, at(5))).kind).toBe('locked');
});

test('CA-4: a session expires after 8 h, and after 1 h without use', async () => {
  const ip = '10.0.0.6';
  const r = await login(env, ok, ip, at(0));
  if (r.kind !== 'ok') throw new Error('login failed');
  // Used every 50 min: idle never reached; still valid at 7 h 59 min.
  for (let m = 50; m < 480; m += 50) expect(await getSession(env, r.token, at(m))).not.toBeNull();
  expect(await getSession(env, r.token, at(479))).not.toBeNull();
  expect(await getSession(env, r.token, at(480))).toBeNull();

  const idle = await login(env, ok, ip, at(0));
  if (idle.kind !== 'ok') throw new Error('login failed');
  expect(await getSession(env, idle.token, at(59))).not.toBeNull();
  expect(await getSession(env, idle.token, at(59 + 60))).toBeNull();
});

test('CA-5: logout revokes the session on the server', async () => {
  const r = await login(env, ok, '10.0.0.7', at(0));
  if (r.kind !== 'ok') throw new Error('login failed');
  const s = await getSession(env, r.token, at(1));
  expect(s?.email).toBe('admin@example.com');
  await logout(env, s?.tokenHash as string, at(2));
  expect(await getSession(env, r.token, at(3))).toBeNull();
});

test('attempts older than 24 h are deleted on later attempts, failed ones included', async () => {
  const ip = '10.0.0.8';
  await login(env, bad, ip, at(0));
  const count = () =>
    env.DB.prepare('SELECT COUNT(*) AS n FROM login_attempts WHERE ip = ?')
      .bind(ip)
      .first<{ n: number }>();
  expect((await count())?.n).toBe(1);
  await login(env, bad, ip, at(24 * 60 + 1));
  expect((await count())?.n).toBe(1);
});

type AdminRow = { password_hash: string; password_salt: string; password_iterations: number };
const adminRow = (email: string) =>
  env.DB.prepare(
    'SELECT password_hash, password_salt, password_iterations FROM admins WHERE email = ?',
  )
    .bind(email)
    .first<AdminRow>();

test('fix 001: a hash stored with another count is rehashed at a correct login', async () => {
  const email = 'rehash@example.com';
  await insertTestAdmin(env, email, 'its-password', 1_000);
  const before = (await adminRow(email)) as AdminRow;
  expect(before.password_iterations).toBe(1_000);

  // A wrong password leaves the row alone.
  expect((await login(env, { email, password: 'nope' }, '10.9.0.1', at(0))).kind).toBe('invalid');
  expect(await adminRow(email)).toEqual(before);

  // A correct one logs in and rewrites the hash with the current count and a new salt.
  expect((await login(env, { email, password: 'its-password' }, '10.9.0.2', at(1))).kind).toBe(
    'ok',
  );
  const after = (await adminRow(email)) as AdminRow;
  expect(after.password_iterations).toBe(PBKDF2_ITERATIONS);
  expect(after.password_salt).not.toBe(before.password_salt);
  expect(
    await verifyPassword('its-password', {
      hash: after.password_hash,
      salt: after.password_salt,
      iterations: after.password_iterations,
    }),
  ).toBe(true);

  // The next login with the same password still works and doesn't rewrite it again.
  expect((await login(env, { email, password: 'its-password' }, '10.9.0.3', at(2))).kind).toBe(
    'ok',
  );
  expect(await adminRow(email)).toEqual(after);
});
