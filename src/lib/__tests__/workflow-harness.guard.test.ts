/**
 * WORKFLOW HARNESS GUARD — "the job can check itself out".
 *
 * THE DEFECT THIS PREVENTS, found on 2026-12-10 by actually dispatching the
 * vCommission workflow instead of trusting it:
 *
 *   permissions: {}
 *
 * reads as the most secure possible setting, and the comment beside it explained
 * why a job making one HTTPS call needs no GitHub token. Both true — and both
 * irrelevant to `actions/checkout`, which clones the repository and therefore
 * needs `contents: read`. With no token the clone fails with
 *
 *   repository 'https://github.com/…/' not found   (exit 128)
 *
 * which reads like a repository permissions problem, not like a workflow denying
 * itself a token. Every run of that workflow had been dying at checkout before
 * it reached the thing it was written to test — so the failure looked like "the
 * API is broken" or "the key is bad", and neither was true.
 *
 * The rule is narrow and mechanical: any workflow that checks out must grant
 * `contents: read` (or write). `permissions: {}` is still fine for a job that
 * never touches the repository — the guard does not forbid it, it forbids the
 * combination.
 */
import fs from 'node:fs';
import path from 'node:path';

const WORKFLOWS = path.join(process.cwd(), '.github', 'workflows');

function workflows(): Array<{ name: string; text: string }> {
  return fs
    .readdirSync(WORKFLOWS)
    .filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'))
    .map((f) => ({ name: f, text: fs.readFileSync(path.join(WORKFLOWS, f), 'utf8') }));
}

describe('every workflow that checks out can check out', () => {
  it('finds the workflows (a broken walker fails loudly)', () => {
    expect(workflows().length).toBeGreaterThanOrEqual(8);
    expect(workflows().map((w) => w.name)).toContain('vcommission-import.yml');
  });

  it('no workflow checks out with permissions: {}', () => {
    const offenders = workflows()
      .filter((w) => /uses:\s*actions\/checkout/.test(w.text))
      .filter((w) => /^permissions:\s*\{\}\s*$/m.test(w.text))
      .map((w) => w.name);
    expect(offenders).toEqual([]);
  });

  it('a workflow that checks out grants contents: read (or write)', () => {
    const offenders = workflows()
      .filter((w) => /uses:\s*actions\/checkout/.test(w.text))
      .filter((w) => !/contents:\s*(read|write)/.test(w.text))
      .map((w) => w.name);
    expect(offenders).toEqual([]);
  });

  it('pins down the two that carried the defect', () => {
    for (const name of ['vcommission-import.yml', 'prod-db-guard.yml']) {
      const text = fs.readFileSync(path.join(WORKFLOWS, name), 'utf8');
      expect(`${name}: ${/contents:\s*read/.test(text)}`).toBe(`${name}: true`);
    }
  });

  it('the reasoning is written down, not just the fix', () => {
    // A future reader must not "restore" permissions: {} for tidiness.
    const text = fs.readFileSync(path.join(WORKFLOWS, 'vcommission-import.yml'), 'utf8');
    expect(text).toMatch(/not found/);
    expect(text).toMatch(/clone/i);
  });
});

describe('the sync workflow stays honest about being unconfigured', () => {
  const text = fs.readFileSync(path.join(WORKFLOWS, 'marketplace-sync.yml'), 'utf8');

  it('does not require a secret it does not need', () => {
    // The site URL is public (NEXT_PUBLIC_SITE_URL) and the feed address carries
    // no credential; only CRON_SECRET may be demanded.
    expect(text).toMatch(/secrets\.SITE_URL \|\| 'https:\/\/alayainsider\.com'/);
    expect(text).not.toMatch(/\$\{\{ secrets\.VCOMMISSION_FEED_URL \}\}/);
  });

  it('an absent secret is a notice, not a red run every hour', () => {
    expect(text).toMatch(/::notice title=Marketplace sync needs one secret/);
    // The unconfigured branch must exit 0 — that is what makes it a notice.
    const unconfigured = text.slice(text.indexOf('if [ -z "${CRON_SECRET'),
      text.indexOf('fi', text.indexOf('if [ -z "${CRON_SECRET')));
    expect(unconfigured).toMatch(/exit 0/);
  });
});

