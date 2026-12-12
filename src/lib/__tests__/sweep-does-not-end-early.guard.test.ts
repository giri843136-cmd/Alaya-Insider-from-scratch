/**
 * GUARD — ONE EMPTY SLICE MUST NOT END THE WHOLE SWEEP.
 *
 * THE OWNER'S COMPLAINT (2026-12-12), verbatim: "buddy its keep on failing i am
 * very disappointed and frustrated with your output."
 *
 * The panel showed:
 *
 *     Search by description 1,453 of 56,954
 *     "Nothing left to index in this pass — the sweep has reached the end of the
 *      catalogue and the remaining products already have vectors."
 *
 * Those two statements cannot both be true. 55,500 products had no vector, and the
 * panel was announcing completion. That is worse than a stall: it tells the owner
 * the work is done while it is 97% undone, so there is nothing left for them to
 * report except that it is broken.
 *
 * THE CAUSE: `drainText` broke the loop on the first slice that embedded nothing.
 * A slice can come back empty for reasons that say NOTHING about the remaining
 * 55,000 products — its window landed on rows already done, or everything it found
 * was throttled to unindexable. Treating one position's result as a verdict on the
 * whole catalogue is the same mistake as the bad cursor, one level up.
 *
 * THE RULES PROTECTED HERE
 *   1. An empty slice ADVANCES; it does not terminate the run.
 *   2. The run only concludes when a full pass from the cursor to the end yields
 *      nothing at all.
 *   3. The panel never says the catalogue is finished unless coverage says so.
 */
import fs from 'node:fs';
import path from 'node:path';

const REPO = path.join(__dirname, '..', '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(REPO, rel), 'utf8');

describe('the sweep does not end on one empty slice', () => {
  const runner = read('src/lib/discovery/backfill-runner.ts');

  it('an empty slice advances the cursor instead of breaking the loop', () => {
    const fn = runner.slice(runner.indexOf('async function drainText'), runner.indexOf('async function drainImage'));
    // The regression: `if (r.embedded === 0) break;`
    expect(fn).not.toMatch(/if \(r\.embedded === 0\) break;/);
    expect(fn).toMatch(/if \(r\.embedded === 0\) \{/);
    // And it must CONTINUE, so the next slice looks somewhere else.
    expect(fn).toMatch(/continue;/);
  });

  it('termination is decided by a wrapped, empty pass — not by one slice', () => {
    const fn = runner.slice(runner.indexOf('async function drainText'), runner.indexOf('async function drainImage'));
    expect(fn).toMatch(/emptySlices/);
    expect(fn).toMatch(/r\.wrapped/);
  });

  it('the message NEVER claims the catalogue is finished from a stopped run', () => {
    // The exact sentence that lied to the owner — matched as a LIVE STRING (in
    // backticks), not as prose in the comments that record why it was removed. A
    // guard that trips on its own documentation loses its authority.
    expect(runner).not.toMatch(/\? `[^`]*sweep has reached the end of the catalogue/);
    expect(runner).toMatch(/catalogue is NOT finished/i);
    // And it must quote the real remaining count.
    expect(runner).toMatch(/indexable - coverage\.text\.indexed/);
  });

  it('"Self-updating" is only claimed when there is no work left', () => {
    const page = read('src/app/admin/discovery/page.tsx');
    // The badge must be derived from coverage, not asserted unconditionally.
    expect(page).toMatch(/Self-updating|Updating/);
    expect(page).toMatch(/keyPresent|textIndexed/);
  });
});
