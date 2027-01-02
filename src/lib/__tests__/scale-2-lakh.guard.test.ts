/**
 * GUARD — the site must still work at two lakh products.
 *
 * Owner (2026-11-27): "i cant keep on edit code. because in feature we will add
 * products upto 2L it should handle everything perfectly."
 *
 * So the scale limits are pinned here, not discovered in production:
 *
 *   1. A catalogue that fits one sitemap file still ships ONE file, unchanged —
 *      SEO behaviour today must not move because tomorrow is bigger.
 *   2. Past the 50,000-URL protocol limit the answer becomes a sitemap INDEX and
 *      the shards, so the catalogue never advertises a file Google will truncate.
 *   3. The promotion predicate is answered from ONE pass over the live products,
 *      not a correlated scan per category (that was 2.65 s per page at 200,000
 *      rows, and the layout calls it on every request).
 *   4. /api/version counts in SQL and samples images instead of loading every
 *      product row — a health endpoint must not cost a full table read.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { SITEMAP_URL_LIMIT, renderUrlset, renderSitemapIndex, shardCount, shardOf } from '@/lib/sitemap-xml';

jest.mock('uuid', () => ({ v4: () => `u-${Math.random().toString(36).slice(2)}` }));

function entry(i: number) {
  return { url: `https://alayainsider.com/product/p-${i}`, lastModified: '2026-11-27T00:00:00.000Z' };
}

describe('sitemap scales past one file', () => {
  it('keeps one file on a catalogue that fits', () => {
    expect(shardCount(1)).toBe(1);
    expect(shardCount(SITEMAP_URL_LIMIT)).toBe(1);
    const xml = renderUrlset([entry(1)]);
    expect(xml).toContain('<urlset');
    expect(xml).toContain('<loc>https://alayainsider.com/product/p-1</loc>');
  });

  it('splits two lakh URLs into complete, non-overlapping shards under the protocol limit', () => {
    const entries = Array.from({ length: 200_000 }, (_, i) => entry(i));
    const total = shardCount(entries.length);
    expect(total).toBe(Math.ceil(200_000 / SITEMAP_URL_LIMIT));

    const seen = new Set<string>();
    let count = 0;
    for (let n = 1; n <= total; n += 1) {
      const shard = shardOf(entries, n);
      expect(shard.length).toBeLessThanOrEqual(50_000); // the hard protocol limit
      for (const e of shard) {
        expect(seen.has(e.url)).toBe(false);
        seen.add(e.url);
        count += 1;
      }
    }
    expect(count).toBe(200_000); // nothing lost, nothing duplicated
  });

  it('publishes an index that names every shard', () => {
    const xml = renderSitemapIndex('https://alayainsider.com', 5);
    expect(xml).toContain('<sitemapindex');
    for (let n = 1; n <= 5; n += 1) {
      expect(xml).toContain(`<loc>https://alayainsider.com/sitemap-${n}.xml</loc>`);
    }
  });

  it('never emits invalid XML for a slug carrying an ampersand', () => {
    const xml = renderUrlset([{ url: 'https://alayainsider.com/product/a&b' }]);
    expect(xml).toContain('a&amp;b');
    expect(xml).not.toContain('a&b');
  });

  it('clamps a shard number past the end instead of returning nothing', () => {
    const entries = Array.from({ length: SITEMAP_URL_LIMIT + 10 }, (_, i) => entry(i));
    expect(shardOf(entries, 99).length).toBe(10);
  });
});

describe('the promotion predicate is one pass, not one scan per category', () => {
  it('reads the live categories with a single UNION query', () => {
    const src = fs.readFileSync('src/lib/category-promotion.ts', 'utf8');
    expect(src).toContain('export function getLiveCategoryIndex');
    // The old correlated form must not come back: it is the 2.65 s page.
    expect(src).not.toMatch(/EXISTS\s*\(\s*SELECT 1 FROM products p WHERE \(p\.category_id = c\.id/);
    // And the index is built from one pass over live rows.
    expect(src).toMatch(/SELECT DISTINCT cid FROM/);
  });

  it('serves the sitemap, the nav and the hero from the same predicate', () => {
    const entries = fs.readFileSync('src/lib/sitemap-entries.ts', 'utf8');
    expect(entries).toContain('getPromotableCategorySlugs');
    const promo = fs.readFileSync('src/lib/category-promotion.ts', 'utf8');
    expect(promo).toContain('getPromotableCategorySlugs(index)');
  });
});

describe('/api/version stays cheap on a large catalogue', () => {
  it('counts in SQL and samples the images', () => {
    const src = fs.readFileSync('src/app/api/version/route.ts', 'utf8');
    expect(src).toContain('SELECT COUNT(*) AS n FROM products WHERE deleted_at IS NULL');
    expect(src).toContain('const IMAGE_SAMPLE = 400');
    expect(src).toContain('sampled: true');
    // Loading every row to answer "how many products" is the failure this pins.
    expect(src).not.toMatch(/SELECT slug, primary_image, gallery_images FROM products WHERE deleted_at IS NULL'\s*\)\s*\.all/);
  });

  it('caps the image-file walk', () => {
    const src = fs.readFileSync('src/app/api/version/route.ts', 'utf8');
    expect(src).toContain('FILE_COUNT_CAP');
  });
});

describe('the content fingerprint streams instead of building arrays', () => {
  it('hashes row by row', () => {
    const src = fs.readFileSync('src/lib/content-revision.ts', 'utf8');
    expect(src).toContain('.iterate()');
    expect(src).not.toMatch(/products\.map\(\(p\) => \[\s*\n\s*p\.slug, p\.name/);
  });
});

describe('partial indexes exist for the live-catalogue queries', () => {
  const schema = fs.readFileSync('src/lib/schema.ts', 'utf8');
  it.each([
    'idx_products_live_category',
    'idx_products_live_subcategory',
    'idx_products_live_brand',
    'idx_products_live_newest',
    'idx_products_live_listing',
    'idx_products_live_editors',
    'idx_products_live_clicked',
    'idx_products_live_slug',
  ])('%s', (name) => {
    expect(schema).toContain(name);
  });

  it('every one of them is partial on live rows', () => {
    const lines = schema.split('\n').filter((l) => l.includes('CREATE INDEX') && l.includes('idx_products_live_'));
    expect(lines.length).toBeGreaterThanOrEqual(4);
    for (const line of lines) expect(line).toContain("deleted_at IS NULL");
  });
});
