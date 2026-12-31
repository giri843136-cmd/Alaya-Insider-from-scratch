/**
 * GUARD — a feed the network will not serve to a server must still be usable.
 *
 * THE DEAD END (owner, live site, 2026-12-10):
 *
 *   "VCOMMISSION_FEED_URL returned a web page, not a feed file — that is the
 *    dashboard or a tracking link, not the feed download address."
 *
 * Produced by the address we SHIP as the default (the campaign 10364 download
 * control). The message was accurate and useless: the owner has no way to tell
 * an un-escaped tracking link from a sign-in wall, and — worse — no way to
 * proceed at all. The feature was dead while the file was sitting in his
 * browser, one download click away.
 *
 * Two things are pinned here:
 *   1. the error NAMES the cause, read from the page that came back
 *   2. an uploaded feed is a first-class input, stored as a real snapshot
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-feedup-'));
process.env.DATABASE_PATH = path.join(tmp, 'feedup.db');
process.env.NODE_ENV = 'test';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
const mockAuth = { allowed: true };
jest.mock('@/lib/auth', () => ({ getAuthUser: async () => mockAuth.allowed ? { permissions: { all: true } } : null }));
jest.mock('@/lib/revalidate', () => ({ revalidateCatalogue: jest.fn() }));

import { initializeDatabase } from '@/lib/schema';
import getDb from '@/lib/db';
import { explainHtmlResponse, fetchVcommissionFeed, parseFeedText } from '@/lib/marketplace-sync/vcommission-adapter';
import { chooseSnapshot, latestSnapshot } from '@/lib/marketplace-sync/snapshot';

beforeAll(() => initializeDatabase());
afterAll(() => {
  try { getDb().close(); } catch { /* closed */ }
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* best effort */ }
});

const html = (inner: string) => Buffer.from(`<!DOCTYPE html><html><head><title>t</title></head><body>${inner}</body></html>`);

describe('the error explains WHY, not just that it happened', () => {
  it('names the url=null tracking placeholder', () => {
    const r = explainHtmlResponse(html(''), { url: 'https://track.vcommission.com/t/abc?url=null' });
    expect(r.what).toMatch(/url=null|tracking redirect/i);
    expect(r.advice).toMatch(/Download/i);
    // Never echo the query string: it can carry a token.
    expect(r.what + r.advice).not.toContain('abc');
  });

  it('names a sign-in wall and says a server fetch cannot pass it', () => {
    const r = explainHtmlResponse(
      html('<form><input type="password" name="password"><button>Sign in</button></form>'),
      { url: 'https://network.vcommission.com/login' },
    );
    expect(r.what).toMatch(/sign-in/i);
    expect(r.advice).toMatch(/browser/i);
    expect(r.advice).toMatch(/upload/i);
  });

  it('falls back to naming the redirect destination without leaking the path query', () => {
    const r = explainHtmlResponse(html(''), { url: 'https://example.test/files/feed?id=SECRET' });
    expect(r.what).toMatch(/web page at example\.test/i);
    expect(r.what).not.toContain('SECRET');
  });
});

describe('an uploaded feed is a first-class input', () => {
  const CSV = 'product_id,name,price,sale_price,availability\nAJ-U1,Kurti,1999,999,in stock\nAJ-U2,Saree,2999,2999,out of stock\n';

  it('parses an uploaded body without touching the network', async () => {
    const feed = await fetchVcommissionFeed({ body: Buffer.from(CSV, 'utf8') });
    expect(feed.ok).toBe(true);
    if (!feed.ok) return;
    expect(feed.origin).toBe('uploaded-feed');
    expect(feed.rows.length).toBe(2);
    expect(feed.complete).toBe(true);
    expect(parseFeedText(CSV).length).toBe(2);
  });

  it('stores it as a real snapshot the hourly pass can work from', async () => {
    const feed = await fetchVcommissionFeed({ body: Buffer.from(CSV, 'utf8') });
    if (!feed.ok) throw new Error('upload should parse');
    const decision = chooseSnapshot('ajio', {
      body: feed.body, rowCount: feed.rows.length, complete: feed.complete, origin: feed.origin,
    });
    expect(decision.usable).toBe(true);
    const stored = latestSnapshot('ajio');
    expect(stored).not.toBeNull();
    expect(stored!.rowCount).toBe(2);
    expect(stored!.origin).toBe('uploaded-feed');
    expect(stored!.ageHours).toBeLessThan(1);
  });

  it('refuses an HTML upload instead of storing a page as a catalogue', async () => {
    const feed = await fetchVcommissionFeed({ body: html('<p>nope</p>') });
    expect(feed.ok).toBe(false);
    if (feed.ok) return;
    // The contract is "this is not a feed, and here is why" — not "zero rows",
    // which reads like an empty catalogue and is the failure this prevents.
    expect(feed.error).toMatch(/not a feed/i);
    expect(feed.error).not.toMatch(/zero rows/i);
  });
});

