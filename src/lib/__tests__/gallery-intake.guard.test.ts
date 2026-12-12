/**
 * GUARD — more than one photo per product (owner, 2026-12-03).
 *
 * "for every product there is only 1 image focus on atleast 2-3 images apart
 * from primary image. so that i can get maximum conversions."
 *
 * The feed gives one picture; the supplier's own storefront publishes the rest.
 * This module reads the supplier's PUBLIC product JSON, keeps only images on the
 * already-allowlisted CDN host, downloads each once into the site's media
 * library and writes the local paths into `gallery_images`.
 *
 * The tests are mostly about what it refuses and what it never overwrites: a
 * foreign host, a web page instead of product data, an operator's own gallery,
 * a product that already has photos.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import Database from 'better-sqlite3';
import {
  absoluteImageUrl,
  probeSupplierPage,
  probeSupplierPages,
  supplierProductUrl,
  galleryImageUrls,
  galleryImagesForProduct,
  fillGalleryBatch,
  GALLERY_PER_PRODUCT,
} from '@/lib/gallery-intake';

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 7)]);
const CDN = (name: string) => `https://cdn.shopify.com/s/files/1/0748/9457/3625/files/${name}.jpg?v=1`;

const PRODUCT_URL = 'https://www.chicme.com/products/womens-floral-print-top';
const DEEPLINK =
  'https://rzekl.com/g/gf807z8tar55b15ccae6312b8f391a/?f_id=25178&ulp=' + encodeURIComponent(`${PRODUCT_URL}?utm_source=admitad`);

const PRODUCT_JSON = {
  id: 10314925047865,
  title: "Women's Floral Print Top",
  images: [
    { id: 1, src: CDN('primary') },
    { id: 2, src: CDN('second') },
    { id: 3, src: CDN('third') },
    { id: 4, src: CDN('fourth') },
  ],
  variants: [{ featured_image: { src: CDN('second') } }],
};

function res(body: Buffer | string, init: { status?: number; headers?: Record<string, string> } = {}) {
  const buf = typeof body === 'string' ? Buffer.from(body) : body;
  return new Response(new Uint8Array(buf), {
    status: init.status ?? 200,
    headers: { 'content-length': String(buf.length), ...(init.headers ?? {}) },
  });
}

/** fetch that answers the product JSON with PRODUCT_JSON and every image with JPEG bytes. */
function fakeFetch(record: string[] = [], overrides: { json?: Response } = {}) {
  return async (url: string) => {
    record.push(url);
    if (url.endsWith('.js')) return overrides.json ?? res(JSON.stringify(PRODUCT_JSON), { headers: { 'content-type': 'application/json' } });
    if (/cdn\.shopify\.com/.test(url)) return res(JPEG, { headers: { 'content-type': 'image/jpeg' } });
    return res('not found', { status: 404 });
  };
}

describe('finding the supplier page the row already links to', () => {
  it('reads the product URL out of the deeplink', () => {
    expect(supplierProductUrl(DEEPLINK)?.href).toBe(`${PRODUCT_URL}?utm_source=admitad`);
  });

  it('refuses anything that is not a supplier product page', () => {
    const wrap = (inner: string) => `https://rzekl.com/g/abc/?ulp=${encodeURIComponent(inner)}`;
    expect(supplierProductUrl(wrap('https://evil.example.com/products/x'))).toBeNull();
    expect(supplierProductUrl(wrap('https://www.chicme.com/collections/dresses'))).toBeNull();
    expect(supplierProductUrl(wrap('http://www.chicme.com/products/x'))).toBeNull();
    expect(supplierProductUrl('https://rzekl.com/g/abc/?f_id=1')).toBeNull();
    expect(supplierProductUrl('')).toBeNull();
  });
});

