/**
 * THE RUN MUST SAY *WHY*, NOT JUST *HOW MANY*.
 *
 * The index stalled at 1,453 of 56,954 across seven reports. Every scheduled run
 * reported **success**, the row count never moved, and there was no way — from the
 * workflow, the panel, or any public endpoint — to tell which of these was true:
 *
 *   - the catalogue was finished (it was not: 97% had no vector)
 *   - Google was rate-limiting every batch
 *   - the write was failing
 *   - the API key was not configured at all
 *
 * All four produced the same observable: "indexed 0", exit 0, green tick. That is
 * the failure this file exists to prevent from coming back. A run that stores
 * nothing must carry its reason off the server and into the place a human looks.
 */
import fs from 'node:fs';
import path from 'node:path';

const REPO = path.join(__dirname, '..', '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(REPO, rel), 'utf8');

describe('a run that stores nothing must say why', () => {
  it('the runner PERSISTS its verdict, not just its count', () => {
    const runner = read('src/lib/discovery/backfill-runner.ts');
    // The sentence and the diagnosis are stored on the job row, so they survive
    // the request that produced them.
    expect(runner).toMatch(/lastMessage: message/);
    expect(runner).toMatch(/lastScanned:/);
    expect(runner).toMatch(/lastMissing:/);
    expect(runner).toMatch(/lastThrottled:/);
    expect(runner).toMatch(/lastFailed:/);
    expect(runner).toMatch(/lastKeyConfigured:/);
  });

  it('the verdict is readable WITHOUT a secret or an admin login', () => {
    const version = read('src/app/api/version/route.ts');
    // /api/version is the one endpoint an operator can always reach. Putting the
    // discovery diagnosis there means "why did it stop?" is one request away
    // instead of a guess about which log to believe.
    expect(version).toMatch(/discovery:/);
    expect(version).toMatch(/getJob\('text-index'\)/);
    expect(version).toMatch(/message: job\.state\.lastMessage/);
    // A missing job row must degrade to null, never throw at the version page.
    expect(version).toMatch(/catch \{\s*return null;/);
  });

  it('the scheduled job PRINTS the reason on its own run page', () => {
    const wf = read('.github/workflows/discovery-index.yml');
    // Reading the verdict back out of the site and writing it into the step
    // summary. Without this the run page shows a count and nothing else.
    expect(wf).toMatch(/\/api\/version/);
    expect(wf).toMatch(/instance.*discovery|discovery.*instance/s);
    expect(wf).toMatch(/API key present/);
    expect(wf).toMatch(/could not read the run verdict/);
  });

  it('a failed verdict read never fails the job', () => {
    const wf = read('.github/workflows/discovery-index.yml');
    // A run whose *reporting* broke must not go red — a red run every half hour
    // trains everyone to ignore the colour, and then the real one is ignored too.
    const probe = wf.slice(wf.indexOf('/api/version'));
    expect(probe).toMatch(/except Exception/);
  });
});