describe('the route accepts an uploaded feed', () => {
  it('reads feedCsv and skips the live pull', () => {
    const route = fs.readFileSync(
      path.join(process.cwd(), 'src', 'app', 'api', 'admin', 'marketplace-sync', 'route.ts'), 'utf8');
    expect(route).toMatch(/feedCsv/);
    // The route hands the upload to the shared runner as BYTES; the runner is what
    // calls the feed fetcher with them. Asserting the route still called
    // `fetchVcommissionFeed` itself would pin a duplicate of the fetch path — the
    // same two-copies-one-fact mistake this refactor removes.
    expect(route).toMatch(/uploadedFile \?\? \(uploadedCsv \? Buffer\.from\(uploadedCsv, 'utf8'\) : null\)/);
    expect(route).toContain('Buffer.from(await file.arrayBuffer())');
    expect(route).toContain('refresh: !uploadedBody && !body.useSnapshot');
    const runner = fs.readFileSync(
      path.join(process.cwd(), 'src', 'lib', 'marketplace-sync', 'run.ts'), 'utf8');
    expect(runner).toMatch(/fetchVcommissionFeed\(\{ body: options\.uploadedBody \}\)/);
  });
});

// The admin workaround must actually work for Tata CLiQ, even when a live URL
// is unavailable. Test a late SKU beyond the old repeated 2,000-row window,
// gzip handling, cross-campaign rejection, and read-only preview.
describe('runner supports uploaded and compressed feeds without a download URL', () => {
  const source = 'tatacliq';
  const feed = Buffer.from('product_id,campaign_id,sale_price,availability\nT2000,10240,50,in stock\n');
  const originalUrl = process.env.VCOMMISSION_TATACLIQ_FEED_URL;
  beforeAll(() => {
    delete process.env.VCOMMISSION_TATACLIQ_FEED_URL;
    const db = getDb();
    const insert = db.prepare(`INSERT INTO products(id,name,slug,sku,sync_source,status,current_price,availability) VALUES (?,?,?,?,?,'published',100,'in_stock')`);
    db.transaction(() => {
      for (let i = 0; i <= 2000; i++) {
        const id = `tatacliq-${String(i).padStart(4, '0')}`;
        insert.run(id, id, id, `T${i}`, source);
      }
    })();
  });
  afterAll(() => {
    if (originalUrl === undefined) delete process.env.VCOMMISSION_TATACLIQ_FEED_URL;
    else process.env.VCOMMISSION_TATACLIQ_FEED_URL = originalUrl;
  });
  const price = () => (getDb().prepare('SELECT current_price FROM products WHERE sku = ?').get('T2000') as {current_price: number}).current_price;
  const storedCount = () => (getDb().prepare('SELECT COUNT(*) AS n FROM marketplace_feed_snapshot WHERE source = ?').get(source) as {n: number}).n;

  it('dry-runs a late SKU from a supplied gzip feed without writing prices, ledger or snapshots', async () => {
    const { gzipSync } = await import('node:zlib');
    const { runSourceSync } = await import('@/lib/marketplace-sync/run');
    const result = await runSourceSync({ source, uploadedBody: gzipSync(feed), dryRun: true });
    expect(result).toMatchObject({ok: true, tracked: 2001, changed: 1, report: {matched: 1}});
    expect(price()).toBe(100);
    expect(storedCount()).toBe(0);
    const ledger = getDb().prepare('SELECT COUNT(*) AS n FROM product_market_sync WHERE source = ?').get(source);
    expect(ledger).toMatchObject({ n: 0 });
  });

  it('accepts authenticated multipart gzip bytes for preview, and never writes before apply', async () => {
    const { gzipSync } = await import('node:zlib');
    const { NextRequest } = await import('next/server');
    const { POST } = await import('@/app/api/admin/marketplace-sync/route');
    function request(campaignId='10240') {
      const form = new FormData();
      form.append('source', source);
      form.append('dryRun','true');
      form.append('feed', new File([Uint8Array.from(gzipSync(feed.toString().replace('10240',campaignId)))], 'feed.csv.gz'));
      return new NextRequest('https://example.test/api/admin/marketplace-sync', { method:'POST', body:form });
    }
    mockAuth.allowed=false;
    expect((await POST(request())).status).toBe(401);
    mockAuth.allowed=true;
    const response=await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ok:true,dryRun:true,source,report:{matched:1,priceDown:1}});
    expect(price()).toBe(100);
    expect(storedCount()).toBe(0);
    expect(await (await POST(request('10364'))).json()).toMatchObject({ok:false});
    expect(price()).toBe(100);
    expect(storedCount()).toBe(0);
  });

  it('rejects a different campaign before storing its data', async () => {
    const { runSourceSync } = await import('@/lib/marketplace-sync/run');
    const result = await runSourceSync({ source, uploadedBody: Buffer.from(feed.toString().replace('10240', '10364')) });
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/campaign/i);
    expect(price()).toBe(100);
    expect(storedCount()).toBe(0);
  });

  it('applies an explicit valid upload then replays original gzip bytes without a configured URL', async () => {
    const { gzipSync } = await import('node:zlib');
    const { runSourceSync } = await import('@/lib/marketplace-sync/run');
    const result = await runSourceSync({ source, uploadedBody: gzipSync(feed) });
    expect(result).toMatchObject({ok: true, changed: 1, report: {matched: 1}});
    expect(price()).toBe(50);
    expect(storedCount()).toBe(1);
    const replay = await runSourceSync({ source });
    expect(replay).toMatchObject({ok: true, fromSnapshot: true, changed: 0, report: {matched: 1}});
    expect(storedCount()).toBe(1);
  });
});
