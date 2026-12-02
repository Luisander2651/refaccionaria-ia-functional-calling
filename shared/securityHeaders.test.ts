import { expect, test } from 'bun:test';
import { contentSecurityPolicy, headersFile, securityHeaders } from './securityHeaders';

function directives(csp: string): Map<string, string[]> {
  return new Map(
    csp.split(';').map((d) => {
      const [name = '', ...values] = d.trim().split(/\s+/);
      return [name, values];
    }),
  );
}

test('CA-6: _headers applies every shared header to all static paths', () => {
  const lines = headersFile().trimEnd().split('\n');
  expect(lines[0]).toBe('/*');
  const parsed = Object.fromEntries(
    lines.slice(1).map((l) => {
      const i = l.indexOf(':');
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
    }),
  );
  expect(parsed).toEqual({ ...securityHeaders });
});

test('CA-7: the CSP allows only own-origin scripts, styles and fonts', () => {
  const d = directives(contentSecurityPolicy);
  expect(d.get('default-src')).toEqual(["'self'"]);
  expect(d.get('script-src')).toEqual(["'self'"]);
  expect(d.get('style-src')).toEqual(["'self'"]);
  expect(d.get('font-src')).toEqual(["'self'"]);
  expect(d.get('object-src')).toEqual(["'none'"]);
  expect(d.get('frame-ancestors')).toEqual(["'none'"]);
  expect(contentSecurityPolicy).not.toContain('unsafe-inline');
  expect(contentSecurityPolicy).not.toContain('unsafe-eval');
  expect(contentSecurityPolicy).not.toContain('googleapis');
  expect(contentSecurityPolicy).not.toContain('gstatic');
  expect(contentSecurityPolicy).not.toContain('http');
});
