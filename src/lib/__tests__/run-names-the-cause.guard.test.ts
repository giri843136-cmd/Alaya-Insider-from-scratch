/**
 * A RUN THAT STORES NOTHING MUST NAME THE CAUSE.
 *
 * Live evidence, 2026-12-12, from /api/version on production:
 *
 *     indexed: 0   scanned: 420,000   missingFound: 2,100
 *     throttled: 0   failed: 0   keyConfigured: 1
 *
 * "Found 2,100 rows needing vectors and stored none of them" — with throttling
 * reported as zero. It could not be zero: every batch had to have been refused,
 * degraded, or unwritable. The number was a lie produced by arithmetic that never
 * happened, because `drainText` dropped `throttled`, `degraded` and `writeError`
 * from every slice it consumed:
 *
 *     out.embedded += r.embedded;      // kept
 *     out.skipped  += r.skipped;       // kept
 *     out.throttled += r.throttled;    // NEVER WRITTEN
 *
 * So the diagnosis was a hard-coded 0 and the run page said "throttled: 0" while
 * Google was refusing every request. That silence is why this stall survived seven
 * rounds of fixes: each one was verified against a number that could not move.
 */
import fs from 'node:fs';
import path from 'node:path';

const REPO = path.join(__dirname, '..', '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(REPO, rel), 'utf8');
const drainText = () => {
  const src = read('src/lib/discovery/backfill-runner.ts');
  return src.slice(src.indexOf('async function drainText'), src.indexOf('async function drainImage'));
};
const drainImage = () => {
  const src = read('src/lib/discovery/backfill-runner.ts');
  return src.slice(src.indexOf('async function drainImage'), src.indexOf('export async function backfillEverything'));
};

describe('the run carries its diagnosis out of every slice', () => {
  it('drainText accumulates throttled, degraded and writeError', () => {
    const fn = drainText();
    // Each of these was dropped, so the run reported a zero that meant nothing.
    expect(fn).toMatch(/out\.throttled \+= r\.throttled/);
    expect(fn).toMatch(/if \(!out\.writeError && r\.writeError\) out\.writeError = r\.writeError/);
    expect(fn).toMatch(/out\.degraded = out\.degraded \|\|/);
    expect(fn).toMatch(/out\.fallbackReason = out\.fallbackReason \?\?/);
  });

  it('drainImage accumulates throttled too', () => {
    expect(drainImage()).toMatch(/out\.throttled \+= r\.throttled/);
  });

  it('the slice REPORTS what it dropped, so the caller can count it', () => {
    const src = read('src/lib/discovery/vector-index.ts');
    // The text slice result must carry the degraded diagnostics.
    expect(src).toMatch(/degraded: usedFallback/);
    expect(src).toMatch(/fallbackReason/);
    // And a fallback vector must be RECOGNISED as a fallback, not counted as a win.
    expect(src).toMatch(/r\.provider !== provider/);
    // The image slice must report refusals separately from bad answers.
    expect(src).toMatch(/throttled\+\+/);
  });

  it('a degraded pass says so in words, not a count', () => {
    const src = read('src/lib/discovery/backfill-runner.ts');
    // The owner cannot act on "stored none". They can act on "the embedder is
    // refusing, check the key and its quota".
    expect(src).toMatch(/the AI embedder is refusing requests/);
    expect(src).toMatch(/word-match model/);
    expect(src).toMatch(/Check the AI search key and its quota/);
  });
});
