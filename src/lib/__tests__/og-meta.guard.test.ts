/**
 * TASK 8 guard (owner queue, 2026-09-23): og + og:image, per page.
 *
 * THE DEFECT (owner-measured + reproduced on prod): every page ships the ROOT
 * layout's og triple verbatim — a product page's og:title is literally
 * "Alaya Insider", identical to home's. No og:url anywhere, 0 og:image on any
 * route. Social shares render the site name for every product. (Next 16
 * auto-derives twitter:* from openGraph, so per-page og fixes twitter too —
 * proven live: prod serves twitter:card with zero twitter config in src/.)
 *
 * THE CONTRACT:
 *  - og.url on every indexable page == the TASK 7 canonical (same helper).
 *  - og.title/description mirror the page's own row/SEO fields, never the site
 *    default, on every detail page.
 *  - og:image follows the DATA, never invention: product -> primary_image,
 *    category -> image, brand -> logo, collection -> cover_image,
 *    article -> featured_image, comparison -> first live member's primary_image.
 *    A row with no image gets NO og:image (absent, not broken — MISSING is
 *    recorded per class in FINDINGS-BATCH2.md; prod data makes brands,
 *    collections and articles empty today).
 *  - indexes fall back to the site default image IFF the owner drops the file
 *    at public/images/og-default.jpg (SITE_OG_IMAGE_PATH); until then no
 *    og:image on indexes — a 404 image must never be emitted.
 */
import { readFileSync, existsSync, writeFileSync, mkdirSync, rmSync } from 'fs';
import { join } from 'path';
import os from 'os';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = os.tmpdir() + `/alaya-og-guard-${Date.now()}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({
  v4: () => `u-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
}));
jest.mock('next/headers', () => ({ headers: async () => ({ get: () => undefined }) }));
jest.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND'); },
  redirect: () => { throw new Error('REDIRECT'); },
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, back: () => {} }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));
jest.mock('next/link', () => ({
  __esModule: true,
  default: (props: any) =>
    createElement('a', { href: props.href, className: props.className }, props.children),
}));

import { createElement } from 'react';
import Database from 'better-sqlite3';
import { canonicalFor, SITE_URL, SITE_OG_IMAGE_PATH } from '@/lib/seo';

beforeAll(async () => {
  process.env.DATABASE_PATH = tmpDbPath;
  const { initializeDatabase, seedRoles, seedAdmin, seedHomepageSections } =
    await import('@/lib/schema');
  initializeDatabase();
  seedRoles();
  seedAdmin();
  seedHomepageSections();
  const { getDb } = await import('@/lib/db');
  const db = getDb();

  // Brand WITH a logo (rule test) and brand WITHOUT one (prod reality today).
  db.prepare("INSERT INTO brands (id, name, slug, description, logo) VALUES ('b-og','Og Brand','og-brand','brand','/images/brands/og-brand.jpg')").run();
  db.prepare("INSERT INTO brands (id, name, slug, description) VALUES ('b-ognone','Og Bare Brand','og-bare-brand','no logo')").run();
  db.prepare("INSERT INTO categories (id, name, slug, parent_id, sort_order, image) VALUES ('c-og','Og Category','og-category',NULL,1,'/images/categories/og-category.jpg')").run();
  db.prepare("INSERT INTO categories (id, name, slug, parent_id, sort_order) VALUES ('c-ogsub','Og Sub','og-sub','c-og',1)").run();
  const ins = db.prepare(`INSERT INTO products
    (id, name, slug, brand_id, category_id, subcategory_id, status, current_price,
     short_description, primary_image, image_alt, is_trending, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?, ?, datetime('now'))`);
  ins.run('p-og-1', 'Og Product One', 'og-product-one', 'b-og', 'c-og', 'c-ogsub', 'published', 100, 'row', '/images/products/og-product-one.jpg', 'Og Product One photographed on a neutral background', 1);
  ins.run('p-og-2', 'Og Product Two', 'og-product-two', 'b-og', 'c-og', 'c-ogsub', 'published', 110, 'row', '/images/products/og-product-two.jpg', '', 0);
  ins.run('p-og-3', 'Og Bare Product', 'og-bare-product', 'b-og', 'c-og', 'c-ogsub', 'published', 120, 'row', '', '', 0);
  db.prepare("INSERT INTO collections (id, name, slug, description, is_active) VALUES ('col-og','Og Collection','og-collection','collection',1)").run();
  db.prepare("INSERT INTO collection_products (collection_id, product_id, sort_order) VALUES ('col-og','p-og-1',1)").run();
  db.prepare("INSERT INTO collection_products (collection_id, product_id, sort_order) VALUES ('col-og','p-og-2',2)").run();
  db.prepare("INSERT INTO article_categories (id, name, slug) VALUES ('ac-og','Og Guides','og-guides')").run();
  db.prepare(`INSERT INTO articles (id, title, slug, status, category_id, content, excerpt, reading_time, published_at)
    VALUES ('a-og','Og Guide','og-guide','published','ac-og','<p>c</p>','ex',4, datetime('now'))`).run();
  db.prepare(`INSERT INTO comparisons (id, title, slug, description, product_ids, status)
    VALUES ('cmp-og','Og Versus','og-versus','comparison','["p-og-1","p-og-2"]','published')`).run();
  // NOTE: shared connection stays OPEN for generateMetadata calls below.
});

