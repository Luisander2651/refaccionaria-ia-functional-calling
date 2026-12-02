/**
 * Reads OSV-Scanner JSON output and fails (exit 1) if any vulnerability group is high or critical:
 * a CVSS max severity of 7.0 or more, or a GHSA severity of HIGH or CRITICAL (spec 015, S-14).
 * Lower or unknown severities are printed but don't fail the CI.
 */
import { readFileSync } from 'node:fs';

type Vulnerability = { id: string; database_specific?: { severity?: string } };
type Group = { ids: string[]; max_severity?: string };
type PackageResult = {
  package: { name: string; version: string };
  vulnerabilities?: Vulnerability[];
  groups?: Group[];
};
export type OsvOutput = { results?: { packages?: PackageResult[] }[] };

export type Finding = { pkg: string; ids: string[]; level: 'high' | 'other' };

export function findings(output: OsvOutput): Finding[] {
  const out: Finding[] = [];
  for (const result of output.results ?? []) {
    for (const p of result.packages ?? []) {
      const byId = new Map((p.vulnerabilities ?? []).map((v) => [v.id, v]));
      for (const g of p.groups ?? []) {
        const cvss = Number.parseFloat(g.max_severity ?? '');
        const ghsa = g.ids.some((id) =>
          ['HIGH', 'CRITICAL'].includes(
            byId.get(id)?.database_specific?.severity?.toUpperCase() ?? '',
          ),
        );
        const high = (!Number.isNaN(cvss) && cvss >= 7) || ghsa;
        out.push({
          pkg: `${p.package.name}@${p.package.version}`,
          ids: g.ids,
          level: high ? 'high' : 'other',
        });
      }
    }
  }
  return out;
}

if (import.meta.main) {
  const file = process.argv[2] ?? 'osv.json';
  const list = findings(JSON.parse(readFileSync(file, 'utf8')) as OsvOutput);
  for (const f of list)
    console.log(`${f.level === 'high' ? 'HIGH ' : 'other'} ${f.pkg} ${f.ids.join(', ')}`);
  const high = list.filter((f) => f.level === 'high').length;
  console.log(`${list.length} vulnerability group(s), ${high} high or critical.`);
  process.exit(high > 0 ? 1 : 0);
}