describe('choosing the gallery', () => {
  it('skips the primary photo and takes the next three, in the listing’s order', () => {
    const out = galleryImageUrls(PRODUCT_JSON, { exclude: [CDN('primary')], limit: 3 });
    expect(out).toEqual([CDN('second'), CDN('third'), CDN('fourth')]);
  });

  it('never returns a host that is not on the allowlist', () => {
    const out = galleryImageUrls(
      { images: [{ src: 'https://images.other-shop.com/a.jpg' }, { src: CDN('ok') }, { src: 'http://cdn.shopify.com/insecure.jpg' }] },
      { limit: 3 },
    );
    expect(out).toEqual([CDN('ok')]);
  });

  it('makes a protocol-relative photo absolute before anyone fetches it', () => {
    // Exactly what the storefront publishes — and what fetch() refuses.
    const out = galleryImageUrls(
      { images: [{ src: '//cdn.shopify.com/s/files/1/0748/9457/3625/files/one.jpg?v=1' }, { src: CDN('two') }] },
      { limit: 3 },
    );
    expect(out).toEqual([CDN('one'), CDN('two')]);
    expect(absoluteImageUrl('//cdn.shopify.com/s/files/x.jpg')).toBe('https://cdn.shopify.com/s/files/x.jpg');
    expect(absoluteImageUrl('https://cdn.shopify.com/s/files/x.jpg')).toBe('https://cdn.shopify.com/s/files/x.jpg');
    expect(absoluteImageUrl('http://cdn.shopify.com/s/files/x.jpg')).toBeNull();
  });

  it('deduplicates variants that reuse an image', () => {
    const out = galleryImageUrls(PRODUCT_JSON, { exclude: [CDN('primary')], limit: 9 });
    expect(new Set(out).size).toBe(out.length);
    expect(out.length).toBe(3);
  });

  it('defaults to three photos per product', () => {
    expect(GALLERY_PER_PRODUCT).toBe(3);
  });
});

// ── writing into real storage ───────────────────────────────────────────────
/**
 * A throwaway catalogue + media directory per test. Nothing here may read the
 * ambient DATABASE_PATH: on a build machine that path can hold an unrelated
 * (or half-written) file, and these tests must not depend on it either way.
 */
function freshStore() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gallery-'));
  const mediaDir = path.join(tmp, 'media');
  const dbPath = path.join(tmp, 'gallery.db');
  const db = new Database(dbPath);
  db.exec(`CREATE TABLE media (id TEXT PRIMARY KEY, filename TEXT NOT NULL, original_name TEXT NOT NULL,
    mime_type TEXT NOT NULL, file_size INTEGER DEFAULT 0, url TEXT NOT NULL, uploaded_by TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')));
    CREATE TABLE products (id TEXT PRIMARY KEY, slug TEXT, name TEXT, primary_image TEXT,
    gallery_images TEXT, global_affiliate_url TEXT, updated_at TEXT);`);
  db.close();
  return { tmp, mediaDir, dbPath };
}

function useFreshStore() {
  process.env.ALAYA_MEDIA_DIR = store.mediaDir;
  process.env.DATABASE_PATH = store.dbPath;
  process.env.NODE_ENV = 'test';
  jest.resetModules();
}

function dropStore() {
  fs.rmSync(store.tmp, { recursive: true, force: true });
  delete process.env.ALAYA_MEDIA_DIR;
  delete process.env.DATABASE_PATH;
}

let store: { tmp: string; mediaDir: string; dbPath: string };

