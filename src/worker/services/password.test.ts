import { expect, test } from 'bun:test';
import {
  generatePassword,
  generateToken,
  hashPassword,
  hashToken,
  PBKDF2_ITERATIONS,
  timingSafeEqual,
  verifyPassword,
} from './password';

test('CA-9: the stored hash is not the password and verifies only the right one', async () => {
  const h = await hashPassword('correct horse', 1_000);
  expect(h.hash).not.toContain('correct horse');
  expect(h.hash).toMatch(/^[0-9a-f]{64}$/);
  expect(h.salt).toMatch(/^[0-9a-f]{32}$/);
  expect(await verifyPassword('correct horse', h)).toBe(true);
  expect(await verifyPassword('correct horsE', h)).toBe(false);
});

test('CA-9: same password, different salt and hash', async () => {
  const a = await hashPassword('same', 1_000);
  const b = await hashPassword('same', 1_000);
  expect(a.salt).not.toBe(b.salt);
  expect(a.hash).not.toBe(b.hash);
});

test('CA-9: the stored iteration count is the one used to verify', async () => {
  const old = await hashPassword('pw', 1_000);
  expect(old.iterations).toBe(1_000);
  expect(await verifyPassword('pw', old)).toBe(true);
  expect(await verifyPassword('pw', { ...old, iterations: 2_000 })).toBe(false);
  expect((await hashPassword('pw')).iterations).toBe(PBKDF2_ITERATIONS);
  // Fix 001 (decision 027): 50,000 went over the free plan's 10 ms of CPU in production.
  expect(PBKDF2_ITERATIONS).toBe(25_000);
});

test('CA-9: constant-time comparison handles equal, different and different-length arrays', () => {
  expect(timingSafeEqual(new Uint8Array([1, 2]), new Uint8Array([1, 2]))).toBe(true);
  expect(timingSafeEqual(new Uint8Array([1, 2]), new Uint8Array([1, 3]))).toBe(false);
  expect(timingSafeEqual(new Uint8Array([1, 2]), new Uint8Array([1, 2, 0]))).toBe(false);
});

test('CA-1 / CA-10: tokens are 32 random bytes and passwords 24 characters', async () => {
  const t = generateToken();
  expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(generateToken()).not.toBe(t);
  expect(await hashToken(t)).toMatch(/^[0-9a-f]{64}$/);
  const p = generatePassword();
  expect(p).toMatch(/^[A-Za-z0-9_-]{24}$/);
  expect(generatePassword()).not.toBe(p);
});
