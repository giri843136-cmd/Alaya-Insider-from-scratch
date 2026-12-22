/**
 * MARKETPLACE SYNC SCHEDULER — the tick that makes the feature live without a
 * secret.
 *
 * The owner's requirement does not say "if a GitHub secret is copied between two
 * dashboards, update the site". It says the site updates. So the sync runs inside
 * the long-lived Node process, beside the offsite-backup scheduler that already
 * does this.
 *
 * What must never happen, and is pinned here:
 *   - it fires when there is nothing to sync (hammering the marketplace hourly
 *     for an install with no rows);
 *   - two ticks overlap and write prices twice;
 *   - a failure escapes and takes the process with it.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-sched-'));
process.env.DATABASE_PATH = path.join(tmp, 'sched.db');
process.env.NODE_ENV = 'test';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));

import { initializeDatabase } from '@/lib/schema';
import getDb from '@/lib/db';
import { runMarketplaceSyncTick, __testing } from '@/lib/marketplace-sync/scheduler';

// Exercise the real adapter and error handling without making a supplier request.
const feedRequest = jest.spyOn(globalThis, 'fetch').mockImplementation(async () =>
  new Response(null, { status: 503 }),
);
beforeAll(() => initializeDatabase());
beforeEach(() => { feedRequest.mockClear(); });

afterAll(() => {
  feedRequest.mockRestore();
  __testing.reset();
  try { getDb().close(); } catch { /* already closed */ }
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* best effort */ }
});

describe('it does nothing when there is nothing to do', () => {
  it('does not touch the network with no tracked rows', async () => {
    const result = await runMarketplaceSyncTick({ force: true });
    expect(result.ran).toBe(false);
    expect(result.reason).toMatch(/no product is tracked/i);
    expect(feedRequest).not.toHaveBeenCalled();
    // The guard: a fresh install must not poll the marketplace at all.
    expect(__testing.tracked('ajio')).toBe(0);
  });
});

describe('it runs when a row is tracked', () => {
  beforeAll(() => {
    const db = getDb();
    db.prepare(`INSERT INTO products (id, name, slug, status, current_price, availability, sync_source, sku)
                VALUES ('p1','Tracked Kurti','kurti','published',1190,'in_stock','ajio','AJ1')`).run();
  });

  it('counts only rows that name the source', () => {
    const db = getDb();
    db.prepare(`INSERT INTO products (id, name, slug, status, sync_source)
                VALUES ('p2','Untouched','untouched','published','')`).run();
    expect(__testing.tracked('ajio')).toBe(1);
    expect(__testing.tracked('amazon')).toBe(0);
  });

  it('runs, and reports the feed as unusable rather than pretending it synced', async () => {
    const result = await runMarketplaceSyncTick({ force: true });
    expect(result.ran).toBe(true);
    expect(feedRequest).toHaveBeenCalledTimes(1);
    expect(result.error).toMatch(/HTTP 503/);
    expect(result.changed).toBe(0);
    // And the row is exactly as it was.
    const row = getDb().prepare('SELECT current_price, availability FROM products WHERE id = ?').get('p1') as any;
    expect(row).toEqual({ current_price: 1190, availability: 'in_stock' });
  });

  it('refuses a second tick inside the hour', async () => {
    const first = await runMarketplaceSyncTick({ force: true });
    expect(first.ran).toBe(true);
    const second = await runMarketplaceSyncTick();
    expect(second.ran).toBe(false);
    expect(second.reason).toMatch(/less than an hour/i);
  });
});

describe('boot safety', () => {
  it('is started from initializeDatabase, in a try/catch that cannot block boot', () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'src/lib/init.ts'), 'utf8');
    expect(src).toMatch(/startMarketplaceSyncSchedule\(\)/);
    // The call sits inside a try/catch: a sync must never stop the site booting.
    const idx = src.indexOf('startMarketplaceSyncSchedule()');
    const before = src.slice(Math.max(0, idx - 400), idx);
    expect(before).toMatch(/try\s*\{/);
    expect(src.slice(idx, idx + 200)).toMatch(/\}\s*catch\s*\{/);
  });

  it('unrefs its timers so it never holds the process open', () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'src/lib/marketplace-sync/scheduler.ts'), 'utf8');
    expect(src).toMatch(/unref\(\)/);
  });

  it('schedules hourly, which the snapshot store throttles to the feed cadence', () => {
    expect(__testing.HOUR_MS).toBe(3_600_000);
    const src = fs.readFileSync(path.join(process.cwd(), 'src/lib/marketplace-sync/scheduler.ts'), 'utf8');
    expect(src).toMatch(/setInterval\(run, HOUR_MS\)/);
  });
});