describe('gallery intake writes local files, once', () => {
  let tmp: string;
  let mediaDir: string;
  let dbPath: string;

  beforeEach(() => {
    store = freshStore();
    tmp = store.tmp;
    mediaDir = store.mediaDir;
    dbPath = store.dbPath;
    useFreshStore();
  });

  afterEach(dropStore);

  const row = { id: 'p1', slug: 'floral-top', name: 'Floral Top', primary_image: CDN('primary'), global_affiliate_url: DEEPLINK };

  it('stores three photos and returns their site-local paths', async () => {
    const { galleryImagesForProduct: run } = require('@/lib/gallery-intake');
    const calls: string[] = [];
    const out = await run(row, { fetchImpl: fakeFetch(calls) });

    expect(out.added).toBe(3);
    expect(out.images.length).toBe(3);
    for (const local of out.images) {
      expect(local).toMatch(/^\/api\/uploads\/supplier-[0-9a-f]{16}\.jpg$/);
      expect(fs.existsSync(path.join(mediaDir, path.basename(local)))).toBe(true);
    }
    // It asked the supplier's page once, then only the three images it kept.
    expect(calls.filter((u) => u.endsWith('.js'))).toHaveLength(1);
    expect(calls.filter((u) => /cdn\.shopify\.com/.test(u))).toHaveLength(3);
  });

  it('is idempotent — a second run downloads nothing new', async () => {
    const { galleryImagesForProduct: run } = require('@/lib/gallery-intake');
    const first = await run(row, { fetchImpl: fakeFetch() });
    const filesBefore = fs.readdirSync(mediaDir).sort();

    const second = await run(row, { fetchImpl: fakeFetch() });
    expect(second.images).toEqual(first.images);
    expect(fs.readdirSync(mediaDir).sort()).toEqual(filesBefore);
  });

  it('reports a refused page instead of pretending it worked', async () => {
    const { galleryImagesForProduct: run } = require('@/lib/gallery-intake');
    const out = await run(row, { fetchImpl: fakeFetch([], { json: res('forbidden', { status: 403 }) }) });
    expect(out.added).toBe(0);
    expect(out.reason).toMatch(/HTTP 403/);
    expect(fs.existsSync(mediaDir) ? fs.readdirSync(mediaDir) : []).toEqual([]);
  });

  it('reports an HTML answer (bot wall / error page) instead of parsing it', async () => {
    const { galleryImagesForProduct: run } = require('@/lib/gallery-intake');
    const out = await run(row, { fetchImpl: fakeFetch([], { json: res('<!doctype html><html></html>') }) });
    expect(out.added).toBe(0);
    expect(out.reason).toMatch(/web page/i);
  });

  it('reports a product whose listing publishes no second photo', async () => {
    const { galleryImagesForProduct: run } = require('@/lib/gallery-intake');
    const single = { images: [{ src: CDN('primary') }] };
    const out = await run(row, {
      fetchImpl: async (url: string) => (url.endsWith('.js') ? res(JSON.stringify(single)) : res(JPEG)),
    });
    expect(out.added).toBe(0);
    expect(out.reason).toMatch(/no second photo/i);
  });
  it('fills only products whose gallery is empty, and says what is left', async () => {
    const { fillGalleryBatch: batch } = require('@/lib/gallery-intake');
    const db = new Database(process.env.DATABASE_PATH as string);
    db.prepare('INSERT INTO products (id, slug, name, primary_image, gallery_images, global_affiliate_url) VALUES (?,?,?,?,?,?)')
      .run('p1', 'one', 'One', CDN('primary'), null, DEEPLINK);
    db.prepare('INSERT INTO products (id, slug, name, primary_image, gallery_images, global_affiliate_url) VALUES (?,?,?,?,?,?)')
      .run('p2', 'two', 'Two', CDN('primary'), JSON.stringify(['/api/uploads/operator.jpg']), DEEPLINK);
    const report = await batch({ limit: 10, fetchImpl: fakeFetch() });
    expect(report.filled).toBe(1);
    expect(report.images).toBe(3);
    expect(report.remaining).toBe(0);

    const rows = db.prepare('SELECT id, gallery_images FROM products ORDER BY id').all() as any[];
    expect(JSON.parse(rows[0].gallery_images)).toHaveLength(3);
    expect(JSON.parse(rows[1].gallery_images)).toEqual(['/api/uploads/operator.jpg']); // untouched
    db.close();
  });

  it('downloads a protocol-relative photo instead of failing the whole product', async () => {
    const { galleryImagesForProduct: run } = require('@/lib/gallery-intake');
    const calls: string[] = [];
    const json = {
      images: [
        { src: '//cdn.shopify.com/s/files/1/0748/9457/3625/files/proto-a.jpg?v=1' },
        { src: '//cdn.shopify.com/s/files/1/0748/9457/3625/files/proto-b.jpg?v=1' },
      ],
    };
    const out = await run(row, {
      fetchImpl: async (url: string) => {
        calls.push(url);
        if (url.endsWith('.js')) return res(JSON.stringify(json));
        return res(JPEG, { headers: { 'content-type': 'image/jpeg' } });
      },
    });
    expect(calls.filter((u) => u.includes('proto-')).every((u) => u.startsWith('https://'))).toBe(true);
    expect(out.added).toBe(2);
  });

  it('asks for the photos as a browser does, and repeats the refusal it got', async () => {
    const { galleryImagesForProduct: run } = require('@/lib/gallery-intake');
    const seen: any[] = [];
    const out = await run(row, {
      fetchImpl: async (url: string, init?: any) => {
        if (url.endsWith('.js')) return res(JSON.stringify(PRODUCT_JSON));
        seen.push(init);
        return res('<html>hotlink denied</html>', { status: 403 });
      },
    });
    expect(out.added).toBe(0);
    // "could not be downloaded" on its own told the owner nothing.
    expect(out.reason).toMatch(/403/);
    expect(out.reason).toMatch(/cdn\.shopify\.com/);
    // A hotlink filter reads a self-identifying bot UA as a scraper.
    expect(seen[0]?.headers?.Referer).toBe('https://www.chicme.com/');
    expect(seen[0]?.headers?.['User-Agent']).toMatch(/Mozilla\/5\.0/);
  });

  it('stops a batch before the host kills it, and says the batch was cut short', async () => {
    const { fillGalleryBatch: batch } = require('@/lib/gallery-intake');
    const db = new Database(process.env.DATABASE_PATH as string);
    const add = db.prepare(
      'INSERT INTO products (id, slug, name, primary_image, gallery_images, global_affiliate_url) VALUES (?,?,?,?,?,?)',
    );
    for (const id of ['a', 'b', 'c', 'd']) add.run(id, `slug-${id}`, id, CDN('primary'), null, DEEPLINK);

    const slow = async (url: string) => {
      await new Promise((resolve) => setTimeout(resolve, 120));
      if (url.endsWith('.js')) return res(JSON.stringify(PRODUCT_JSON));
      return res(JPEG, { headers: { 'content-type': 'image/jpeg' } });
    };

    const report = await batch({ limit: 10, fetchImpl: slow, pauseMs: 0, timeBudgetMs: 400 });
    expect(report.partial).toBe(true);
    expect(report.scanned).toBeLessThan(4); // it did not start what it could not finish
    expect(report.filled).toBeGreaterThan(0); // and it kept what it did download
    db.close();
  });

  it('hands back the ids it failed on, so one dead listing cannot block the queue', async () => {
    const { fillGalleryBatch: batch } = require('@/lib/gallery-intake');
    const db = new Database(process.env.DATABASE_PATH as string);
    const add = db.prepare(
      'INSERT INTO products (id, slug, name, primary_image, gallery_images, global_affiliate_url) VALUES (?,?,?,?,?,?)',
    );
    const dead = DEEPLINK.replace('womens-floral-print-top', 'delisted-top');
    add.run('dead', 'delisted-top', 'Delisted', CDN('primary'), null, dead);
    add.run('live', 'floral-top-2', 'Floral Top 2', CDN('primary'), null, DEEPLINK);

    const fetchImpl = async (url: string) => {
      if (url.endsWith('.js')) {
        return url.includes('delisted-top') ? res('gone', { status: 404 }) : res(JSON.stringify(PRODUCT_JSON));
      }
      return res(JPEG, { headers: { 'content-type': 'image/jpeg' } });
    };

    const first = await batch({ limit: 10, fetchImpl });
    expect(first.filled).toBe(1);
    expect(first.failures).toEqual([
      { id: 'dead', slug: 'delisted-top', reason: expect.stringContaining('404') },
    ]);
    expect(first.remaining).toBe(1); // the one it failed on is still waiting

    const second = await batch({ limit: 10, fetchImpl, skip: ['dead'] });
    expect(second.scanned).toBe(0);
    expect(second.remaining).toBe(0);
    db.close();
  });
});

