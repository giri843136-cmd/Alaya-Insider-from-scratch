/**
 * MARKETPLACE SYNC — the snapshot guard.
 *
 * The owner's requirement is "make sure everything is updated", and vCommission
 * regenerates the campaign 10364 feed once every 24 hours. That combination has
 * two ways to go quietly wrong, and this file pins both shut:
 *
 *   1. a failed pull is reported as "updated" while the site keeps old prices;
 *   2. a TRUNCATED pull parses into a smaller catalogue that looks exactly like
 *      a mass delisting.
 *
 * The rule: replay the last complete snapshot, say how old it is, and refuse
 * once it is past the freshness limit.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-snapshot-'));
process.env.DATABASE_PATH = path.join(tmp, 'snap.db');
process.env.NODE_ENV = 'test';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));

import { initializeDatabase } from '@/lib/schema';
import { chooseSnapshot, latestSnapshot, saveSnapshot } from '@/lib/marketplace-sync/snapshot';
import {
  fetchVcommissionFeed, parseFeedText, SYNC_CADENCE, VCOMMISSION_CAMPAIGN_ID,
  VCOMMISSION_FEED_ID, VCOMMISSION_FEED_URL_DEFAULT, vcommissionFeedUrl,
} from '@/lib/marketplace-sync/vcommission-adapter';

const FEED = 'product_id,name,sale_price,availability\nAJ1,Kurti,1190,in stock\nAJ2,Dress,2499,out of stock\n';

beforeAll(() => initializeDatabase());

afterAll(() => {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* best effort */ }
});

describe('what the dashboard actually gives us', () => {
  it('the feed is regenerated daily, so pulling it hourly would be theatre', () => {
    expect(SYNC_CADENCE.feedRegeneratesEveryHours).toBe(24);
    expect(SYNC_CADENCE.pullEveryHours).toBeLessThan(24); // a failed pull retries inside the window
    expect(SYNC_CADENCE.maxSnapshotAgeHours).toBeGreaterThan(SYNC_CADENCE.pullEveryHours);
  });

  it('refuses a web page where a feed was expected, and says what to copy instead', async () => {
    // The dashboard row's link is `track.vcommission.com/t/…?url=null` — a
    // redirector, not the file. This is the exact body that link returns.
    const html = '<!DOCTYPE html><html><head><title>Ajio</title></head><body>Redirecting…</body></html>';
    const result = await fetchVcommissionFeed({
      url: 'https://track.vcommission.com/t/MTM0MjUyXzEwMzY0/?url_id=undefined',
      fetchImpl: async () => new Response(html, { status: 200, headers: { 'content-type': 'text/html' } }),
    });
    expect(result.ok).toBe(false);
    // Wording relaxed deliberately: a web page is now refused in the ONE
    // decoder (so uploads hit the same rule), and the message names the CAUSE
    // from the page it got rather than one fixed sentence. What must hold is
    // that it is called what it is, and never reported as zero rows.
    expect(result.error).toMatch(/not a feed/i);
    expect(result.error).not.toMatch(/zero rows/i);
    expect(result.rows).toEqual([]); // never "an empty catalogue"
  });
});

describe('truncation is not a delisting', () => {
  it('flags a body cut short against its own content-length', async () => {
    const result = await fetchVcommissionFeed({
      url: 'https://example.invalid/feed.csv',
      fetchImpl: async () => new Response(FEED, {
        status: 200,
        headers: { 'content-length': String(FEED.length + 500) }, // declared more than arrived
      }),
    });
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/cut short/i);
  });

  it('flags a file that ends inside a quoted field', async () => {
    const cut = 'product_id,name,sale_price\nAJ1,"Kurti with a long descriptio';
    const result = await fetchVcommissionFeed({ body: Buffer.from(cut) });
    // It still parses (one row) — which is exactly why the flag matters.
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.complete).toBe(false);
      expect(result.incompleteness).toMatch(/quoted field/i);
    }
  });

  it('does not store an incomplete snapshot as the one to replay', () => {
    saveSnapshot({ source: 'ajio', origin: 'test', body: Buffer.from(FEED), rowCount: 2, complete: false });
    const decision = chooseSnapshot('ajio', null);
    // The incomplete row is journalled but never chosen.
    expect(decision.usable).toBe(false);
  });
});

