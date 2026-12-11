/**
 * GUARD — retiring the demo products must be exact and must tell the truth about
 * what it would cost.
 *
 * Owner (2026-12-11): "delete that 20 products". The dangerous version of this
 * feature deletes "rows that look like demos". This one deletes only rows whose
 * slug is on a fixed, named list AND which carry no real sourcing — and it
 * reports, before anything happens, that these are the only illustrated products
 * and that the collections lose every member.
 */
import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { DEMO_PRODUCT_SLUGS, previewDemoRetirement } from '@/lib/demo-products';

function makeDb() {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE products (
      id TEXT PRIMARY KEY, slug TEXT, name TEXT, status TEXT, deleted_at TEXT,
      primary_image TEXT DEFAULT '', gallery_images TEXT DEFAULT '[]',
      sync_source TEXT DEFAULT '', image_source TEXT DEFAULT '', sku TEXT DEFAULT ''
    );
    CREATE TABLE collections (id TEXT PRIMARY KEY, slug TEXT);
    CREATE TABLE collection_products (collection_id TEXT, product_id TEXT);
  `);
  return db;
}

const addProduct = (
  db: any,
  id: string,
  slug: string,
  over: Partial<{ sync_source: string; image_source: string; primary_image: string; deleted_at: string }> = {},
) =>
  db
    .prepare(
      'INSERT INTO products (id, slug, name, status, deleted_at, primary_image, sync_source, image_source) VALUES (?,?,?,?,?,?,?,?)',
    )
    .run(
      id,
      slug,
      `Product ${slug}`,
      'published',
      over.deleted_at ?? null,
      over.primary_image ?? '',
      over.sync_source ?? '',
      over.image_source ?? '',
    );

describe('demo slug list', () => {
  it('matches the seed catalogue it is drawn from', () => {
    const seed = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data/seed/catalogue.json'), 'utf8'));
    const seedSlugs = new Set<string>(seed.products.map((p: any) => p.slug));
    // Every named demo slug really is in the seed...
    for (const slug of DEMO_PRODUCT_SLUGS) expect(seedSlugs.has(slug)).toBe(true);
    // ...and the seed holds nothing that is missing from the list, so the
    // definition of "demo stock" cannot drift from the file it came from.
    for (const slug of seedSlugs) expect(DEMO_PRODUCT_SLUGS).toContain(slug);
  });
});

describe('previewDemoRetirement', () => {
  it('selects the unsourced demo rows and nothing else', () => {
    const db = makeDb();
    addProduct(db, 'd1', 'le-creuset-dutch-oven', { primary_image: '/images/products/x.jpg' });
    addProduct(db, 'real', 'some-real-product');
    const preview = previewDemoRetirement(db);
    expect(preview.removable.map((r) => r.slug)).toEqual(['le-creuset-dutch-oven']);
    expect(preview.removable.map((r) => r.id)).not.toContain('real');
    db.close();
  });

  it('never deletes a demo slug that has become a real sourced product', () => {
    const db = makeDb();
    addProduct(db, 'd1', 'muji-led-desk-lamp', { sync_source: 'tatacliq' });
    const preview = previewDemoRetirement(db);
    expect(preview.removable).toEqual([]);
    expect(preview.keptBecauseSourced.map((r) => r.slug)).toEqual(['muji-led-desk-lamp']);
    db.close();
  });

  it('reports demo slugs that are already gone', () => {
    const db = makeDb();
    const preview = previewDemoRetirement(db);
    expect(preview.removable).toEqual([]);
    expect(preview.alreadyGone.length).toBe(DEMO_PRODUCT_SLUGS.length);
    db.close();
  });

  it('warns when retiring would leave the catalogue with no pictures at all', () => {
    const db = makeDb();
    addProduct(db, 'd1', 'away-carry-on', { primary_image: '/images/products/carry-on.jpg' });
    expect(previewDemoRetirement(db).leavesNoImages).toBe(true);
    // With a separately illustrated real product, the warning clears.
    addProduct(db, 'real', 'real-thing', { primary_image: '/uploads/real.jpg' });
    expect(previewDemoRetirement(db).leavesNoImages).toBe(false);
    db.close();
  });

  it('names the collections that would lose every member', () => {
    const db = makeDb();
    addProduct(db, 'd1', 'away-everywhere-bag');
    db.prepare('INSERT INTO collections VALUES (?,?)').run('c1', 'quiet-luxury');
    db.prepare('INSERT INTO collections VALUES (?,?)').run('c2', 'other');
    db.prepare('INSERT INTO collection_products VALUES (?,?)').run('c1', 'd1');
    addProduct(db, 'keep', 'a-real-product');
    db.prepare('INSERT INTO collection_products VALUES (?,?)').run('c2', 'keep');
    const preview = previewDemoRetirement(db);
    expect(preview.collectionImpact.map((c) => c.slug)).toEqual(['quiet-luxury']);
    db.close();
  });

  it('ignores rows already soft-deleted', () => {
    const db = makeDb();
    addProduct(db, 'd1', 'away-carry-on', { deleted_at: '2026-01-01' });
    expect(previewDemoRetirement(db).removable).toEqual([]);
    db.close();
  });
});
