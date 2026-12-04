/**
 * GUARD — the curation draft (owner, 2026-12-04: "keep products which make me
 * money and remove unnecessary products… once you gave me final draft i will
 * make publish").
 *
 * The rules that must not drift:
 *   - nothing is kept without the SUPPLIER ranking it — no invented ratings,
 *     no "probably popular";
 *   - a product too cheap to earn from is not "kept" just because it is ranked;
 *   - one style survives once, so colourways do not crowd the shop;
 *   - the draft never touches a product — it is a list the owner reads first.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import Database from 'better-sqlite3';
import { buildCuration, curationCsv, styleKey, type CurationRow } from '@/lib/curation';

const ROW = (over: Partial<CurationRow> & { id: string }): CurationRow => ({
  slug: over.id,
  name: 'Women\u2019s Satin Slip Midi Dress',
  category: 'Dresses',
  price: 32,
  currency: 'EUR',
  primary_image: '/api/uploads/a.jpg',
  gallery_images: JSON.stringify(['/api/uploads/b.jpg', '/api/uploads/c.jpg', '/api/uploads/d.jpg']),
  global_affiliate_url:
    'https://rzekl.com/g/x/?ulp=' +
    encodeURIComponent(`https://www.chicme.com/products/${over.id}-handle`),
  why_we_recommend: 'Because it is good.',
  ...over,
});

describe('the draft keeps only what the supplier backs', () => {
  it('keeps a ranked, well-priced, unique style', () => {
    const report = buildCuration([ROW({ id: 'a' })], [{ product_id: 'a', rail: 'best-sellers', rank: 3 }]);
    expect(report.decisions[0].decision).toBe('keep');
    expect(report.decisions[0].bestRank).toBe(3);
    expect(report.decisions[0].duplicateOf).toBe('');
  });

  it('says plainly that an unranked product has no evidence of demand', () => {
    const report = buildCuration([ROW({ id: 'b' })], []);
    expect(report.decisions[0].decision).toBe('drop');
    expect(report.decisions[0].reason).toMatch(/no evidence of demand/i);
  });

  it('does not keep a ranked product too cheap to earn from', () => {
    const report = buildCuration([ROW({ id: 'c', price: 4.5 })], [{ product_id: 'c', rail: 'best-sellers', rank: 1 }]);
    expect(report.decisions[0].decision).toBe('drop');
    expect(report.decisions[0].reason).toMatch(/too small a basket/i);
  });

  it('collapses colourways to one survivor and says which one it replaced', () => {
    const black = ROW({ id: 'black', name: 'Women\u2019s Satin Slip Midi Dress Black' });
    const white = ROW({ id: 'white', name: 'Women\u2019s Satin Slip Midi Dress White', price: 20 });
    const report = buildCuration(
      [black, white],
      [
        { product_id: 'black', rail: 'best-sellers', rank: 2 },
        { product_id: 'white', rail: 'best-sellers', rank: 90 },
      ],
    );
    const byId = Object.fromEntries(report.decisions.map((d) => [d.id, d]));
    expect(byId.black.decision).toBe('keep');
    expect(byId.white.decision).toBe('drop');
    expect(byId.white.duplicateOf).toBe('black');
    expect(report.summary.duplicates).toBe(1);
  });

  it('ranks the kept set by evidence, best first', () => {
    const report = buildCuration(
      [ROW({ id: 'low' }), ROW({ id: 'high', name: 'Velvet Wrap Party Top' })],
      [
        { product_id: 'low', rail: 'best-sellers', rank: 150 },
        { product_id: 'high', rail: 'best-sellers', rank: 1 },
      ],
    );
    expect(report.decisions.map((d) => d.id)).toEqual(['high', 'low']);
    expect(report.summary).toMatchObject({ total: 2, keep: 2, drop: 0, ranked: 2, unranked: 0 });
  });

  it('never drops a marketplace it cannot rank — the same rules, applied safely', () => {
    // A future Amazon import: no rail exists for it, so absence of a ranking is
    // not evidence, and the row is kept with that said plainly.
    const amazon = ROW({
      id: 'az1',
      name: 'Stainless Steel Insulated Water Bottle',
      price: 24,
      global_affiliate_url: 'https://www.amazon.in/dp/B0ABCDE?tag=alaya-21',
    });
    const report = buildCuration([amazon], []);
    expect(report.decisions[0].decision).toBe('keep');
    expect(report.decisions[0].reason).toMatch(/no ranking source for www\.amazon\.in yet/i);
  });

  it('counts by category so the owner can see the shape of the shop', () => {
    const report = buildCuration(
      [ROW({ id: 'a', category: 'Dresses' }), ROW({ id: 'b', category: 'Tops', name: 'Ribbed Knit Tee With Thumb Holes' })],
      [{ product_id: 'a', rail: 'best-sellers', rank: 1 }],
    );
    expect(report.summary.byCategory).toContainEqual({ category: 'Dresses', keep: 1, total: 1 });
  });
});

describe('the draft is a file the owner can read', () => {
  it('has a header, one line per product, and escapes commas and quotes', () => {
    const report = buildCuration(
      [ROW({ id: 'a', name: 'Dress, "satin" cut' })],
      [{ product_id: 'a', rail: 'best-sellers', rank: 1 }],
    );
    const csv = curationCsv(report);
    const [head, first] = csv.split('\n');
    expect(head.split(',')[0]).toBe('decision');
    expect(head).toContain('duplicate_of');
    expect(first).toContain('"Dress, ""satin"" cut"');
    expect(csv.trim().split('\n')).toHaveLength(2);
  });

  it('fingerprints a style without its colour or size', () => {
    expect(styleKey('Satin Slip Midi Dress Black')).toBe(styleKey('Satin Slip Midi Dress White'));
    expect(styleKey('Satin Slip Midi Dress Black')).not.toBe(styleKey('Ribbed Knit Cardigan Beige'));
  });
});

// ── the real supplier rails ─────────────────────────────────────────────────
describe('supplier rankings are read, matched and replaced', () => {
  let tmp: string;
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'curation-'));
    process.env.DATABASE_PATH = path.join(tmp, 'curation.db');
    process.env.NODE_ENV = 'test';
    const db = new Database(process.env.DATABASE_PATH);
    db.exec(`CREATE TABLE products (id TEXT PRIMARY KEY, slug TEXT, name TEXT, current_price REAL,
      currency TEXT, primary_image TEXT, gallery_images TEXT, global_affiliate_url TEXT,
      why_we_recommend TEXT, category_id TEXT, updated_at TEXT);
      CREATE TABLE supplier_signals (product_id TEXT NOT NULL, rail TEXT NOT NULL, rank INTEGER NOT NULL,
      synced_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (product_id, rail));`);
    db.close();
    jest.resetModules();
  });
  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
    delete process.env.DATABASE_PATH;
  });

  const link = (handle: string) =>
    'https://rzekl.com/g/x/?ulp=' + encodeURIComponent(`https://www.chicme.com/products/${handle}`);

  it('reads the handle out of the deeplink the row already stores', () => {
    const { handleForAffiliateUrl } = require('@/lib/supplier-rank');
    expect(handleForAffiliateUrl(link('womens-satin-dress'))).toBe('womens-satin-dress');
    expect(handleForAffiliateUrl('https://rzekl.com/g/x/?f_id=1')).toBeNull();
  });

  it('keeps only the collections that rank demand', async () => {
    const { discoverRails } = require('@/lib/supplier-rank');
    const rails = await discoverRails({
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            collections: [
              { title: 'Best Sellers', handle: 'best-sellers', products_count: 181 },
              { title: 'Best seller-Trending', handle: 'best-sellers-copy-9', products_count: 113 },
              { title: 'All Products', handle: 'all-products', products_count: 1547 },
              { title: 'Blouses', handle: 'blouses-shirts', products_count: 148 },
            ],
          }),
          { headers: { 'content-type': 'application/json' } },
        ),
    });
    expect(rails.map((r: any) => r.handle)).toEqual(['best-sellers', 'best-sellers-copy-9']);
  });

  it('stores what matched, and a second sync replaces rather than appends', async () => {
    const { syncSupplierRanks, storedSignals } = require('@/lib/supplier-rank');
    const db = new Database(process.env.DATABASE_PATH as string);
    db.prepare('INSERT INTO products (id, slug, name, global_affiliate_url) VALUES (?,?,?,?)').run(
      'p1',
      'satin-dress',
      'Satin Dress',
      link('womens-satin-dress'),
    );
    db.prepare('INSERT INTO products (id, slug, name, global_affiliate_url) VALUES (?,?,?,?)').run(
      'p2',
      'knit-top',
      'Knit Top',
      link('womens-knit-top'),
    );
    db.close();

    const fetchImpl = async (url: string) => {
      if (url.includes('/collections.json')) {
        return new Response(
          JSON.stringify({ collections: [{ title: 'Best Sellers', handle: 'best-sellers', products_count: 2 }] }),
        );
      }
      return new Response(
        JSON.stringify({
          products: [{ handle: 'womens-knit-top' }, { handle: 'womens-satin-dress' }, { handle: 'someone-else' }],
        }),
      );
    };

    const report = await syncSupplierRanks({ fetchImpl });
    expect(report.matched).toBe(2);
    expect(report.rails[0]).toMatchObject({ handle: 'best-sellers', products: 3, matched: 2 });

    const first = storedSignals();
    expect(first.find((s: any) => s.product_id === 'p2')!.rank).toBe(1);
    expect(first.find((s: any) => s.product_id === 'p1')!.rank).toBe(2);

    await syncSupplierRanks({ fetchImpl });
    expect(storedSignals()).toHaveLength(2); // replaced, not appended
  });

  it('keeps the rails that answered when one of them fails', async () => {
    const { syncSupplierRanks } = require('@/lib/supplier-rank');
    const db = new Database(process.env.DATABASE_PATH as string);
    db.prepare('INSERT INTO products (id, slug, name, global_affiliate_url) VALUES (?,?,?,?)').run(
      'p1',
      'satin-dress',
      'Satin Dress',
      link('womens-satin-dress'),
    );
    db.close();

    const fetchImpl = async (url: string) => {
      if (url.includes('/collections.json')) {
        return new Response(
          JSON.stringify({
            collections: [
              { title: 'Best Sellers', handle: 'best-sellers', products_count: 1 },
              { title: 'Trending Now', handle: 'trending-now', products_count: 1 },
            ],
          }),
        );
      }
      if (url.includes('trending-now')) return new Response('nope', { status: 503 });
      return new Response(JSON.stringify({ products: [{ handle: 'womens-satin-dress' }] }));
    };

    const report = await syncSupplierRanks({ fetchImpl });
    expect(report.matched).toBe(1);
    expect(report.rails.find((r: any) => r.handle === 'trending-now')?.error).toMatch(/503/);
  });
});

describe('the curation surface is gated and read-only', () => {
  const ROOT = path.join(__dirname, '..', '..', '..');
  const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');
  const rankRoute = read('src/app/api/admin/products/supplier-rank/route.ts');
  const curationRoute = read('src/app/api/admin/products/curation/route.ts');
  const button = read('src/components/admin/CurationButton.tsx');
  const page = read('src/app/admin/products/page.tsx');
  const schema = read('src/lib/schema.ts');

  it('both routes are gated like every /api/admin route', () => {
    for (const route of [rankRoute, curationRoute]) {
      expect(route).toContain('getAuthUser');
      expect(route).toContain("{ error: 'Unauthorized' }, { status: 401 }");
    }
  });

  it('the draft route only reads — it never publishes or deletes', () => {
    expect(curationRoute).not.toMatch(/UPDATE products|DELETE FROM products|INSERT INTO products/);
    expect(curationRoute).toContain('curationCsv');
  });

  it('the sync writes only the signals table', () => {
    expect(rankRoute).not.toMatch(/status\s*=|published_at/);
    expect(schema).toContain('CREATE TABLE IF NOT EXISTS supplier_signals');
  });

  it('the button is on Admin → Products and downloads the draft', () => {
    expect(page).toContain('<CurationButton />');
    expect(button).toContain('alaya-curation-');
    expect(button).toContain("download");
  });
});
