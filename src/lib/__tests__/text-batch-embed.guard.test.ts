/**
 * GUARD — the text index must be reachable in a finite number of requests.
 *
 * THE DEFECT (owner, 2026-12-12): "Indexing… round 7" beside a text index
 * reading `0 / 56954`. The backfill embedded ONE product per HTTPS request, so a
 * full pass needed 57,000 round trips. That is not slow, it is unreachable — and
 * worse, the per-item request storm provoked the provider's per-minute throttle,
 * so the few rows it did reach were often rejected and written as local
 * word-match vectors. The index looked populated and answered worse than nothing.
 *
 * THE RULES PROTECTED HERE
 *   1. Missing rows are embedded in batches, not one at a time.
 *   2. A throttled (429) batch leaves its rows UNINDEXED so a later slice retries
 *      them remotely — a degraded vector must never be baked in as if it were
 *      the real one.
 *   3. The skip check runs BEFORE any embedding work (the ordering bug that once
 *      made every pass re-embed the same first rows).
 *   4. Nothing is invented: an item with no vector is counted, not filled in.
 */
import fs from 'node:fs';
import path from 'node:path';

const REPO = path.join(__dirname, '..', '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(REPO, rel), 'utf8');

describe('text index batching', () => {
  it('offers a batch entry point rather than only a per-item one', () => {
    const src = read('src/lib/discovery/provider.ts');
    expect(src).toMatch(/export async function embedTextBatch/);
    // The endpoint that makes it cheap: many inputs, one request.
    expect(src).toMatch(/:batchEmbedContents/);
  });

  it('the batch size is large enough to matter', () => {
    const src = read('src/lib/discovery/provider.ts');
    const m = /GEMINI_BATCH_MAX\s*=\s*(\d+)/.exec(src);
    expect(m).not.toBeNull();
    // Anything under 10 would leave 5,700+ requests for the catalogue.
    expect(Number(m![1])).toBeGreaterThanOrEqual(10);
  });

  it('the backfill uses the batch path and embeds in chunks', () => {
    const src = read('src/lib/discovery/vector-index.ts');
    expect(src).toMatch(/embedBatch/);
    expect(src).toMatch(/opts\.embedBatch\(chunk\.map/);
  });

  it('a throttled item is LEFT OUT of the index, not replaced by a weaker vector', () => {
    const src = read('src/lib/discovery/vector-index.ts');
    // The guard: the throttled branch must `continue` before any write.
    const idx = src.indexOf('throttled++');
    expect(idx).toBeGreaterThan(-1);
    const after = src.slice(idx, idx + 200);
    expect(after).toMatch(/continue;/);
    expect(after).not.toMatch(/cachePut/);
  });

  it('skips already-indexed rows before doing expensive work', () => {
    const src = read('src/lib/discovery/vector-index.ts');
    const cacheIdx = src.indexOf('cacheGet(\'text\', subject');
    const pushIdx = src.indexOf('missing.push(');
    const embedIdx = src.indexOf('await opts.embedBatch');
    expect(cacheIdx).toBeGreaterThan(-1);
    // The skip is decided in the collection phase, which runs before any embed.
    expect(pushIdx).toBeGreaterThan(cacheIdx);
    expect(embedIdx).toBeGreaterThan(pushIdx);
  });

  it('the runner reports throttling separately so a stalled bar has an explanation', () => {
    const runner = read('src/lib/discovery/backfill-runner.ts');
    expect(runner).toMatch(/throttled/);
    expect(runner).toMatch(/rate-limited/i);
  });
});
