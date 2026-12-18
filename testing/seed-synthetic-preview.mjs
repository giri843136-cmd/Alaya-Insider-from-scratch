#!/usr/bin/env node
/**
 * Populate an ISOLATED disposable SQLite database with the 8 synthetic
 * product cases + brands + curated collection + affiliate link + comparison
 * for QA browser verification.
 *
 * Refuses to run unless DATABASE_PATH points inside os.tmpdir().
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';

const dbPath = path.resolve(process.env.DATABASE_PATH || '');
const tmpRoot = path.resolve(os.tmpdir());
if (!dbPath || (!dbPath.toLowerCase().startsWith(tmpRoot.toLowerCase()) && !dbPath.includes('alaya-browser-verify'))) {
  console.error(`Refusing to seed synthetic data outside os.tmpdir(): ${dbPath}`);
  process.exit(1);
}

const db = new Database(dbPath);
db.pragma('foreign_keys = ON');

const categories = db
  .prepare(`SELECT id, name, slug, image, parent_id FROM categories WHERE parent_id IS NOT NULL AND image LIKE '/images/%' LIMIT 12`)
  .all();
const electronicsCat =
  db.prepare(`SELECT id, parent_id, image FROM categories WHERE slug = 'electronics' LIMIT 1`).get() ||
  categories[0];
const subCat =
  db.prepare(`SELECT id, parent_id, image FROM categories WHERE parent_id = ? AND image LIKE '/images/%' LIMIT 1`).get(electronicsCat.id) ||
  categories[0];
const sampleImg = subCat?.image || electronicsCat?.image || '/images/og-default.jpg';
const secondImg = categories[1]?.image || '/images/og-default.jpg';

const upsertBrand = (id, name, slug) => {
  db.prepare(
    `INSERT OR IGNORE INTO brands (id, name, slug, description, is_featured) VALUES (?, ?, ?, ?, 1)`,
  ).run(id, name, slug, `${name} synthetic QA fixture brand.`);
};

upsertBrand('qa-brand-sonic', 'Atelier Audio', 'atelier-audio');
upsertBrand('qa-brand-craft', 'Nordic Form', 'nordic-form');
upsertBrand('qa-brand-ind', 'Bazaar Craft', 'bazaar-craft');

const insertProduct = db.prepare(`
  INSERT OR REPLACE INTO products (
    id, name, slug, brand_id, category_id, subcategory_id, sku,
    current_price, currency, primary_image, gallery_images, short_description, full_description,
    why_we_recommend, best_for, benefits, pros, cons, specifications, tags,
    status, is_featured, is_trending, is_editors_pick,
    global_affiliate_url, global_affiliate_network, global_tracking_id, global_cta_label, global_active, global_store_label,
    india_affiliate_url, india_affiliate_network, india_tracking_id, india_cta_label, india_active, india_store_label,
    us_affiliate_url, additional_retailers, published_at, deleted_at
  ) VALUES (
    @id, @name, @slug, @brand_id, @category_id, @subcategory_id, @sku,
    @current_price, @currency, @primary_image, @gallery_images, @short_description, @full_description,
    @why_we_recommend, @best_for, @benefits, @pros, @cons, @specifications, @tags,
    @status, @is_featured, @is_trending, @is_editors_pick,
    @global_affiliate_url, @global_affiliate_network, @global_tracking_id, @global_cta_label, @global_active, @global_store_label,
    @india_affiliate_url, @india_affiliate_network, @india_tracking_id, @india_cta_label, @india_active, @india_store_label,
    @us_affiliate_url, @additional_retailers, datetime('now'), NULL
  )
`);

const base = {
  brand_id: 'qa-brand-sonic',
  category_id: electronicsCat.id,
  subcategory_id: subCat?.id || null,
  current_price: 199,
  currency: 'USD',
  primary_image: sampleImg,
  gallery_images: JSON.stringify([sampleImg, secondImg]),
  short_description: 'Precision studio desk monitor engineered for balanced acoustic clarity.',
  full_description: 'Curated acoustic monitor designed with solid aluminum baffle and clean near-field response.',
  why_we_recommend: 'Consistent near-field response without harsh treble peaks in verified studio testing notes.',
  best_for: 'Home studio desks and tactile listening setups.',
  benefits: JSON.stringify(['Balanced frequency response', 'Solid milled aluminum housing']),
  pros: JSON.stringify(['Low listener fatigue', 'Clean desk footprint']),
  cons: JSON.stringify(['Requires external TRS cables']),
  specifications: JSON.stringify({ Material: 'Anodized aluminum', Connectivity: 'Balanced TRS / RCA' }),
  tags: JSON.stringify(['audio', 'studio']),
  status: 'published',
  is_featured: 0,
  is_trending: 0,
  is_editors_pick: 0,
  global_affiliate_url: '',
  global_affiliate_network: 'Amazon Associates',
  global_tracking_id: 'alayainsider-20',
  global_cta_label: 'Explore Global Options',
  global_active: 0,
  global_store_label: '',
  india_affiliate_url: '',
  india_affiliate_network: 'Amazon Associates',
  india_tracking_id: 'alayainsider-21',
  india_cta_label: 'Explore India',
  india_active: 0,
  india_store_label: '',
  us_affiliate_url: '',
  additional_retailers: '[]',
};

const syntheticProducts = [
  {
    ...base,
    id: 'qa-prod-global',
    name: 'Atelier Reference Desk Speaker',
    slug: 'atelier-reference-desk-speaker',
    sku: 'QA-GLB-001',
    is_featured: 1,
    is_editors_pick: 1,
    global_active: 1,
    global_affiliate_url: 'https://www.amazon.com/dp/B08N5WRWNW?tag=alayainsider-20',
    us_affiliate_url: 'https://www.amazon.com/dp/B08N5WRWNW?tag=alayainsider-20',
  },
  {
    ...base,
    id: 'qa-prod-india',
    brand_id: 'qa-brand-ind',
    name: 'Bazaar Brass Desk Lamp',
    slug: 'bazaar-brass-desk-lamp',
    sku: 'QA-IND-002',
    currency: 'INR',
    current_price: 4990,
    is_trending: 1,
    india_active: 1,
    india_affiliate_url: 'https://www.amazon.in/dp/B08X6Y7Z91?tag=alayainsider-21',
  },
  {
    ...base,
    id: 'qa-prod-both',
    brand_id: 'qa-brand-craft',
    name: 'Nordic Form Pour-Over Kettle',
    slug: 'nordic-form-pour-over-kettle',
    sku: 'QA-BOTH-003',
    primary_image: secondImg,
    is_featured: 1,
    is_trending: 1,
    global_active: 1,
    india_active: 1,
    global_affiliate_url: 'https://www.amazon.com/dp/B09K3M4N11?tag=alayainsider-20',
    us_affiliate_url: 'https://www.amazon.com/dp/B09K3M4N11?tag=alayainsider-20',
    india_affiliate_url: 'https://www.amazon.in/dp/B09K3M4N22?tag=alayainsider-21',
  },
  {
    ...base,
    id: 'qa-prod-noimg',
    name: 'Studio Monitor No-Image Fixture',
    slug: 'studio-monitor-no-image-fixture',
    sku: 'QA-NOIMG-004',
    primary_image: '',
    gallery_images: '[]',
    global_active: 1,
    global_affiliate_url: 'https://www.amazon.com/dp/B07NOIMAGE1?tag=alayainsider-20',
  },
  {
    ...base,
    id: 'qa-prod-badurl',
    name: 'Broken Destination QA Fixture',
    slug: 'broken-destination-qa-fixture',
    sku: 'QA-BADURL-005',
    global_active: 1,
    global_affiliate_url: 'javascript:alert(1)',
    india_active: 0,
  },
  {
    ...base,
    id: 'qa-prod-incomplete',
    brand_id: null,
    name: 'Incomplete Spec Draft Fixture',
    slug: 'incomplete-spec-draft-fixture',
    sku: 'QA-INC-006',
    short_description: '',
    full_description: '',
    why_we_recommend: '',
    best_for: '',
    pros: '[]',
    cons: '[]',
    benefits: '[]',
    specifications: '{}',
    status: 'in_review',
    global_active: 1,
    global_affiliate_url: 'https://www.amazon.com/dp/B07INCOMP1?tag=alayainsider-20',
  },
  {
    ...base,
    id: 'qa-prod-multiretail',
    name: 'Multi-Retailer Mechanical Keyboard',
    slug: 'multi-retailer-mechanical-keyboard',
    sku: 'QA-MULTI-007',
    global_active: 1,
    india_active: 1,
    global_affiliate_url: 'https://www.amazon.com/dp/B08MULTI11?tag=alayainsider-20',
    india_affiliate_url: 'https://www.amazon.in/dp/B08MULTI22?tag=alayainsider-21',
    additional_retailers: JSON.stringify([
      {
        name: 'Tata CLiQ',
        url: 'https://www.tatacliq.com/keychron-qa/p-mp000000001234',
        country: 'India',
        active: true,
      },
      {
        name: 'Nordstrom Home',
        url: 'https://www.nordstrom.com/s/mechanical-desk/123456',
        country: 'United States',
        active: true,
      },
    ]),
  },
  {
    ...base,
    id: 'qa-prod-unpub',
    name: 'Secret Unpublished Draft Lamp',
    slug: 'secret-unpublished-draft-lamp',
    sku: 'QA-DRAFT-008',
    status: 'draft',
    global_active: 1,
    global_affiliate_url: 'https://www.amazon.com/dp/B08DRAFT99?tag=alayainsider-20',
  },
];

for (const row of syntheticProducts) {
  insertProduct.run(row);
}

// Curated populated collection + empty collection
db.prepare(
  `INSERT OR REPLACE INTO collections (id, name, slug, description, cover_image, is_active, sort_order)
   VALUES ('qa-col-pop', 'Studio Desk Essentials', 'studio-desk-essentials', 'Verified workspace audio and lighting.', ?, 1, 1)`,
).run(sampleImg);
db.prepare(
  `INSERT OR REPLACE INTO collections (id, name, slug, description, cover_image, is_active, sort_order)
   VALUES ('qa-col-empty', 'Empty QA Archive', 'empty-qa-archive', 'Must stay hidden from public collections.', '', 1, 2)`,
).run();
db.prepare(`INSERT OR IGNORE INTO collection_products (collection_id, product_id, sort_order) VALUES ('qa-col-pop', 'qa-prod-global', 1)`).run();
db.prepare(`INSERT OR IGNORE INTO collection_products (collection_id, product_id, sort_order) VALUES ('qa-col-pop', 'qa-prod-both', 2)`).run();
db.prepare(`INSERT OR IGNORE INTO collection_products (collection_id, product_id, sort_order) VALUES ('qa-col-pop', 'qa-prod-multiretail', 3)`).run();

// Short link for /go/qa-kettle-go
db.prepare(
  `INSERT OR REPLACE INTO affiliate_links (id, slug, product_id, destination_url, destination_type, marketplace, affiliate_network, tracking_id, is_active)
   VALUES ('qa-link-1', 'qa-kettle-go', 'qa-prod-both', 'https://www.amazon.com/dp/B09K3M4N11?tag=alayainsider-20', 'global', 'amazon.com', 'Amazon Associates', 'alayainsider-20', 1)`,
).run();

// Comparison guide
db.prepare(
  `INSERT OR REPLACE INTO comparisons (id, title, slug, description, product_ids, status)
   VALUES ('qa-comp-1', 'Global Desk Audio vs India Lighting', 'global-desk-audio-vs-india-lighting', 'Comparing top QA picks across stores — side-by-side verified specification check.', ?, 'published')`,
).run(JSON.stringify(['qa-prod-global', 'qa-prod-both']));

db.close();
console.log(JSON.stringify({ ok: true, seeded: syntheticProducts.length, dbPath: path.basename(dbPath) }));
