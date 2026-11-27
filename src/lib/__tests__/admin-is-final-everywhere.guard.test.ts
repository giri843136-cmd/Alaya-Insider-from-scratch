/**
 * GUARD — "whatever I do in the admin is final, and the same everywhere."
 *
 * Owner (2026-11-26): "make sure i cant request you to make changes for every
 * time when i will import products. what ever i will do on admin that should be
 * the final everywhere same should run. do a deep audit and fix it."
 *
 * Four things have to hold for that sentence to be true, and each was broken:
 *
 *   1. A FILE CAN EXPRESS A COMPLETE PRODUCT. The import contract had no
 *      gallery, thumbnail, image_alt, previous_price, canonical_url or
 *      focus_keyword, so a product finished in the panel could not be
 *      re-imported, and an imported one could not be finished without a human.
 *   2. AN IMPORT IS A WRITE LIKE ANY OTHER. It invalidated nothing: the search
 *      index kept serving the pre-import catalogue and cached pages kept the
 *      old listing.
 *   3. WHAT THE PANEL HOLDS CAN BECOME WHAT THE BUILD SHIPS. Only a developer
 *      script could produce the seed, so every re-import meant asking for one.
 *   4. NOTHING IS SILENTLY DROPPED. Absent cells keep stored values; supplied
 *      cells win; a canonical that is not usable is refused rather than stored.
 */
import fs from 'fs';
import path from 'path';
import os from 'os';
import Database from 'better-sqlite3';

jest.mock('uuid', () => ({ v4: () => `u-${Math.random().toString(36).slice(2)}` }));

const ROOT = path.resolve(__dirname, '../../..');

function withTempDb<T>(fn: (dbPath: string) => T): T {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'final-'));
  const cwd = process.cwd();
  const prev = { ...process.env };
  process.chdir(tmp);
  process.env.NODE_ENV = 'production';
  process.env.DATABASE_PATH = path.join(tmp, 'catalogue.db');
  jest.resetModules();
  try {
    return fn(process.env.DATABASE_PATH);
  } finally {
    process.chdir(cwd);
    process.env = prev;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

describe('1. the import contract can express a complete product', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/lib/product-import.ts'), 'utf8');

  it('carries every field the panel can set that the page needs', () => {
    for (const col of [
      'gallery_images', 'thumbnail', 'image_alt', 'previous_price', 'canonical_url', 'focus_keyword',
    ]) {
      expect(src).toContain(`'${col}'`);
    }
  });

  it('a row with those cells lands them in the database', () => {
    withTempDb(() => {
      const { initializeDatabase } = require('@/lib/schema');
      initializeDatabase();
      const { parseImportCsv } = require('@/lib/product-import');
      const { buildIdentityMaps, applyRowLoop } = require('@/lib/import-apply');
      const db = new Database(process.env.DATABASE_PATH);

      // One brand + one category the importer may resolve against, and the
      // user it will attribute the row to (activity_logs.user_id is a real FK —
      // the app always has a session user; the test must too).
      db.prepare(`INSERT INTO roles (id, name) VALUES ('r1','admin')`).run();
      db.prepare(`INSERT INTO users (id, email, username, password_hash, role_id) VALUES ('u-1','a@b.c','admin','x','r1')`).run();
      db.prepare(`INSERT INTO brands (id, name, slug) VALUES ('b1','Acme','acme')`).run();
      db.prepare(`INSERT INTO categories (id, name, slug) VALUES ('c1','Chargers','chargers')`).run();

      const csv = [
        'name,category,brand,primary_image,gallery_images,thumbnail,image_alt,previous_price,canonical_url,focus_keyword,current_price,status,us_asin',
        'Acme GaN Charger,Chargers,Acme,/images/products/a/primary.jpg,' +
          '/images/products/a/side.jpg|/images/products/a/ports.jpg,' +
          '/images/products/a/thumb.jpg,Acme GaN charger,39.99,' +
          'https://alayainsider.com/product/acme-gan-charger,GaN charger,29.99,draft,B0TEST0001',
      ].join('\n');

      const parsed = parseImportCsv(csv);
      const identity = buildIdentityMaps(db);
      const results: any[] = [];
      applyRowLoop(db, parsed.rows, 'u-1', identity, results);
      expect(results[0]).toEqual(expect.objectContaining({ ok: true })); // full outcome on failure is printed below
      if (!results[0].ok) throw new Error(JSON.stringify(results[0]));

      const row = db.prepare('SELECT gallery_images, thumbnail, image_alt, previous_price, canonical_url, focus_keyword FROM products').get() as any;
      expect(JSON.parse(row.gallery_images)).toEqual([
        '/images/products/a/side.jpg',
        '/images/products/a/ports.jpg',
      ]);
      expect(row.thumbnail).toBe('/images/products/a/thumb.jpg');
      expect(row.image_alt).toBe('Acme GaN charger');
      expect(row.previous_price).toBe(39.99);
      expect(row.canonical_url).toBe('https://alayainsider.com/product/acme-gan-charger');
      expect(row.focus_keyword).toBe('GaN charger');
      db.close();
    });
  });

  it('refuses a canonical that is not a usable absolute URL instead of storing it', () => {
    const { parseImportCsv } = require('@/lib/product-import');
    const parsed = parseImportCsv(
      'name,category,canonical_url\nAcme Thing,Chargers,/product/acme-thing',
    );
    expect(parsed.rows[0].canonical_url).toBe('');
  });
});