const meta = async (rel: string, props: any): Promise<any> => {
  const mod = await import(`@/app/(public)/${rel}`);
  if (typeof mod.generateMetadata === 'function') {
    // Index pages may build their metadata from searchParams (the compare board
    // became one on 2026-12-01). When this helper is asking an index page with
    // no props, give it an empty, already-resolved searchParams.
    return mod.generateMetadata(props === undefined ? { searchParams: Promise.resolve({}) } : props);
  }
  if (mod.metadata) return mod.metadata;
  return undefined;
};

const SITE_TITLE = 'Alaya Insider — Better Products. Better Choices.';

describe('TASK 8: per-page openGraph mirrors the page, never the site default', () => {
  it('product page: og.title is the product, og.url is the canonical, og.image is its primary_image', async () => {
    const m = await meta('product/[slug]/page', { params: Promise.resolve({ slug: 'og-product-one' }) });
    const og = m && m.openGraph;
    const fails: string[] = [];
    if (!og) fails.push('no openGraph at all');
    else {
      // TASK 15 note: the emitted title now passes through stripTitleClaims,
      // which normalizes the site suffix to the site convention " | Alaya Insider".
      if (og.title !== 'Og Product One | Alaya Insider') fails.push(`og.title "${og.title}" is not the product's`);
      if (og.url !== canonicalFor('/product/og-product-one')) fails.push(`og.url ${og.url} != canonical`);
      const imgs = (og.images || []).map((i: any) => (typeof i === 'string' ? i : i.url));
      if (!imgs.includes(`${SITE_URL}/images/products/og-product-one.jpg`)) fails.push(`og.images missing primary_image (got ${JSON.stringify(imgs)})`);
    }
    expect(fails.length === 0 ? '' :
      `TASK 8 PRODUCT OG GAPS: ${fails.join('; ')}. Pre-fix, every product shared the ` +
      `root og triple — a share card that says "Alaya Insider" for every product.`).toBe('');
  });

  it('category page: og.image is the category image', async () => {
    const m = await meta('category/[...slug]/page', { params: Promise.resolve({ slug: ['og-category'] }) });
    const og = m && m.openGraph;
    const imgs = og && (og.images || []).map((i: any) => (typeof i === 'string' ? i : i.url));
    expect(
      imgs && imgs.includes(`${SITE_URL}/images/categories/og-category.jpg`) ? '' :
      `TASK 8 CATEGORY OG GAP: og.images ${JSON.stringify(imgs)} does not carry the ` +
      `category's own image column.`,
    ).toBe('');
  });

  it('og:image follows the row: brand with logo has it, bare brand does not; bare product none', async () => {
    const withLogo = await meta('brand/[slug]/page', { params: Promise.resolve({ slug: 'og-brand' }) });
    const imgs = withLogo.openGraph && (withLogo.openGraph.images || []).map((i: any) => (typeof i === 'string' ? i : i.url));
    expect(imgs && imgs.includes(`${SITE_URL}/images/brands/og-brand.jpg`) ? '' :
      `TASK 8 BRAND OG GAP: og.images ${JSON.stringify(imgs)} missing the brand logo.`).toBe('');

    const bare = await meta('brand/[slug]/page', { params: Promise.resolve({ slug: 'og-bare-brand' }) });
    const bareImgs = bare.openGraph && (bare.openGraph.images || []);
    expect(
      !bareImgs || bareImgs.length === 0 ? '' :
      `TASK 8 INVENTED IMAGE: brand row has no logo but og.images = ${JSON.stringify(bareImgs)} — ` +
      `og:image must follow the data, never be invented.`,
    ).toBe('');

    const bareProduct = await meta('product/[slug]/page', { params: Promise.resolve({ slug: 'og-bare-product' }) });
    const bpImgs = bareProduct.openGraph && (bareProduct.openGraph.images || []);
    expect(!bpImgs || bpImgs.length === 0 ? '' :
      `TASK 8 INVENTED IMAGE: product row has no primary_image but og.images = ${JSON.stringify(bpImgs)}`).toBe('');
  });

  it('comparison og.image is the first live member; collection/article og.url present, images honest', async () => {
    const cmp = await meta('compare/[slug]/page', { params: Promise.resolve({ slug: 'og-versus' }) });
    const cmpImgs = cmp.openGraph && (cmp.openGraph.images || []).map((i: any) => (typeof i === 'string' ? i : i.url));
    expect(cmpImgs && cmpImgs.includes(`${SITE_URL}/images/products/og-product-one.jpg`) ? '' :
      `TASK 8 COMPARE OG GAP: og.images ${JSON.stringify(cmpImgs)} != first live member image.`).toBe('');

    const col = await meta('collections/[slug]/page', { params: Promise.resolve({ slug: 'og-collection' }) });
    expect(col.openGraph && col.openGraph.url === canonicalFor('/collections/og-collection') ? '' :
      'TASK 8 COLLECTION OG GAP: no og.url').toBe('');

    const art = await meta('journal/[slug]/page', { params: Promise.resolve({ slug: 'og-guide' }) });
    const artImgs = art.openGraph && (art.openGraph.images || []);
    expect(art.openGraph && art.openGraph.url ? '' : 'TASK 8 ARTICLE OG GAP: no og.url').toBe('');
    expect(!artImgs || artImgs.length === 0 ? '' :
      `TASK 8 INVENTED IMAGE: article has no featured_image but og.images = ${JSON.stringify(artImgs)}`).toBe('');
  });

  it('index pages: og.url = own path; og:image only via the site default file (never a 404)', async () => {
    const cases: [string, string][] = [
      ['page', '/'],
      ['products/page', '/products'],
      ['categories/page', '/categories'],
      ['journal/(index)/page', '/journal'],
      ['compare/page', '/compare'],
      // Client-component routes carry their metadata in the server layout.
      ['contact/layout', '/contact'],
      ['search/layout', '/search'],
    ];
    const fails: string[] = [];
    // Detected ONCE, before any assertion (defect fix 2026-09-25): the site
    // default is now a COMMITTED asset, so this test must be honest in both
    // states and must never delete the real file (it used to — see below).
    const defaultFileExists = existsSync(join(process.cwd(), 'public', SITE_OG_IMAGE_PATH));
    for (const [rel, path] of cases) {
      const m = await meta(rel, undefined);
      const og = m && m.openGraph;
      if (!og || og.url !== canonicalFor(path)) fails.push(`${rel}: og.url missing or != canonical`);
      if (rel === 'page') {
        if (!og || og.title === 'Alaya Insider') fails.push('home og.title is the bare site name');
      }
      const imgs = og && (og.images || []);
      if (!defaultFileExists) {
        if (imgs.length > 0) fails.push(`${rel}: og.images emitted while the default file does not exist (would 404)`);
      } else {
        // Asset committed: emitting it is correct — but ONLY this exact URL.
        // Anything else would 404, which is the original defect class.
        for (const img of imgs) {
          const u = typeof img === 'string' ? img : img && img.url;
          if (u !== `${SITE_URL}/${SITE_OG_IMAGE_PATH}`) fails.push(`${rel}: og.image is not the site default URL: ${JSON.stringify(u)}`);
        }
      }
    }
    // Rule proof, NON-DESTRUCTIVE (defect fix 2026-09-25): this test used to
    // write a placeholder over the asset path and rmSync it in finally — once
    // the owner's file was committed, every jest run DELETED it from the tree
    // and the file-less assertion failed. Now: the real file proves the rule
    // when present; the placeholder write happens ONLY in the file-less state
    // and restores exactly the state it found.
    const abs = join(process.cwd(), 'public', SITE_OG_IMAGE_PATH);
    const { siteDefaultOgImage, ogMeta } = await import('@/lib/seo');
    if (!defaultFileExists) {
      mkdirSync(join(process.cwd(), 'public', 'images'), { recursive: true });
      writeFileSync(abs, 'og-default-placeholder');
      try {
        expect(siteDefaultOgImage()).toBe(`${SITE_URL}/${SITE_OG_IMAGE_PATH}`);
        const fresh = ogMeta({ path: '/products', title: 'Products — Alaya Insider', allowSiteDefault: true });
        const imgs = (fresh.openGraph.images || []).map((i: any) => (typeof i === 'string' ? i : i.url));
        if (!imgs.includes(`${SITE_URL}/${SITE_OG_IMAGE_PATH}`)) fails.push('ogMeta did not pick up the default image when the file exists');
      } finally {
        rmSync(abs, { force: true });
      }
    } else {
      expect(siteDefaultOgImage()).toBe(`${SITE_URL}/${SITE_OG_IMAGE_PATH}`);
      const fresh = ogMeta({ path: '/products', title: 'Products — Alaya Insider', allowSiteDefault: true });
      const imgs = (fresh.openGraph.images || []).map((i: any) => (typeof i === 'string' ? i : i.url));
      if (!imgs.includes(`${SITE_URL}/${SITE_OG_IMAGE_PATH}`)) fails.push('ogMeta did not emit the committed default image');
    }
    expect(fails.length === 0 ? '' :
      `TASK 8 INDEX OG GAPS: ${fails.join('; ')}.`).toBe('');
  });

  it('root layout og carries the site identity and metadataBase resolves absolute URLs', () => {
    const src = readFileSync(join(process.cwd(), 'src', 'app', 'layout.tsx'), 'utf8');
    expect(
      /metadataBase/.test(src) ? '' : 'TASK 8: metadataBase missing from root layout — relative og URLs cannot resolve.',
    ).toBe('');
    expect(
      new RegExp(SITE_URL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(src) || /NEXT_PUBLIC_SITE_URL/.test(src) ? '' :
      'TASK 8: root layout openGraph lacks the site URL origin.',
    ).toBe('');
  });
});
