/**
 * GUARD — no admin path may load the catalogue, or build an index, to answer.
 *
 * THE OUTAGE (hosting access log, 2026-12-12):
 *
 *     Dec 12, 12:20  POST /api/admin/discovery/run-all   35.4 s  503
 *     Dec 12, 12:44  POST /api/admin/discovery/run-all   13.6 s  503
 *     Dec 12, 12:27  GET  /api/admin/discovery            3.3 s  503
 *     Dec 12, 12:08  GET  /brand/la-girl (a CRAWLER)    249 ms  503
 *
 * The last two lines are the diagnosis. A public brand page, no admin involved,
 * answered in a quarter of a second, cannot have timed out — it was refused because
 * THE PROCESS WAS DEAD and the host was restarting it. These were not slow
 * requests; they were requests arriving at a corpse.
 *
 * My batching rewrite that morning caused it. Batching was added correctly, but the
 * bound that made a slice a slice was lost:
 *
 *   - `backfillIndex` accepted a `limit` and then never used it, embedding EVERY
 *     uncached product in one call;
 *   - it loaded all 57,636 published products (with JOINs) into an array first;
 *   - `GET /api/admin/discovery` built the entire index — ~60,000 vectors into
 *     Float32Arrays — merely to report a count.
 *
 * Fixing the cache-table migration made writes start SUCCEEDING for the first
 * time, which is precisely why the outage appeared at that moment: success is what
 * made the unbounded loop expensive.
 *
 * The rules protected here:
 *   1. The text backfill honours `limit` — a slice embeds at most that many rows.
 *   2. It scans a bounded window, not the whole catalogue.
 *   3. The status route COUNTS vectors with SQL and never builds the index.
 *   4. The panel backs off on 5xx instead of retrying immediately.
 */
import fs from 'node:fs';
import path from 'node:path';

const REPO = path.join(__dirname, '..', '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(REPO, rel), 'utf8');

describe('memory bounds', () => {
  const vectorIndex = read('src/lib/discovery/vector-index.ts');

  it('the text backfill STOPS at its limit instead of embedding the catalogue', () => {
    // The regression: `limit` was accepted and unused.
    const start = vectorIndex.indexOf('export async function backfillIndex');
    const end = vectorIndex.indexOf('export function indexCoverage');
    const body = vectorIndex.slice(start, end);
    expect(body).toMatch(/const limit = Math\.max\(0, opts\.limit/);
    // Both loops must consult it.
    expect(body).toMatch(/if \(missing\.length >= limit\) break;/);
    expect(body).toMatch(/if \(embedded >= limit\) break;/);
  });

  it('the text backfill scans a bounded window, not the whole catalogue', () => {
    const start = vectorIndex.indexOf('export async function backfillIndex');
    const end = vectorIndex.indexOf('export function indexCoverage');
    const body = vectorIndex.slice(start, end);
    expect(body).toMatch(/scanLimit/);
    // The product query must carry a LIMIT clause.
    const query = body.slice(body.indexOf('SELECT p.id, p.slug'), body.indexOf('.all(scanLimit)'));
    expect(query).toMatch(/LIMIT \?/);
  });

  it('the status route COUNTS vectors with SQL and never builds an index', () => {
    const route = read('src/app/api/admin/discovery/route.ts');
    // Building the index inside a status read is the memory bomb. Match the CALL,
    // not prose that names it — a guard that trips on a comment loses its authority.
    expect(route).not.toMatch(/=\s*getIndex\(/);
    expect(route).not.toMatch(/=\s*getImageIndex\(/);
    expect(route).not.toMatch(/import \{[^}]*getIndex[^}]*\} from/);
    expect(route).toMatch(/COUNT\(\*\) AS n FROM discovery_cache GROUP BY kind, model/);
  });

  it('the panel makes one bounded indexing request even on server errors', () => {
    const page = read('src/app/admin/discovery/page.tsx');
    const action = page.slice(page.indexOf('const crawl ='), page.indexOf('const pullImages ='));
    expect(action.match(/writeAdmin\(/g)).toHaveLength(1);
    expect(action).not.toMatch(/setTimeout|setInterval|while\s*\(|for\s*\(|crawl\(/);
    expect(page).toMatch(/disabled=\{crawling \|\| wait > 0\}/);
  });

  it('the image backfill keeps its skip-before-decode ordering and its limit', () => {
    const start = vectorIndex.indexOf('export async function backfillImageIndex');
    // The window is a probe of the loop, not a byte count: the skip check and the
    // first read must stay close together in this function, and a probe row
    // lives between them (the first row of a fresh press is always attempted so
    // the provider can be asked). Re-anchoring the window on `readProductImage`
    // keeps the pin about ordering — cache-before-decode — not about constants.
    const readIdx = vectorIndex.indexOf('readProductImage(', start);
    const body = vectorIndex.slice(start, readIdx + 1);
    const cacheIdx = body.indexOf("cacheGet('image'");
    expect(cacheIdx).toBeGreaterThan(-1);
    expect(readIdx).toBeGreaterThan(cacheIdx);
    expect(body).toMatch(/embedded >= limit/);
  });
});