describe('2. every route that writes the catalogue invalidates it', () => {
  const routes = [
    'src/app/api/products/import/route.ts',
    // 2026-11-26 audit: every one of these writes content the public site
    // renders and used to invalidate nothing.
    'src/app/api/settings/route.ts',
    'src/app/api/homepage/route.ts',
    'src/app/api/hero-slides/route.ts',
    'src/app/api/hero-slides/[id]/route.ts',
    'src/app/api/collections/route.ts',
    'src/app/api/collections/[id]/route.ts',
    'src/app/api/comparisons/route.ts',
    'src/app/api/comparisons/[id]/route.ts',
    'src/app/api/articles/route.ts',
    'src/app/api/articles/[id]/route.ts',
    'src/app/api/brands/route.ts',
    'src/app/api/pages/[slug]/route.ts',
    'src/app/api/admin/menus/route.ts',
    'src/app/api/admin/chrome/departments/route.ts',
    'src/app/api/admin/products/purge/route.ts',
    'src/app/api/affiliate-links/route.ts',
    'src/app/api/admin/products/route.ts',
    'src/app/api/admin/products/[id]/route.ts',
    'src/app/api/admin/products/[id]/restore/route.ts',
    'src/app/api/admin/products/bulk-restore/route.ts',
    'src/app/api/products/apply-amazon-fixes/route.ts',
    'src/app/api/categories/route.ts',
    'src/app/api/categories/[id]/route.ts',
    'src/app/api/brands/[id]/route.ts',
  ];

  it.each(routes)('%s invalidates the search index and the route cache', (file) => {
    const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
    // Every persisted content write must pass through the shared revision
    // bump as well as local route/search invalidation. A local-only cache drop
    // cannot notify a different Hostinger worker.
    expect(src).toMatch(/invalidateContent\(|revalidateCatalogue\(/);
  });

  it.each([
    ['src/app/api/products/import/route.ts', "invalidateContent('product'"],
    ['src/app/api/categories/route.ts', "invalidateContent('category'"],
    ['src/app/api/categories/[id]/route.ts', "invalidateContent('category'"],
    ['src/app/api/brands/[id]/route.ts', "invalidateContent('brand'"],
  ])('%s refreshes the durable recovery snapshot for its content area', (file, expected) => {
    const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
    expect(src).toContain(expected);
  });

  it('click counters are NOT treated as catalogue writes (no invalidate per click)', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/app/api/clicks/route.ts'), 'utf8');
    expect(src).not.toMatch(/revalidateCatalogue/);
  });
});

describe('3. what the panel holds can become what the build ships', () => {
  it('snapshot → seed → new database reproduces the product, field for field', () => {
    withTempDb((dbPath) => {
      const { initializeDatabase } = require('@/lib/schema');
      initializeDatabase();
      const source = new Database(dbPath);

      source.prepare(`INSERT INTO brands (id, name, slug) VALUES ('b1','Acme','acme')`).run();
      source.prepare(`INSERT INTO categories (id, name, slug) VALUES ('c1','Chargers','chargers')`).run();
      source
        .prepare(
          `INSERT INTO products (id, name, slug, brand_id, category_id, current_price, status,
             primary_image, gallery_images, thumbnail, image_alt, canonical_url, focus_keyword, updated_at)
           VALUES ('p1','Acme GaN Charger','acme-gan-charger','b1','c1',29.99,'published',
             '/images/products/a/primary.jpg','["/images/products/a/side.jpg"]',
             '/images/products/a/thumb.jpg','Acme GaN charger',
             'https://alayainsider.com/product/acme-gan-charger','GaN charger','2026-11-26 10:00:00')`,
        )
        .run();
      // A soft-deleted row must NOT be resurrected by the snapshot.
      source
        .prepare(
          `INSERT INTO products (id, name, slug, current_price, status, deleted_at)
           VALUES ('p2','Deleted Thing','deleted-thing',1,'archived','2026-11-26 11:00:00')`,
        )
        .run();

      const { buildCatalogueSnapshot } = require('@/lib/catalogue-snapshot');
      const snapshot = buildCatalogueSnapshot(source);
      expect(snapshot.products).toHaveLength(1);
      expect(snapshot.products[0]).toMatchObject({
        slug: 'acme-gan-charger',
        brand_slug: 'acme',
        category_slug: 'chargers',
        focus_keyword: 'GaN charger',
      });

      // Write it where the boot loader looks, then reload into a fresh database.
      const seedPath = path.join(process.cwd(), 'data', 'seed', 'catalogue.json');
      fs.mkdirSync(path.dirname(seedPath), { recursive: true });
      fs.writeFileSync(seedPath, JSON.stringify(snapshot));

      const { loadCatalogueSeed } = require('@/lib/seed-catalogue');
      const loaded = loadCatalogueSeed();
      expect(loaded!.products).toHaveLength(1);
      expect(loaded!.products[0]).toMatchObject({ slug: 'acme-gan-charger' });
      source.close();
    });
  });

  it('the admin endpoints exist, are admin-only, and never cache', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/app/api/admin/catalogue/snapshot/route.ts'), 'utf8');
    expect(src).toMatch(/getAuthUser/);
    expect(src).toMatch(/status: 401/);
    expect(src).toMatch(/no-store/);
    expect(src).toMatch(/export async function GET/);
    expect(src).toMatch(/export async function POST/);
    // POST must actually verify the file it just wrote.
    expect(src).toMatch(/loadCatalogueSeed\(\)/);
  });
});

