/**
 * GUARD — an index counter must count WRITES THAT LANDED.
 *
 * THE INCIDENT (owner, 2026-12-12):
 *
 *     "its moving but same thing as to update in Index coverage right but its
 *      not hapenning"   —   "Indexing… round 13"   —   "0 / 56954 (0%)"
 *
 * The backfill reported progress on every round while the bar stayed at zero.
 * The mechanism: `cachePut` returned `void` and swallowed every failure in an
 * empty catch ("the cache is an optimisation, never break a search to write
 * it" — correct for a search, catastrophic for a backfill). The counter
 * incremented on the ATTEMPT, so nothing distinguished "stored" from "tried".
 *
 * A run that says "moving" while the number it is meant to move does not move is
 * worse than a run that fails: it sends the owner looking for a bug in the
 * display, or in their own eyes.
 *
 * THE RULES PROTECTED HERE
 *   1. `cachePut` REPORTS whether the write landed, and why not.
 *   2. The backfill counts only verified writes; a failed write is `failed`.
 *   3. The failure is CARRIED to the panel, so a stalled bar has a named cause.
 *   4. The panel shows what is actually stored, independently of the derived bar,
 *      so a READ fault can be told from a WRITE fault without guessing.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const REPO = path.join(__dirname, '..', '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(REPO, rel), 'utf8');

describe('index write honesty', () => {
  it('cachePut reports the outcome instead of swallowing it', () => {
    const src = read('src/lib/discovery/provider.ts');
    // It must return a verdict, not void.
    expect(src).toMatch(/export function cachePut\([\s\S]{0,400}?\): \{ ok: boolean; error\?: string \}/);
    expect(src).toMatch(/return \{ ok: true \}/);
    expect(src).toMatch(/return \{ ok: false, error:/);
  });

  it('a real round trip survives the database, which the bar depends on', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wrt-'));
    process.env.DATABASE_PATH = path.join(tmp, 'wrt.db');
    jest.resetModules();
    const { initializeDatabase } = require('@/lib/schema');
    initializeDatabase();
    const { cachePut, cacheGet, subjectId, providerConfig } = require('@/lib/discovery/provider');
    const cfg = providerConfig();
    const subject = subjectId('a product whose vector must be readable again');

    expect(cachePut('text', subject, cfg.name, cfg.model, [0.25, 0.5], 'probe')).toEqual({ ok: true });
    const back = cacheGet('text', subject, cfg.name, cfg.model);
    expect(back).not.toBeNull();
    expect(back!.length).toBe(2);
    expect(back![0]).toBeCloseTo(0.25, 5);
  });

  it('the text backfill counts only verified writes', () => {
    const src = read('src/lib/discovery/vector-index.ts');
    expect(src).toMatch(/const put = cachePut\('text'/);
    expect(src).toMatch(/if \(put\.ok\)/);
    // A failed write must be a failure, never silent success.
    expect(src).toMatch(/writeError = put\.error/);
  });

  it('the image backfill counts only verified writes', () => {
    const src = read('src/lib/discovery/vector-index.ts');
    expect(src).toMatch(/const put = cachePut\('image'/);
    expect(src).toMatch(/if \(put\.ok\) \{\s*\n\s*embedded\+\+;/);
  });

  it('the failure reaches the panel, so a stalled bar has a cause', () => {
    expect(read('src/lib/discovery/backfill-runner.ts')).toMatch(/writeError/);
    expect(read('src/lib/discovery/backfill-runner.ts')).toMatch(/could NOT be stored/);
  });

  it('the API still reports stored vectors separately from the derived bar', () => {
    const src = read('src/app/api/admin/discovery/route.ts');
    // The API contract is what matters: a ground-truth count of what was written,
    // independent of the derived coverage figure.
    expect(src).toMatch(/FROM discovery_cache GROUP BY kind/);
    expect(src).toMatch(/stores: stored/);
  });

  it('the panel keeps that diagnostic REACHABLE, in Settings rather than on top', () => {
    // Owner, 2026-12-12: "why you have rendering this unnecessary stuff in admin
    // pannel ... its looking like a garbage". The diagnostic was moved into a
    // folded Settings section, not deleted — it is what turned four days of
    // guessing into one measurement. A guard should protect its availability, not
    // its prominence.
    const page = read('src/app/admin/discovery/page.tsx');
    expect(page).toMatch(/Stored vectors/);
    expect(page).toMatch(/Settings &amp; diagnostics/);
  });
});