describe('CI bakes the identity it verifies (the step that was deleted)', () => {
  /**
   * THE DEFECT THIS PREVENTS, found on 2026-12-10 by reading the check-run
   * annotations of a red run instead of the (unreachable) job log:
   *
   *   committed-identity.guard.test.ts
   *     ● the repository ships an identity that verifies against its own tree
   *       source identity INVALID: no .build-identity.json (ENOENT)
   *
   * `.build-identity.json` is GITIGNORED — it is generated at archive time and
   * at CI time, never committed. A checkout therefore has no manifest unless CI
   * bakes one, so deleting the bake step does not make verification stricter:
   * it makes the guard unsatisfiable. The step reads like scaffolding to anyone
   * tidying the workflow, which is exactly why it is pinned here.
   */
  const ci = fs.readFileSync(path.join(WORKFLOWS, 'ci.yml'), 'utf8');

  it('contains the bake step', () => {
    expect(ci).toMatch(/node scripts\/bake-committed-identity\.mjs/);
    expect(ci).toMatch(/test -s \.build-identity\.json/);
  });

  it('bakes, verifies the bake, builds, then runs the suite — in that order', () => {
    // Anchors are the STEP HEADERS, not bare commands: the explanatory comments
    // above the steps name `npm run build` too, and a comment must never satisfy
    // an ordering assertion about what actually runs.
    const bake = ci.indexOf('- name: Bake git-less source identity');
    const verify = ci.indexOf('- name: Verify the baked source identity');
    const build = ci.indexOf('- name: Build production application');
    // Anchor is the STEP HEADER (like the others above): the step's command
    // appends CI reporter flags (`--reporters=...jest-exitcode-guard-reporter.cjs`,
    // see PR #403), and a bare `npm test -- --runInBand` prefix would match the
    // earlier CSV regression step instead.
    const suite = ci.indexOf('- name: Run full regression suite');
    for (const [label, at] of [['bake', bake], ['verify', verify], ['build', build], ['suite', suite]] as const) {
      expect(`${label}: ${at > -1}`).toBe(`${label}: true`);
    }
    expect(bake).toBeLessThan(verify);
    expect(verify).toBeLessThan(build);
    expect(build).toBeLessThan(suite);
  });

  it('the manifest it bakes is genuinely not committed', () => {
    // If this ever changes, the bake step's justification must be rewritten —
    // a committed manifest would be verified as shipped and never regenerated.
    const ignore = fs.readFileSync(path.join(process.cwd(), '.gitignore'), 'utf8');
    expect(ignore).toMatch(/^\.build-identity\.json$/m);
  });
});

describe('marketplace workflow dry runs and truthful status', () => {
  const text = fs.readFileSync(path.join(WORKFLOWS, 'marketplace-sync.yml'), 'utf8');
  it('routes all requests through a single dry-run-aware helper', () => {
    expect(text).toContain('query="${query:+${query}&}dry=1"');
    expect(text).toContain('sync_call feeds "$query" /tmp/sync.json');
    expect(text).toContain("sync_call amazon 'source=amazon' /tmp/sync-amazon.json");
    expect(text).toContain("if [ \"${SOURCE:-}\" != 'amazon' ]; then");
    expect(text.match(/--request POST/g)).toHaveLength(1);
  });
  it('does not allow HTTP 200 with an application error to pass silently', () => {
    expect(text).toContain("result.get('ok') is True");
    expect(text).toContain('exit "$result"');
    expect(text).toContain("('/tmp/sync.json', '/tmp/sync-amazon.json')");
    expect(text).toContain("r.get('errors')");
  });
});
