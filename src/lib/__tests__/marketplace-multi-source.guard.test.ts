/**
 * GUARD — every tracked source syncs, and a source that CANNOT sync says so.
 *
 * THE BUG THIS FILE EXISTS FOR (2026-12-11). The sync was written for one
 * campaign: it counted tracked rows for `ajio`, fetched campaign 10364's feed,
 * and reconciled with `source: 'ajio'`. When the second campaign was imported
 * (`sync_source='tatacliq'`, 83 products) nothing failed — the rows were tracked
 * and simply never updated. One source's code standing for all of them is the
 * kind of defect that produces no error and no log line.
 *
 * So these tests pin the four things that can go wrong again:
 *
 *   1. the registry is one source of truth — the adapter's published default and
 *      the `ajio` row cannot drift, and every source has an id column;
 *   2. a source with no feed address refuses WITHOUT a network call, and names
 *      the environment variable, instead of silently fetching another campaign's
 *      file (which would reconcile one shop's prices onto another's products);
 *   3. the cron endpoint's "all sources" path really covers every source;
 *   4. the tick reports per source, so "healthy" can never again mean "one of
 *      them is working".
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';

jest.setTimeout(60000);

function freshDb(rows: Array<{ slug: string; source: string; sku?: string }>) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'multisource-'));
  process.env.ALAYA_MEDIA_DIR = path.join(tmp, 'media');
  process.env.DATABASE_PATH = path.join(tmp, 'x.db');
  process.env.NODE_ENV = 'test';
  delete process.env.VCOMMISSION_TATACLIQ_FEED_URL;
  const db = new Database(process.env.DATABASE_PATH);
  db.exec(`CREATE TABLE products (
    id TEXT PRIMARY KEY, slug TEXT NOT NULL, name TEXT NOT NULL,
    current_price REAL, previous_price REAL, availability TEXT, status TEXT DEFAULT 'published',
    deleted_at TEXT, sync_source TEXT, sku TEXT
  )`);
  const insert = db.prepare(
    'INSERT INTO products (id, slug, name, current_price, availability, status, sync_source, sku) VALUES (?,?,?,?,?,?,?,?)',
  );
  rows.forEach((r, i) => insert.run(`p${i}`, r.slug, r.slug, 100, 'in_stock', 'published', r.source, r.sku ?? `SKU${i}`));
  db.close();
  jest.resetModules();
  return tmp;
}

describe('the source registry is the single source of truth', () => {
  it('agrees with the adapter\'s published default for the Ajio campaign', async () => {
    const { MARKETPLACE_SOURCES } = await import('@/lib/marketplace-sync/sources');
    const { VCOMMISSION_CAMPAIGN_ID, VCOMMISSION_FEED_ID } = await import('@/lib/marketplace-sync/vcommission-adapter');
    const ajio = MARKETPLACE_SOURCES.find((s) => s.slug === 'ajio')!;
    // A drift here builds a feed URL for the wrong campaign — the failure mode
    // that would reconcile one shop's prices onto another shop's products.
    expect(ajio.campaignId).toBe(VCOMMISSION_CAMPAIGN_ID);
    expect(ajio.feedId).toBe(VCOMMISSION_FEED_ID);
  });

  it('gives every source a slug, a label and a join column', async () => {
    const { MARKETPLACE_SOURCES } = await import('@/lib/marketplace-sync/sources');
    expect(MARKETPLACE_SOURCES.length).toBeGreaterThanOrEqual(3);
    const slugs = MARKETPLACE_SOURCES.map((s) => s.slug);
    expect(new Set(slugs).size).toBe(slugs.length); // no duplicate membership
    for (const s of MARKETPLACE_SOURCES) {
      expect(s.slug).toMatch(/^[a-z0-9]+$/);
      expect(s.label.trim().length).toBeGreaterThan(1);
      // `slug` is OUR key, `asin` is Amazon's — neither can join a supplier feed.
      expect(['sku', 'asin', 'india_asin', 'us_asin']).toContain(s.idColumn);
    }
    // Tata CLiQ is the reason any of this exists: it must be registered.
    expect(slugs).toContain('tatacliq');
  });

  it('records the Tata CLiQ campaign read from the delivered feed, without inventing a feed id', async () => {
    const { findSource, sourceBlockedReason } = await import('@/lib/marketplace-sync/sources');
    const tclq = findSource('tatacliq')!;
    // campaign_id=10240 is printed on every row of the feed delivered 2026-12-11.
    expect(tclq.campaignId).toBe('10240');
    // The FEED id is a different value and is NOT in a product file — so it stays
    // unknown, and the source must still refuse rather than build a wrong URL.
    expect(tclq.feedId).toBeNull();
    expect(sourceBlockedReason(tclq, {})).toContain('VCOMMISSION_TATACLIQ_FEED_URL');
    // The error message can now name the real campaign.
    expect(sourceBlockedReason(tclq, {})).toContain('10240');
  });

  it('names the environment variable a blocked source needs', async () => {
    const { findSource, sourceBlockedReason } = await import('@/lib/marketplace-sync/sources');
    const tclq = findSource('tatacliq')!;
    const blocked = sourceBlockedReason(tclq, {});
    expect(blocked).toBeTruthy();
    expect(blocked).toMatch(/no feed address/i);
    expect(blocked).toContain('VCOMMISSION_TATACLIQ_FEED_URL');
    // And configuring it unblocks the source.
    expect(sourceBlockedReason(tclq, { VCOMMISSION_TATACLIQ_FEED_URL: 'https://example.test/feed.csv' })).toBeNull();
  });

  it('never lets a source fall back to another campaign\'s default URL', async () => {
    const { findSource } = await import('@/lib/marketplace-sync/sources');
    const { feedUrlFor } = await import('@/lib/marketplace-sync/run');
    const tclq = findSource('tatacliq')!;
    // No env, no campaign ids → NO url. Falling back to the Ajio default would
    // apply Ajio's prices to Tata CLiQ products.
    expect(feedUrlFor(tclq, {})).toBeNull();
    expect(feedUrlFor(tclq, { VCOMMISSION_TATACLIQ_FEED_URL: 'https://example.test/t.csv' }))
      .toBe('https://example.test/t.csv');
    // Ajio keeps its published default.
    const ajio = findSource('ajio')!;
    expect(feedUrlFor(ajio, {})).toMatch(/network\.vcommission\.com\/publisher\/downloadProductFeed\/[^/]+\/10364/);
  });
});

describe('a run refuses for the right reason, before the network', () => {
  it('an unknown source is refused by name, not defaulted to Ajio', async () => {
    freshDb([{ slug: 'x', source: 'tatacliq' }]);
    const { runSourceSync } = await import('@/lib/marketplace-sync/run');
    const r = await runSourceSync({ source: 'flipkart' });
    expect(r.ran).toBe(false);
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/Unknown source "flipkart"/);
  });

  it('a blocked source refuses without fetching, and says nothing was written', async () => {
    freshDb([{ slug: 't1', source: 'tatacliq' }]);
    const { runSourceSync } = await import('@/lib/marketplace-sync/run');
    const r = await runSourceSync({ source: 'tatacliq', refresh: true });
    expect(r.ran).toBe(false);
    expect(r.tracked).toBe(1); // it IS tracked — that is the point
    expect(r.reason).toMatch(/no feed address/i);
    expect(r.changed).toBe(0);
  });

  it('a source with no tracked rows does no work and calls it that', async () => {
    freshDb([{ slug: 'ajio-only', source: 'ajio' }]);
    const { runSourceSync } = await import('@/lib/marketplace-sync/run');
    const r = await runSourceSync({ source: 'tatacliq' });
    expect(r.ran).toBe(false);
    expect(r.tracked).toBe(0);
    expect(r.reason).toMatch(/nothing to sync/i);
  });
});

describe('the tick and the status cover every source', () => {
  it('status reports each source separately, so one healthy source cannot hide a stuck one', async () => {
    freshDb([
      { slug: 'a1', source: 'ajio' },
      { slug: 't1', source: 'tatacliq' },
    ]);
    const { marketplaceSyncScheduleStatus } = await import('@/lib/marketplace-sync/scheduler');
    const status = marketplaceSyncScheduleStatus();

    const bySource = new Map(status.bySource.map((s) => [s.source, s]));
    expect(bySource.get('ajio')!.tracked).toBe(1);
    expect(bySource.get('ajio')!.willSync).toBe(true);
    expect(bySource.get('tatacliq')!.tracked).toBe(1);
    // Tracked but unable to run — must NOT read as healthy.
    expect(bySource.get('tatacliq')!.willSync).toBe(false);
    expect(bySource.get('tatacliq')!.blockedReason).toMatch(/VCOMMISSION_TATACLIQ_FEED_URL/);

    expect(status.trackedRows).toBe(2);
    expect(status.willDoWork).toBe(true);
  });

  it('reports idle, with the reason, when every tracked source is blocked', async () => {
    freshDb([{ slug: 't1', source: 'tatacliq' }]);
    const { marketplaceSyncScheduleStatus } = await import('@/lib/marketplace-sync/scheduler');
    const status = marketplaceSyncScheduleStatus();
    expect(status.willDoWork).toBe(false);
    expect(status.idleReason).toContain('VCOMMISSION_TATACLIQ_FEED_URL');
  });

  it('the hourly workflow asks for EVERY source, not one hardcoded campaign', () => {
    // The workflow used to send `source=ajio` on every hourly run. Even after the
    // API learned to walk all sources, that input would have kept the tick
    // single-source — a blind spot in a file nobody reads while it is green.
    const wf = fs.readFileSync('.github/workflows/marketplace-sync.yml', 'utf8');
    expect(wf).not.toMatch(/SOURCE:\s*\$\{\{\s*inputs\.source\s*\|\|\s*'ajio'\s*\}\}/);
    expect(wf).toMatch(/SOURCE:\s*\$\{\{\s*inputs\.source\s*\|\|\s*''\s*\}\}/);
    // And a blank source must produce a URL with no `source=` query at all.
    expect(wf).toMatch(/if \[ -n "\$\{SOURCE:-\}" \]; then query="source=\$\{SOURCE\}"; fi/);
  });

  it('the cron endpoint derives its source list from the registry', () => {
    // A second hand-maintained list is how the two-campaign blind spot happened.
    const route = fs.readFileSync('src/app/api/cron/marketplace-sync/route.ts', 'utf8');
    expect(route).toMatch(/knownSourceSlugs\(\)/);
    expect(route).not.toMatch(/KNOWN_SOURCES\s*=\s*\[\s*VCOMMISSION_SOURCE/);
    // And the tick loops over the registry rather than naming one campaign.
    const scheduler = fs.readFileSync('src/lib/marketplace-sync/scheduler.ts', 'utf8');
    expect(scheduler).toMatch(/feedSources\(\)/);
    expect(scheduler).toMatch(/runSourceSync/);
  });
});
