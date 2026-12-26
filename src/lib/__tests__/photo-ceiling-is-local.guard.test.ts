/**
 * THE PHOTO CEILING IS FILES ON THIS SERVER, NOT PRODUCTS THAT HAVE A LINK.
 *
 * The owner's live panel, 2026-12-12, in one screenshot:
 *
 *     Search by photo            185 of 56,954
 *     Only products with a photograph can be photo-searched
 *     (56,954 of 56,954 have one).
 *     Product photographs: Waiting 54,846 / On this server 0
 *
 * Every number there was sourced, and the sentence they made was false. Photo
 * search reads bytes from THIS machine — `readProductImage()` has no other route —
 * so a supplier URL can never become a photo vector, however well it renders. The
 * page was reporting the ceiling as "products with some image data", which is
 * 56,954, against a set it can actually cover of 0.
 *
 * A bar showing 185 of 56,954 looked like a broken index. The truth was that
 * nothing on the server could be indexed yet, and that is a different — and
 * actionable — statement.
 */
import fs from 'node:fs';
import path from 'node:path';

const REPO = path.join(__dirname, '..', '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(REPO, rel), 'utf8');

describe('the image ceiling counts what can actually be read', () => {
  it('the coverage ceiling uses the LOCAL predicate', () => {
    const idx = read('src/lib/discovery/vector-index.ts');
    // indexCoverage's image ceiling must be local files.
    const cov = idx.slice(idx.indexOf('export function indexCoverage'));
    expect(cov).toContain('HAS_LOCAL_IMAGE_SQL');
    expect(cov).not.toContain('HAS_IMAGE_DATA_SQL');
  });

  it('the image backfill scans only rows whose file we hold', () => {
    const idx = read('src/lib/discovery/vector-index.ts');
    const fn = idx.slice(idx.indexOf('export async function backfillImageIndex'));
    // Scanning all 56,954 supplier-URL rows meant every iteration hit
    // readProductImage() and got null: a whole pass that could not produce a
    // single vector, reported as "0 embedded".
    expect(fn).toContain('HAS_LOCAL_IMAGE_SQL');
    expect(fn).not.toContain('HAS_IMAGE_DATA_SQL');
  });

  it('the two predicates live side by side, each named for what it means', () => {
    const integ = read('src/lib/image-integrity.ts');
    expect(integ).toMatch(/export const HAS_IMAGE_DATA_SQL/);
    expect(integ).toMatch(/export const HAS_LOCAL_IMAGE_SQL/);
    // The local one must be about paths on this server, not mere non-emptiness.
    const local = integ.slice(integ.indexOf('HAS_LOCAL_IMAGE_SQL'));
    expect(local).toContain('/api/uploads/');
  });

  it('the panel does not claim the whole catalogue can be photo-searched', () => {
    const page = read('src/app/admin/discovery/page.tsx');
    // The exact false sentence.
    expect(page).not.toMatch(/Only products with a photograph can be photo-searched/);
    expect(page).toMatch(/held on this server/);
    // And it must explain why a supplier link is not enough, rather than leaving
    // the owner to infer that 185/56,954 means the index is broken.
    expect(page).toMatch(/Supplier links still display/);
  });
});

describe('the quota message does not contradict observed progress', () => {
  it('does not forecast "56 more days" while the count is visibly climbing', () => {
    const runner = read('src/lib/discovery/backfill-runner.ts');
    // The count moved 1,453 -> 1,553 across two runs while the message declared a
    // 56-day wall — a forecast that the evidence in the same table already
    // contradicted. Forecasting from a rate limit is guessing dressed as a number.
    expect(runner).not.toMatch(/more days at that ceiling/);
    expect(runner).not.toMatch(/no retry can beat it/);
    // A 429 can last hours. Promise a scheduled retry without predicting a refill.
    expect(runner).not.toMatch(/refills every minute/);
    expect(runner).toMatch(/scheduler will retry automatically/);
    expect(runner).toContain('resumeAfter');
    expect(runner).toMatch(/[Ss]chedule continue/);
  });
});