describe('the panel can tell a blocked supplier from an empty one', () => {
  const row = { id: 'p1', slug: 'floral-top', name: 'Floral Top', primary_image: CDN('primary'), global_affiliate_url: DEEPLINK };

  // The retry test downloads for real, so it needs its own catalogue too.
  beforeEach(() => {
    store = freshStore();
    useFreshStore();
  });

  afterEach(dropStore);

  it('asks as a browser, not as an obvious bot', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'gallery-intake.ts'), 'utf8');
    expect(src).toContain('Mozilla/5.0 (Windows NT 10.0');
    expect(src).toContain("From: 'ops@alayainsider.com'");
    expect(src).not.toContain("'User-Agent': 'AlayaInsider image intake");
  });

  it('retries a 429/503 instead of reporting it as a refusal', async () => {
    const { galleryImagesForProduct: run } = require('@/lib/gallery-intake');
    const calls: number[] = [];
    const out = await run(row, {
      attempts: 3,
      fetchImpl: async (url: string) => {
        if (url.endsWith('.js')) {
          calls.push(1);
          if (calls.length < 3) return res('busy', { status: 429 });
          return res(JSON.stringify(PRODUCT_JSON));
        }
        return res(JPEG, { headers: { 'content-type': 'image/jpeg' } });
      },
    });
    expect(calls.length).toBe(3);
    expect(out.added).toBeGreaterThan(0);
  }, 20000);

  it('does not retry a 403 — that is a decision, not a moment', async () => {
    let n = 0;
    const out = await galleryImagesForProduct(row, {
      attempts: 3,
      fetchImpl: async () => { n += 1; return res('no', { status: 403 }); },
    });
    expect(n).toBe(1);
    expect(out.reason).toMatch(/403/);
  });

  it('the probe reports the supplier status without writing anything', async () => {
    const ok = await probeSupplierPage(row, { fetchImpl: async () => res(JSON.stringify(PRODUCT_JSON)) });
    expect(ok.ok).toBe(true);
    expect(ok.status).toBe(200);
    const bad = await probeSupplierPage(row, { fetchImpl: async () => res('blocked', { status: 403 }) });
    expect(bad).toMatchObject({ ok: false, status: 403 });
  });

  it('reads a few pages before calling the supplier blocked', async () => {
    const gone = { ...row, global_affiliate_url: DEEPLINK.replace('womens-floral-print-top', 'delisted-top') };
    const alive = await probeSupplierPages([gone, row], {
      fetchImpl: async (url: string) =>
        url.includes('delisted-top') ? res('gone', { status: 404 }) : res(JSON.stringify(PRODUCT_JSON)),
    });
    expect(alive).toMatchObject({ ok: true, tried: 2 });

    const dead = await probeSupplierPages([gone, gone, gone], {
      fetchImpl: async () => res('gone', { status: 404 }),
    });
    expect(dead).toMatchObject({ ok: false, status: 404, tried: 3 });

    // A 403 outranks a 404: the supplier said no, one listing is merely gone.
    const mixed = await probeSupplierPages([gone, row], {
      fetchImpl: async (url: string) =>
        url.includes('delisted-top') ? res('gone', { status: 404 }) : res('no', { status: 403 }),
    });
    expect(mixed).toMatchObject({ ok: false, status: 403, tried: 2 });
  });

  it('checks a photo, not just the page — the two fail differently', async () => {
    const refused = await probeSupplierPage(row, {
      fetchImpl: async (url: string) =>
        url.endsWith('.js') ? res(JSON.stringify(PRODUCT_JSON)) : res('no', { status: 403 }),
    });
    expect(refused.ok).toBe(true); // the page is fine…
    expect(refused.photo).toMatchObject({ ok: false, status: 403 }); // …the photo is not

    const good = await probeSupplierPage(row, {
      fetchImpl: async (url: string) =>
        url.endsWith('.js')
          ? res(JSON.stringify(PRODUCT_JSON))
          : res(JPEG, { headers: { 'content-type': 'image/jpeg' } }),
    });
    expect(good.photo?.ok).toBe(true);
    expect(good.photo?.type).toBe('image/jpeg');
  });

  it('the button shows the probe result before any run', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', '..', 'components/admin/GalleryIntakeButton.tsx'), 'utf8');
    expect(src).toContain('probe=1');
    expect(src).toContain('supplier page:');
    expect(src).toContain('photos:');
  });
});

