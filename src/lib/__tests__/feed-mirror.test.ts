import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-mirror-'));
process.env.DATABASE_PATH = path.join(tmp, 'm.db');
jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));

import getDb from '@/lib/db';
import { initializeDatabase } from '@/lib/schema';
import { runSourceSync } from '@/lib/marketplace-sync/run';
import { latestSnapshot } from '@/lib/marketplace-sync/snapshot';
import { readFeedMirror } from '@/lib/marketplace-sync/feed-mirror';
import { findSource } from '@/lib/marketplace-sync/sources';

const source = findSource('tatacliq')!;
const packed = gzipSync('MP000000000000001,2000,900\nMP000000000000002,500,450\nMP000000000000009,10,10');
const ago = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
const manifest = (over = {}) => ({
  source: 'tatacliq', campaignId: '10240', currency: 'INR', generatedAt: ago(16),
  file: 'tatacliq.csv.gz', sha256: createHash('sha256').update(packed).digest('hex'), rows: 3, ...over,
});
const serve = (m: object, body: Buffer = packed) => jest.fn(async (url: any) =>
  new Response(String(url).endsWith('.json') ? JSON.stringify(m) : new Uint8Array(body), { status: 200 })) as unknown as typeof fetch;

beforeAll(() => {
  initializeDatabase();
  const add = getDb().prepare(`INSERT INTO products (id, slug, name, status, sku, sync_source, current_price, currency, india_affiliate_url)
    VALUES (?, ?, ?, 'published', ?, 'tatacliq', ?, 'INR', 'https://track.vcommission.com/click?url=https%3A%2F%2Fwww.tatacliq.com%2Fx')`);
  add.run('a', 'a', 'A', 'MP000000000000001', 1000);
  add.run('b', 'b', 'B', 'MP000000000000002', 450);
  add.run('c', 'c', 'C', 'MP000000000000003', 700);
});

const realFetch = global.fetch;
afterEach(() => { global.fetch = realFetch; });
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe('the price file the owner downloaded', () => {
  it.each([
    ['an old file', manifest({ generatedAt: ago(19) }), packed, /past the 18h limit/],
    ['a future date', manifest({ generatedAt: ago(-2) }), packed, /no usable date/],
    ['another marketplace', manifest({ campaignId: '10364' }), packed, /another marketplace/],
    ['damaged bytes', manifest(), Buffer.from('nope'), /arrive whole/],
    ['missing rows', manifest({ rows: 4 }), packed, /wrong number of rows/],
  ])('refuses %s', async (_n, m, body, why) => {
    const r = await readFeedMirror(source, { fetchImpl: serve(m, body) });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason).toMatch(why);
  });

  it('a preview writes nothing', async () => {
    global.fetch = serve(manifest());
    const r = await runSourceSync({ source: 'tatacliq', dryRun: true });
    expect(r.report?.matched).toBe(2);
    expect(latestSnapshot('tatacliq')).toBeNull();
    expect((getDb().prepare("SELECT current_price p FROM products WHERE id='a'").get() as any).p).toBe(1000);
  });

  it('updates only our products and keeps the date the network made the file', async () => {
    const m = manifest();
    getDb().prepare("UPDATE products SET price_updated_at = ? WHERE id = 'c'").run(ago(40));
    global.fetch = serve(m);
    const r = await runSourceSync({ source: 'tatacliq' });
    expect(r).toMatchObject({ ok: true, changed: 1, tracked: 3 });
    const price = (id: string) => (getDb().prepare('SELECT current_price p FROM products WHERE id=?').get(id) as any).p;
    expect([price('a'), price('b'), price('c')]).toEqual([900, 450, 700]);
    const stored = latestSnapshot('tatacliq')!;
    expect(stored.fetchedAt).toBe(m.generatedAt);
    expect(stored.rowCount).toBe(2);
    expect((getDb().prepare("SELECT price_updated_at d FROM products WHERE id='b'").get() as any).d).toBe(m.generatedAt);
    // No longer listed: the product stays, its old price is no longer confirmed.
    expect((getDb().prepare("SELECT price_updated_at d, status FROM products WHERE id='c'").get() as any)).toEqual({ d: null, status: 'published' });

    // The next pass sees the same file and does not download it again.
    const again = serve(m);
    global.fetch = again;
    expect((await runSourceSync({ source: 'tatacliq' })).ok).toBe(true);
    expect(again).toHaveBeenCalledTimes(1);
  });
});
