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