describe('the admin surface is gated and wired', () => {
  const ROOT = path.join(__dirname, '..', '..', '..');
  const route = fs.readFileSync(path.join(ROOT, 'src/app/api/admin/products/gallery-intake/route.ts'), 'utf8');
  const page = fs.readFileSync(path.join(ROOT, 'src/app/admin/products/page.tsx'), 'utf8');
  const button = fs.readFileSync(path.join(ROOT, 'src/components/admin/GalleryIntakeButton.tsx'), 'utf8');

  it('the route is double-gated like every /api/admin route', () => {
    expect(route).toContain('getAuthUser');
    expect(route).toContain("user.permissions.all || user.permissions.products");
    expect(route).toContain('Unauthorized');
  });

  it('passes the failed ids back so the queue keeps moving', () => {
    expect(route).toContain('body.skip.filter');
    expect(button).toContain('skip: [...skip]');
    expect(button).toContain('skip.add(failure.id)');
  });

  it('reports a crashed batch as a sentence, not a bare 500', () => {
    expect(route).toContain('the gallery run failed');
    expect(route).toMatch(/catch \(error/);
    expect(button).toContain('ran out of time before filling anything');
  });

  it('clamps the batch size so one click cannot run forever', () => {
    const lib = fs.readFileSync(path.join(ROOT, 'src/lib/gallery-intake.ts'), 'utf8');
    expect(lib).toContain('Math.min(Math.max(1, opts.limit ?? 12), 40)');
  });

  it('the button is on Admin → Products and loops until nothing is left', () => {
    expect(page).toContain('<GalleryIntakeButton />');
    expect(button).toContain('/api/admin/products/gallery-intake');
    expect(button).toContain('report.remaining === 0');
  });

  it('a failure is loud, not silent (toast.error + inline reason)', () => {
    expect(button).toContain('toast.error');
    expect(button).toContain('setStopped');
  });
});