describe('two triggers, one result', () => {
  it('the writer is idempotent: applying the same feed twice changes nothing the second time', async () => {
    const db = getDb();
    db.prepare(`INSERT INTO products (id, name, slug, status, current_price, previous_price, availability, sync_source, sku)
                VALUES ('p3','Twice Kurti','twice-kurti','published',1190,NULL,'in_stock','ajio','AJ3')`).run();

    const { reconcileFeed } = require('@/lib/marketplace-sync/writer');
    const feed = [{ sku: 'AJ3', sale_price: '833', availability: 'in stock' }];

    const first = reconcileFeed(feed, { source: 'ajio', idColumn: 'sku' });
    expect(first.priceDown).toBe(1); // 1190 → 833

    const afterFirst = db.prepare('SELECT current_price, previous_price FROM products WHERE id = ?').get('p3') as any;
    expect(afterFirst).toEqual({ current_price: 833, previous_price: 1190 });

    // The SECOND trigger sees the same feed. It must be a no-op: the price has
    // not moved again, and 1190 must not be re-recorded as a fresh "was".
    const second = reconcileFeed(feed, { source: 'ajio', idColumn: 'sku' });
    expect(second.priceDown).toBe(0);
    expect(second.unchanged).toBeGreaterThanOrEqual(1);

    const afterSecond = db.prepare('SELECT current_price, previous_price FROM products WHERE id = ?').get('p3') as any;
    expect(afterSecond).toEqual(afterFirst);
  });

  it('a tick refuses to overlap itself', async () => {
    // Fire two ticks without awaiting the first: the second must decline rather
    // than start a parallel write.
    const a = runMarketplaceSyncTick({ force: true });
    const b = runMarketplaceSyncTick({ force: true });
    const [ra, rb] = await Promise.all([a, b]);
    const declined = [ra, rb].filter((r) => !r.ran && /already in progress|less than an hour/i.test(r.reason));
    expect(declined.length).toBeGreaterThanOrEqual(1);
  });
});

/**
 * THE STATUS MUST NOT CLAIM WORK IT WILL NOT DO.
 *
 * Found by reading the owner's live dashboard (2026-12-10): it said
 *
 *   "Automatic: running inside the site process, hourly."
 *   "No feed file yet. The first pull has not run yet. Press Run now."
 *
 * over a catalogue with zero `sync_source` rows. The timer was healthy and
 * every pass returned at the tracked()===0 guard before touching the network,
 * so there was never going to be a "first pull" — the page reported the health
 * of the timer and left the reader to infer the work.
 *
 * `willDoWork` is derived from the SAME tracked() the tick uses, so a status
 * that says true is a status whose next pass reaches the network.
 */
describe('the status tells the truth about whether work will happen', () => {
  const status = () => __testing.status();

  it('reports idle, with a reason, when nothing is tracked', () => {
    const db = getDb();
    db.prepare("UPDATE products SET sync_source = ''").run();
    const s = status();
    expect(s.trackedRows).toBe(0);
    expect(s.willDoWork).toBe(false);
    expect(s.idleReason).toMatch(/no product carries sync_source/);
    // The timer may well be running; that is exactly why the flag is separate.
    expect(typeof s.scheduled).toBe('boolean');
  });

  it('reports work as soon as one row is linked, using the tick\'s own gate', () => {
    getDb().prepare("UPDATE products SET sync_source = 'ajio', sku = 'AJ1' WHERE id = 'p1'").run();
    const s = status();
    expect(s.trackedRows).toBe(__testing.tracked('ajio'));
    expect(s.willDoWork).toBe(true);
    expect(s.idleReason).toBeNull();
  });
});
