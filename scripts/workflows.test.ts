import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { YAML } from 'bun';

const root = resolve(import.meta.dirname, '..');
const dir = resolve(root, '.github/workflows');

type Step = { uses?: string; run?: string; with?: Record<string, unknown> };
type Job = { steps: Step[]; container?: { image: string } };
type Workflow = { on: Record<string, unknown>; permissions?: unknown; jobs: Record<string, Job> };

const files = readdirSync(dir).filter((f) => /\.ya?ml$/.test(f));
const workflows = files.map((f) => ({
  file: f,
  text: readFileSync(join(dir, f), 'utf8'),
  wf: YAML.parse(readFileSync(join(dir, f), 'utf8')) as Workflow,
}));
const ci = workflows.find((w) => w.file === 'ci.yml')?.wf as Workflow;
const runs = (job: string) => ci.jobs[job]?.steps.map((s) => s.run ?? '').join('\n') ?? '';

describe('CA-6: workflow security (S-11, S-14)', () => {
  test('there is at least one workflow', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  for (const { file, text, wf } of workflows) {
    test(`${file}: every external action is pinned by a full commit SHA`, () => {
      const uses = Object.values(wf.jobs).flatMap((j) =>
        j.steps.map((s) => s.uses).filter(Boolean),
      );
      for (const u of uses as string[]) {
        if (u.startsWith('./')) continue;
        expect({ uses: u, pinned: /@[0-9a-f]{40}$/.test(u) }).toEqual({ uses: u, pinned: true });
      }
    });

    test(`${file}: container images are pinned by digest`, () => {
      for (const job of Object.values(wf.jobs)) {
        if (job.container) expect(job.container.image).toMatch(/@sha256:[0-9a-f]{64}$/);
      }
      for (const m of text.matchAll(/docker run[^\n]*\n(?:[^\n]*\n)*?\s*(\S+\/\S+:\S+)/g)) {
        expect(m[1]).toMatch(/@sha256:[0-9a-f]{64}$/);
      }
    });

    test(`${file}: top-level permissions are read-only`, () => {
      expect(wf.permissions).toEqual({ contents: 'read' });
    });

    test(`${file}: no pull_request_target and no secrets`, () => {
      expect(Object.keys(wf.on)).not.toContain('pull_request_target');
      expect(text).not.toMatch(/\$\{\{\s*secrets\./);
    });
  }
});

describe('CI jobs (spec 015)', () => {
  test('runs on PRs and pushes to main', () => {
    expect(ci.on).toEqual({ pull_request: { branches: ['main'] }, push: { branches: ['main'] } });
  });

  test('CA-1: quality runs install, types, Biome and tests, in order', () => {
    const r = runs('quality');
    const order = [
      'bun install --frozen-lockfile',
      'bun run typecheck',
      'bunx biome ci .',
      'bun test',
    ].map((c) => r.indexOf(c));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  test('CA-2: Semgrep CE fails on ERROR with the agreed rulesets', () => {
    const r = runs('semgrep');
    expect(ci.jobs.semgrep?.container?.image).toStartWith('semgrep/semgrep:');
    for (const flag of [
      '--error',
      '--severity=ERROR',
      '--metrics=off',
      'p/typescript',
      'p/javascript',
      'p/react',
      'p/secrets',
    ]) {
      expect(r).toContain(flag);
    }
  });

  test('CA-3: gitleaks scans the whole history and fails on findings', () => {
    const checkout = ci.jobs.gitleaks?.steps.find((s) => s.uses?.startsWith('actions/checkout'));
    expect(checkout?.with?.['fetch-depth']).toBe(0);
    const r = runs('gitleaks');
    expect(r).toContain('sha256sum -c');
    expect(r).toMatch(/gitleaks git \. .*--exit-code 1/);
  });

  test('CA-4: OSV-Scanner reads bun.lock and the gate fails on high or critical', () => {
    const r = runs('osv-scanner');
    expect(r).toContain('--lockfile bun.lock');
    expect(r).toContain('bun scripts/osv-gate.ts osv.json');
  });

  test('CA-5: Dependabot updates bun and GitHub Actions weekly, grouped', () => {
    const cfg = YAML.parse(readFileSync(resolve(root, '.github/dependabot.yml'), 'utf8')) as {
      updates: { 'package-ecosystem': string; schedule: { interval: string }; groups?: object }[];
    };
    const eco = cfg.updates.map((u) => u['package-ecosystem']).sort();
    expect(eco).toEqual(['bun', 'github-actions']);
    for (const u of cfg.updates) {
      expect(u.schedule.interval).toBe('weekly');
      expect(u.groups).toBeDefined();
    }
  });
});