describe('the snapshot a run works from', () => {
  it('stores the exact bytes, compressed, and replays them unchanged', () => {
    const id = saveSnapshot({
      source: 'ajio', origin: 'VCOMMISSION_FEED_URL',
      body: Buffer.from(FEED), rowCount: 2, complete: true,
    });
    expect(id).toBeTruthy();

    const stored = latestSnapshot('ajio');
    expect(stored).not.toBeNull();
    expect(stored!.body.toString('utf8')).toBe(FEED); // byte-for-byte, not re-serialised
    expect(stored!.rowCount).toBe(2);
    expect(stored!.ageHours).toBeLessThan(1);
  });

  it('falls back to the stored snapshot when the pull fails — and says how old it is', () => {
    const decision = chooseSnapshot('ajio', null);
    expect(decision.usable).toBe(true);
    if (decision.usable) {
      expect(decision.stale).toBe(true);
      expect(decision.note).toMatch(/stored .* ago/i);
    }
  });

  it('prefers fresh bytes over the stored copy', () => {
    const fresh = `${FEED}AJ3,Top,799,in stock\n`;
    const decision = chooseSnapshot('ajio', {
      body: Buffer.from(fresh), rowCount: 3, complete: true, origin: 'VCOMMISSION_FEED_URL',
    });
    expect(decision.usable).toBe(true);
    if (decision.usable) {
      expect(decision.stale).toBe(false);
      expect(parseFeedText(decision.snapshot.body.toString('utf8'))).toHaveLength(3);
    }
  });

  it('REFUSES once the newest complete snapshot is past the freshness limit', () => {
    // Clear the fresh snapshots the tests above stored, then write one that says
    // it was taken two days ago — older than the freshness limit.
    const db = require('@/lib/db').default();
    db.prepare("DELETE FROM marketplace_feed_snapshot WHERE source = 'ajio'").run();
    const old = new Date(Date.now() - 49 * 3_600_000).toISOString();
    db.prepare(`
      INSERT INTO marketplace_feed_snapshot (id, source, origin, bytes, row_count, body, complete, fetched_at)
      VALUES (?, 'ajio', 'test', ?, 2, ?, 1, ?)
    `).run('old-snapshot', Buffer.byteLength(FEED), gzipSync(Buffer.from(FEED)), old);

    const decision = chooseSnapshot('ajio', null);
    expect(decision.usable).toBe(false);
    if (!decision.usable) {
      expect(decision.reason).toMatch(/past the \d+h limit/);
      // The reason says WHY refusing is right, so nobody "fixes" it by raising the limit.
      expect(decision.reason).toMatch(/stale price shown as current/i);
    }
  });

  it('never stores an unbounded pile of feeds', () => {
    for (let i = 0; i < SYNC_CADENCE.keepSnapshots + 4; i += 1) {
      saveSnapshot({ source: 'ajio', origin: 'test', body: Buffer.from(FEED), rowCount: 2, complete: true });
    }
    const db = require('@/lib/db').default();
    const count = db.prepare("SELECT COUNT(*) AS c FROM marketplace_feed_snapshot WHERE source = 'ajio'").get() as any;
    expect(count.c).toBeLessThanOrEqual(SYNC_CADENCE.keepSnapshots);
  });

  it('stores gzip, not the plain text', () => {
    const db = require('@/lib/db').default();
    const row = db.prepare("SELECT body FROM marketplace_feed_snapshot WHERE source = 'ajio' AND complete = 1 ORDER BY fetched_at DESC LIMIT 1").get() as any;
    const body = Buffer.from(row.body);
    expect(body[0]).toBe(0x1f); // gzip magic
    expect(body[1]).toBe(0x8b);
    expect(gunzipSync(body).toString('utf8')).toContain('product_id');
  });
});

describe('the feed address needs no configuration', () => {
  it('defaults to the dashboard download URL for feed 6a72d8e8… / campaign 10364', () => {
    // The exact address the vCommission feed row links to (seen 2026-12-10).
    expect(VCOMMISSION_FEED_ID).toBe('6a72d8e89dbc0b703c55df37');
    expect(VCOMMISSION_CAMPAIGN_ID).toBe('10364');
    expect(VCOMMISSION_FEED_URL_DEFAULT).toBe(
      'https://network.vcommission.com/publisher/downloadProductFeed/6a72d8e89dbc0b703c55df37/10364?download=true',
    );
  });

  it('carries no credential, so it belongs in code and not in a secret', () => {
    // If this ever fails, the address has become a secret and the default must
    // be removed rather than kept.
    expect(VCOMMISSION_FEED_URL_DEFAULT).not.toMatch(/apiKey|token|secret|key=/i);
  });

  it('lets the environment override it, for a signed link', () => {
    expect(vcommissionFeedUrl({ VCOMMISSION_FEED_URL: 'https://example.invalid/signed' }))
      .toBe('https://example.invalid/signed');
  });

  it('falls back to the default when the variable is empty or blank', () => {
    expect(vcommissionFeedUrl({})).toBe(VCOMMISSION_FEED_URL_DEFAULT);
    expect(vcommissionFeedUrl({ VCOMMISSION_FEED_URL: '   ' })).toBe(VCOMMISSION_FEED_URL_DEFAULT);
  });

  it('never prints the address in a failure — only an origin label', async () => {
    const result = await fetchVcommissionFeed({
      url: 'https://example.invalid/signed-token-abc123',
      fetchImpl: async () => new Response('nope', { status: 502 }),
    });
    expect(result.ok).toBe(false);
    expect(result.error).not.toContain('signed-token-abc123');
    expect(result.origin).toBe('VCOMMISSION_FEED_URL');
  });
});
