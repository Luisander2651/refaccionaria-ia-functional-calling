import { expect, test } from 'bun:test';
import { findings, type OsvOutput } from './osv-gate';

const out = (groups: object[], vulns: object[] = []): OsvOutput => ({
  results: [
    {
      packages: [
        { package: { name: 'pkg', version: '1.0.0' }, vulnerabilities: vulns, groups } as never,
      ],
    },
  ],
});

test('CA-4: CVSS 7.0 or more is high', () => {
  expect(findings(out([{ ids: ['A'], max_severity: '7.5' }]))[0]?.level).toBe('high');
  expect(findings(out([{ ids: ['A'], max_severity: '6.9' }]))[0]?.level).toBe('other');
});

test('CA-4: a GHSA severity of HIGH or CRITICAL is high even without a CVSS score', () => {
  const vulns = [{ id: 'GHSA-1', database_specific: { severity: 'CRITICAL' } }];
  expect(findings(out([{ ids: ['GHSA-1'] }], vulns))[0]?.level).toBe('high');
});

test('CA-4: medium, low or unknown severity does not fail', () => {
  const vulns = [{ id: 'GHSA-2', database_specific: { severity: 'MODERATE' } }];
  expect(findings(out([{ ids: ['GHSA-2'] }], vulns))[0]?.level).toBe('other');
  expect(findings(out([{ ids: ['X'] }]))[0]?.level).toBe('other');
});

test('no results means no findings', () => {
  expect(findings({})).toEqual([]);
});
