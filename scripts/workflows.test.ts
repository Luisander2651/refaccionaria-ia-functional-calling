import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { YAML } from 'bun';

const root = resolve(import.meta.dirname, '..');
const dir = resolve(root, '.github/workflows');

type Step = {
  name?: string;
  uses?: string;
  run?: string;
  if?: string;
  with?: Record<string, unknown>;
  env?: Record<string, string>;
};
type Job = {
  steps: Step[];
  container?: { image: string };
  needs?: string | string[];
  environment?: string;
};
type Workflow = {
  on: Record<string, unknown>;
  permissions?: unknown;
  concurrency?: unknown;
  jobs: Record<string, Job>;
};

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

    // Secrets: ci.yml uses none (below); release.yml only the two Cloudflare ones (spec 016).
    test(`${file}: no pull_request_target`, () => {
      expect(Object.keys(wf.on)).not.toContain('pull_request_target');
    });
  }
});

test('CA-6 (spec 015) / CA-10 (spec 016): no workflow except release.yml uses secrets', () => {
  for (const { file, text } of workflows.filter((w) => w.file !== 'release.yml')) {
    expect({ file, secrets: /\$\{\{\s*secrets\./.test(text) }).toEqual({ file, secrets: false });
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

describe('Release workflow (spec 016)', () => {
  const rel = workflows.find((w) => w.file === 'release.yml');
  const wf = rel?.wf as Workflow;
  const steps = (job: string) => wf.jobs[job]?.steps ?? [];
  const runOf = (job: string) => steps(job).map((s) => s.run ?? '');
  const indexOf = (job: string, needle: string) => runOf(job).findIndex((r) => r.includes(needle));

  test('exists', () => {
    expect(rel).toBeDefined();
  });

  test('CA-1: only a semver tag push starts it, and the tag must be on main', () => {
    expect(wf.on).toEqual({ push: { tags: ['v[0-9]+.[0-9]+.[0-9]+'] } });
    const r = runOf('checks');
    const ancestry = r.findIndex((x) => x.includes('git merge-base --is-ancestor'));
    expect(ancestry).toBeGreaterThanOrEqual(0);
    expect(r[ancestry]).toContain('exit 1');
    expect(ancestry).toBeLessThan(indexOf('checks', 'bun install'));
    const checkout = steps('checks').find((s) => s.uses?.startsWith('actions/checkout'));
    expect(checkout?.with?.['fetch-depth']).toBe(0);
  });

  test('CA-2: checks run in order and deploy needs them', () => {
    const order = [
      'bun install --frozen-lockfile',
      'bun run typecheck',
      'bunx biome ci .',
      'bun test',
      'bun run build',
    ].map((c) => indexOf('checks', c));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(wf.jobs.deploy?.needs).toBe('checks');
  });

  test('CA-3: deploy runs in the production environment', () => {
    expect(wf.jobs.deploy?.environment).toBe('production');
    expect(wf.jobs.checks?.environment).toBeUndefined();
  });

  test('CA-4 / CA-10: only the two Cloudflare secrets, only in deploy step env', () => {
    const allowed = ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN'];
    const used = [...(rel?.text ?? '').matchAll(/secrets\.([A-Za-z0-9_]+)/g)].map((m) => m[1]);
    expect(new Set(used)).toEqual(new Set(allowed));
    for (const [name, job] of Object.entries(wf.jobs)) {
      for (const s of job.steps) {
        expect({ job: name, run: /secrets\./.test(s.run ?? '') }).toEqual({
          job: name,
          run: false,
        });
        const inEnv = Object.values(s.env ?? {}).some((v) => v.includes('secrets.'));
        if (inEnv) {
          expect(name).toBe('deploy');
          expect(s.run ?? '').toContain('wrangler');
          for (const [k, v] of Object.entries(s.env ?? {})) {
            if (v.includes('secrets.')) expect(v).toBe(`\${{ secrets.${k} }}`);
          }
        }
      }
    }
    expect(wf.permissions).toEqual({ contents: 'read' });
  });

  test('CA-5 / CA-6 / CA-7: restore point, then migrations, then deploy, then health check', () => {
    const order = [
      'wrangler d1 time-travel info refacciones',
      'wrangler d1 migrations apply refacciones --remote',
      'wrangler deploy --tag',
      'bun scripts/health-check.ts',
    ].map((c) => indexOf('deploy', c));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(runOf('deploy')[order[0] as number]).toContain('GITHUB_STEP_SUMMARY');
    expect(runOf('deploy')[order[0] as number]).toContain('^[A-Za-z0-9-]+$');
    const health = steps('deploy')[order[3] as number];
    expect(health?.env?.PRODUCTION_URL).toMatch(/^\$\{\{\s*vars\.PRODUCTION_URL\s*\}\}$/);
    const back = steps('deploy').at(-1);
    expect(back?.if).toBe('failure()');
    expect(back?.run).toContain('wrangler rollback');
  });

  test('CA-8: one release at a time, never cancelled halfway', () => {
    expect(wf.concurrency).toEqual({ group: 'release', 'cancel-in-progress': false });
  });
});