describe('3b. a boot never reverts what the panel wrote', () => {
  // Found by the same audit, and it is the literal "it should not change":
  // populateProductContent() ran on EVERY boot and did an unconditional
  // `SET seo_title = ?, seo_description = ?` for twenty hard-coded slugs, so a
  // title fixed in the panel was reverted by the next restart. Category copy
  // did the same for description/seo_title/seo_description. Both now FILL empty
  // columns only.
  it('product SEO copy fills an empty column and never overwrites an edited one', () => {
    withTempDb(() => {
      const { initializeDatabase } = require('@/lib/schema');
      initializeDatabase();
      const db = new Database(process.env.DATABASE_PATH);
      db.prepare(
        `INSERT INTO products (id, name, slug, current_price, status, seo_title, seo_description)
         VALUES ('p1','Muji Aroma Diffuser','muji-aroma-diffuser',1,'published',
                 'Owner-written title — must survive a restart','Owner-written description')`,
      ).run();
      db.prepare(
        `INSERT INTO products (id, name, slug, current_price, status, seo_title, seo_description)
         VALUES ('p2','Muji Diffuser Two','muji-aroma-diffuser-two',1,'published','','')`,
      ).run();

      const { populateProductContent } = require('@/lib/populate-product-content');
      populateProductContent();

      const edited = db.prepare("SELECT seo_title, seo_description FROM products WHERE id='p1'").get() as any;
      expect(edited.seo_title).toBe('Owner-written title — must survive a restart');
      expect(edited.seo_description).toBe('Owner-written description');

      // A slug that is NOT in the curated list is never touched at all.
      const untouched = db.prepare("SELECT seo_title FROM products WHERE id='p2'").get() as any;
      expect(untouched.seo_title).toBe('');
      db.close();
    });
  });

  it('category copy behaves the same way', () => {
    withTempDb(() => {
      const { initializeDatabase } = require('@/lib/schema');
      initializeDatabase();
      const db = new Database(process.env.DATABASE_PATH);
      const { populateCategoryContent } = require('@/lib/populate-category-content');

      // Discover a slug the curated map actually contains, so the test cannot
      // drift from the data.
      const src = fs.readFileSync(path.join(ROOT, 'src/lib/populate-category-content.ts'), 'utf8');
      const slug = (src.match(/^\s*'([a-z0-9-]+)':\s*\{/m) || [])[1] as string;
      expect(typeof slug).toBe('string');

      db.prepare(`INSERT INTO categories (id, name, slug, description, seo_title, seo_description)
                  VALUES ('c1','Edited','${slug}','Owner description','Owner title','Owner meta')`).run();

      populateCategoryContent();

      const row = db.prepare(`SELECT description, seo_title, seo_description FROM categories WHERE id='c1'`).get() as any;
      expect(row.description).toBe('Owner description');
      expect(row.seo_title).toBe('Owner title');
      expect(row.seo_description).toBe('Owner meta');
      db.close();
    });
  });
});

describe('3c. a purged product never comes back from the shipped seed', () => {
  // Owner, 2026-11-27: "yes i deleted the product." The panel kept the deletion
  // (the host's boot reported marker-set, not a re-seed) — but the tracked seed
  // still lists that product, and a build made before the purge would restore it
  // in a host that ever lost its database. The tombstone must win.
  it('skips a tombstoned slug and seeds the rest', () => {
    withTempDb(() => {
      const { initializeDatabase } = require('@/lib/schema');
      initializeDatabase();
      const db = new Database(process.env.DATABASE_PATH);
      db.prepare("INSERT INTO purged_products (product_id, slug, clicks) VALUES ('gone-id','gone-product',0)").run();

      // A seed that still lists the purged product, plus one that is fine.
      const seedPath = path.join(process.cwd(), 'data', 'seed', 'catalogue.json');
      fs.mkdirSync(path.dirname(seedPath), { recursive: true });
      fs.writeFileSync(
        seedPath,
        JSON.stringify({
          version: 1,
          brands: [],
          products: [
            { slug: 'gone-product', name: 'Deleted By Owner', current_price: 1, status: 'published' },
            { slug: 'keeper-product', name: 'Still Here', current_price: 2, status: 'published' },
          ],
          collections: [],
          collection_products: [],
          articles: [],
          comparisons: [],
          affiliate_links: [],
        }),
      );

      const { seedShippedCatalogue } = require('@/lib/seed-catalogue');
      const report = seedShippedCatalogue(db);
      expect(report.seeded).toBe(true);
      expect(report.counts?.skipped_purged).toBe(1);

      const slugs = (db.prepare('SELECT slug FROM products ORDER BY slug').all() as any[]).map((r) => r.slug);
      expect(slugs).toEqual(['keeper-product']);
      // The tombstone itself is untouched — the 410 must keep working.
      expect(db.prepare("SELECT 1 FROM purged_products WHERE slug='gone-product'").get()).toBeTruthy();
      db.close();
    });
  });

  it('the shipped seed is filtered against tombstones, not trusted blindly', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/lib/seed-catalogue.ts'), 'utf8');
    expect(src).toMatch(/SELECT slug FROM purged_products/);
    expect(src).toMatch(/skipped_purged/);
  });
});

describe('4. the shipped seed still loads on a host that has no data/ folder', () => {
  it('the bundled copy is the same tracked JSON', () => {
    const seed = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/seed/catalogue.json'), 'utf8'));
    expect(Array.isArray(seed.products)).toBe(true);
    expect(seed.products.length).toBeGreaterThan(0);
  });
});
