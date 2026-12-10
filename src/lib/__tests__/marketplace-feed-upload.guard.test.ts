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
    expect(route).toMatch(/uploadedBody: uploadedCsv \? Buffer\.from\(uploadedCsv, 'utf8'\) : null/);
    const runner = fs.readFileSync(
      path.join(process.cwd(), 'src', 'lib', 'marketplace-sync', 'run.ts'), 'utf8');
    expect(runner).toMatch(/fetchVcommissionFeed\(\{ body: options\.uploadedBody \}\)/);
  });
});
