#!/usr/bin/env node
/**
 * Export the catalogue that ships with the build.
 *
 * WHY THIS EXISTS
 * ---------------
 * `data/alaya.db` is gitignored, so the live host boots with an empty catalogue
 * and the storefront (and therefore the autocomplete) has no products to show.
 * The owner's decision was to ship the catalogue with the deploy rather than
 * configure the host: this script writes a tracked JSON snapshot of the
 * catalogue rows, and `src/lib/seed-catalogue.ts` loads it once, on a
 * production boot whose products table is empty.
 *
 * Foreign keys are exported as SLUGS, not ids, because the receiving database
 * mints its own ids (the taxonomy is rebuilt from the plan on boot).
 *
 * Usage: node scripts/export-catalogue-seed.mjs [source.db] [out.json]
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Database = require('better-sqlite3');

const source = process.argv[2] || 'data/alaya.db';
const outFile = process.argv[3] || 'data/seed/catalogue.json';

if (!fs.existsSync(source)) {
  console.error(`No database at ${source} — nothing to export.`);
  process.exit(1);
}

const db = new Database(source, { readonly: true });

const slugMap = (sql) => {
  const map = new Map();
  for (const row of db.prepare(sql).all()) map.set(row.id, row.slug);
  return map;
};

const categories = slugMap('SELECT id, slug FROM categories');
const brands = slugMap('SELECT id, slug FROM brands');
const products = slugMap('SELECT id, slug FROM products');
const collections = slugMap('SELECT id, slug FROM collections');
const articleCategories = slugMap('SELECT id, slug FROM article_categories');

const pick = (row, drop = []) => {
  const out = {};
  for (const [key, value] of Object.entries(row)) {
    if (drop.includes(key)) continue;
    out[key] = value ?? null;
  }
  return out;
};

/** Columns that hold a foreign id are replaced by the referenced slug. */
const productRows = db.prepare('SELECT * FROM products ORDER BY id').all().map((row) => ({
  ...pick(row, ['id', 'brand_id', 'category_id', 'subcategory_id']),
  brand_slug: brands.get(row.brand_id) ?? null,
  category_slug: categories.get(row.category_id) ?? null,
  subcategory_slug: categories.get(row.subcategory_id) ?? null,
}));

const payload = {
  version: 1,
  generated_at: new Date().toISOString().slice(0, 10),
  source: path.basename(source),
  note: 'Tracked catalogue snapshot. Loaded once by src/lib/seed-catalogue.ts on a production boot whose products table is empty. Foreign keys are slugs so the receiving database can mint its own ids.',
  brands: db.prepare('SELECT * FROM brands ORDER BY id').all().map((row) => pick(row, ['id'])),
  products: productRows,
  collections: db.prepare('SELECT * FROM collections ORDER BY id').all().map((row) => pick(row, ['id'])),
  collection_products: db
    .prepare('SELECT collection_id, product_id FROM collection_products ORDER BY collection_id, product_id')
    .all()
    .map((row) => ({ collection_slug: collections.get(row.collection_id) ?? null, product_slug: products.get(row.product_id) ?? null })),
  articles: db.prepare('SELECT * FROM articles ORDER BY id').all().map((row) => ({
    ...pick(row, ['id', 'category_id', 'author_id']),
    category_slug: articleCategories.get(row.category_id) ?? null,
  })),
  comparisons: db.prepare('SELECT * FROM comparisons ORDER BY id').all().map((row) => pick(row, ['id'])),
  affiliate_links: db.prepare('SELECT * FROM affiliate_links ORDER BY id').all().map((row) => ({
    ...pick(row, ['id', 'product_id']),
    product_slug: products.get(row.product_id) ?? null,
  })),
};

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, `${JSON.stringify(payload, null, 1)}\n`);

const counts = Object.entries(payload)
  .filter(([, value]) => Array.isArray(value))
  .map(([key, value]) => `${key}=${value.length}`)
  .join(' ');
console.log(`wrote ${outFile} (${(fs.statSync(outFile).size / 1024).toFixed(1)} KB) — ${counts}`);
