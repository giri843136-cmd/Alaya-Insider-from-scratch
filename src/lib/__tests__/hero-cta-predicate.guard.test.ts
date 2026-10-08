/**
 * UNIT O2 (owner ruling, 2026-09-26): Unit L covered the tiles, nav, footer
 * and sitemap — and missed the FIFTH surface, the most prominent one. The
 * live homepage's hero slide 2 (STYLE EDIT / "Easy Pieces Worth Repeating")
 * points "Explore Fashion" at /category/fashion, which holds ZERO published
 * products — the same contradiction class L killed everywhere else.
 *
 * Item 1 — REPORT: the first test prints every slide's eyebrow, headline,
 * CTA labels, CTA targets and the shared-predicate verdict. It is
 * report-only and always passes; the raw table belongs in the unit report.
 *
 * Item 2 — THE GATE (red-first): a slide whose PRIMARY CTA points at a
 * non-promotable category must not render at all; a SECONDARY CTA pointing
 * at one must not render its link (the slide itself may stay). No copy is
 * changed anywhere — the slide rows are the owner's.
 */
import Database from 'better-sqlite3';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import os from 'os';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = os.tmpdir() + `/alaya-hero-cta-${Date.now()}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));

jest.mock('uuid', () => ({
  v4: () => `u-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
}));

jest.mock('next/headers', () => ({
  headers: async () => ({ get: () => undefined }),
}));

jest.mock('next/link', () => ({
  __esModule: true,
  default: (props: any) =>
    createElement('a', { href: props.href, className: props.className }, props.children),
}));

// Mirrors the production seed shape (schema.ts seedHeroSlides) —
// AS-1 AMENDED BY NAME: HOME EDIT seeds on the plan main home-kitchen and
// TRAVEL EDIT on /category/travel (the luggage-bags seed target is retired
// drift). Kept in sync with schema.ts for the record; the live rows below
// are read from the DB, not from this const.
const SEED_SLIDES = [
  { eyebrow: 'CURATED THIS SEASON', headline: 'Everyday Finds, Better Chosen', p_label: 'Explore the Collection', p_url: '/products', s_label: 'Browse New Finds', s_url: '/collections' },
  { eyebrow: 'STYLE EDIT', headline: 'Easy Pieces Worth Repeating', p_label: 'Explore Fashion', p_url: '/category/fashion', s_label: '', s_url: '' },
  { eyebrow: 'HOME EDIT', headline: 'Small Changes. A Better Home.', p_label: 'Explore Home', p_url: '/category/home-kitchen', s_label: '', s_url: '' },
  { eyebrow: 'TRAVEL EDIT', headline: 'Pack Better. Travel Lighter.', p_label: 'Explore Travel', p_url: '/category/travel', s_label: '', s_url: '' },
  { eyebrow: 'BEAUTY PICKS', headline: 'Simple Additions, Better Routines', p_label: 'Explore Beauty', p_url: '/category/beauty', s_label: '', s_url: '' },
  { eyebrow: 'SMART LIVING', headline: 'Useful Tech Without the Noise', p_label: 'Explore Tech', p_url: '/category/electronics', s_label: '', s_url: '' },
];

describe('UNIT O2: the hero reads the same promotion predicate', () => {
  let homeHtml = '';

  beforeAll(async () => {
    const { initializeDatabase, seedRoles, seedAdmin, seedHomepageSections, seedHeroSlides } =
      await import('@/lib/schema');
    initializeDatabase();
    seedRoles();
    seedAdmin();
    seedHomepageSections();
    seedHeroSlides(); // the exact production seed — slide 2 points at empty fashion

    const db = new Database(tmpDbPath);
    // UNIT W (2026-09-28): initializeDatabase converges the tree on
    // the owner's 15-main target taxonomy, so fixtures RESOLVE rows by slug
    // instead of blind-inserting. UNIT AS-1 (2026-10-03) SUPERSEDES IN PLACE:
    // the 15 plan depts ARE the mains (fashion/travel/beauty/electronics
    // resolve to the plan rows); legacy `home`/`lifestyle` PARK at the anchor
    // with their products, so home-kitchen needs its content planted ON the
    // plan main (see p-hk below). beauty and electronics stay promotable —
    // those slides stay.
    const getOrIns = db.prepare(
      `INSERT INTO categories (id, name, slug, parent_id, is_featured, sort_order)
       SELECT ?, ?, ?, NULL, ?, ?
       WHERE NOT EXISTS (SELECT 1 FROM categories WHERE slug = ?)`,
    );
    const idOf = (slug: string): string =>
      (db.prepare('SELECT id FROM categories WHERE slug = ?').get(slug) as any).id;
    getOrIns.run('c-fashion', 'Fashion', 'fashion', 1, 1, 'fashion');
    getOrIns.run('c-lifestyle', 'Lifestyle', 'lifestyle', 1, 2, 'lifestyle');
    getOrIns.run('c-home', 'Home', 'home', 1, 3, 'home');
    getOrIns.run('c-travel', 'Travel', 'travel', 1, 4, 'travel');
    getOrIns.run('c-beauty', 'Beauty', 'beauty', 1, 5, 'beauty');
    getOrIns.run('c-electronics', 'Electronics', 'electronics', 1, 6, 'electronics');
    const CID = {
      fashion: idOf('fashion'), lifestyle: idOf('lifestyle'), home: idOf('home'),
      beauty: idOf('beauty'), travel: idOf('travel'), electronics: idOf('electronics'),
    };
    db.prepare("UPDATE categories SET is_featured = 1 WHERE slug IN ('fashion','lifestyle','home','travel','beauty','electronics')").run();
    db.prepare("INSERT OR IGNORE INTO brands (id, name, slug, description) VALUES ('b-1','Guard Brand','guard-brand','brand')").run();
    const ins = db.prepare(`INSERT INTO products (id, name, slug, brand_id, category_id, status, current_price, short_description, created_at)
      VALUES (?,?,?,?,?,?,?, ?, datetime('now'))`);
    // home, travel, beauty, electronics populated; fashion + lifestyle EMPTY (prod shape)
    ins.run('p-1', 'Guard Home One', 'guard-home-one', 'b-1', CID.home, 'published', 100, 'row');
    ins.run('p-2', 'Guard Travel One', 'guard-travel-one', 'b-1', CID.travel, 'published', 110, 'row');
    ins.run('p-3', 'Guard Beauty One', 'guard-beauty-one', 'b-1', CID.beauty, 'published', 120, 'row');
    ins.run('p-4', 'Guard Tech One', 'guard-tech-one', 'b-1', CID.electronics, 'published', 130, 'row');
    // AS-1 GREEN FIXTURE CORRECTION (named): seedDemoData's home products do
    // not exist here — the fixture's own `home` row PARKS at the anchor
    // (product rows are never touched), so home-kitchen would start empty and
    // HOME EDIT (AC1 target /category/home-kitchen) would gate out. The
    // fixture plants its home content directly ON the plan main — the shape
    // the owner's import produces (products placed on the plan targets) — so
    // the AC1 contract "the slide renders while the target main carries a
    // live product" is what this suite measures.
    ins.run('p-hk', 'Guard Home Main One', 'guard-home-main-one', 'b-1', idOf('home-kitchen'), 'published', 100, 'row');
    // one slide gains a secondary CTA pointing at the empty lifestyle category
    // (UNIT W: pinned on BEAUTY PICKS — a slide that still renders — because
    // HOME EDIT itself is now gated out by the demotion of /category/home)
    db.prepare("UPDATE hero_slides SET secondary_cta_label = 'Browse Lifestyle', secondary_cta_url = '/category/lifestyle' WHERE eyebrow = 'BEAUTY PICKS'").run();
    // UNIT W (2026-09-28): the reconciliation ran; the rows above now sit on
    // the owner's 15-main target shape. UNIT AS-1 (2026-10-03): the plan
    // depts (beauty, electronics, travel) hold their products and stay
    // promotable; the legacy `home`/`lifestyle` rows park at the anchor, and
    // HOME EDIT's target main home-kitchen carries the planted p-hk product.
    const { applyCategoryTaxonomy } = require('@/lib/category-taxonomy');
    applyCategoryTaxonomy(db);
    db.prepare("UPDATE categories SET is_featured = 1 WHERE slug IN ('fashion','lifestyle','home','travel','beauty','electronics')").run();
    db.close();

    const HomePage = (await import('@/app/(public)/page')).default;
    homeHtml = renderToStaticMarkup(await (HomePage as any)());
  });

  it('REPORT (item 1): every hero slide — eyebrow, headline, CTA, target, predicate verdict', async () => {
    const { getPromotableCategorySlugs, isCategoryUrlPromotable } = await import('@/lib/category-promotion');
    const db = new Database(tmpDbPath);
    const slides = db.prepare('SELECT eyebrow, headline, primary_cta_label, primary_cta_url, secondary_cta_label, secondary_cta_url FROM hero_slides ORDER BY sort_order').all() as any[];
    db.close();
    const promotable = getPromotableCategorySlugs();
    const rows = slides.map((s: any) => ({
      eyebrow: s.eyebrow,
      headline: s.headline,
      primary_cta: s.primary_cta_label,
      primary_target: s.primary_cta_url,
      primary_promotable: isCategoryUrlPromotable(s.primary_cta_url) ? (s.primary_cta_url.startsWith('/category/') ? 'YES' : 'n/a (non-category)') : 'NO',
      secondary_cta: s.secondary_cta_label || '—',
      secondary_target: s.secondary_cta_url || '—',
      secondary_promotable: !s.secondary_cta_url ? '—' : isCategoryUrlPromotable(s.secondary_cta_url) ? (s.secondary_cta_url.startsWith('/category/') ? 'YES' : 'n/a (non-category)') : 'NO',
    }));
    console.log('UNIT O2 REPORT — hero slides vs the shared predicate (promotable mains: ' + [...promotable].join(', ') + '):');
    console.table(rows);
    const failing = rows.filter((r: any) => r.primary_promotable === 'NO' || r.secondary_promotable === 'NO');
    console.log('UNIT O2 REPORT — slides failing the predicate: ' + (failing.length ? failing.map((f: any) => `${f.eyebrow} (${f.primary_target}${f.secondary_target !== '—' ? ' / secondary ' + f.secondary_target : ''})`).join('; ') : 'none'));
    expect(rows.length).toBe(6); // the report ran over the real seed set
  });

  it('O2 RED (current tree): a slide whose PRIMARY CTA targets a non-promotable category cannot render', async () => {
    // Page-level observable: the gate drops the slide BEFORE the carousel, so
    // its headline must not appear anywhere in the homepage HTML (aria-labels
    // included — every slide layer renders an aria-label even when not current).
    const violation = homeHtml.includes('Easy Pieces Worth Repeating')
      ? 'HERO ADVERTISES AN EMPTY CATEGORY: the STYLE EDIT slide ("Easy Pieces Worth Repeating", CTA "Explore Fashion" → /category/fashion) renders while fashion holds ZERO live published products. Unit L covered tiles/nav/footer/sitemap and missed this fifth surface (UNIT O item 2): the hero must read the SAME predicate — a slide pointing at a non-promotable target cannot render.'
      : '';
    expect(violation).toBe('');
  });

  it('O2: the gate drops the failing slides and keeps the passing ones (unit-level, deterministic)', async () => {
    const { gateHeroSlides } = await import('@/lib/category-promotion');
    const db = new Database(tmpDbPath);
    const slides = db.prepare('SELECT * FROM hero_slides ORDER BY sort_order').all() as any[];
    db.close();
    const gated = gateHeroSlides(slides);
    const dropped = slides.filter((s) => !gated.includes(s)).map((s) => s.eyebrow);
    expect(
      gated.some((s) => s.eyebrow === 'STYLE EDIT') || dropped.length === 0
        ? `HERO GATE DID NOT DROP THE FAILING SLIDE: STYLE EDIT (primary → /category/fashion, empty) survived; dropped: ${dropped.join(', ') || 'nothing'} — a slide pointing at a non-promotable category must not render (UNIT O item 2).`
        : '',
    ).toBe('');
    // UNIT W (2026-09-28) + UNIT AS-1 (2026-10-03, SUPERSESSION BY NAME):
    // AS-1 replaces the W-era mains story: the 15 plan depts are the mains
    // now. AC1's two repointed slides pass the gate again (home-kitchen is
    // populated via the planted p-hk product; TRAVEL EDIT's seed target is
    // /category/travel — the plan dept — since /category/luggage-bags is
    // drift, never resurrected). STYLE EDIT is still refused — /category/
    // fashion stays empty (the gate remains the single authority).
    const homeEdit = gated.find((s) => s.eyebrow === 'HOME EDIT');
    const travelEdit = gated.find((s) => s.eyebrow === 'TRAVEL EDIT');
    expect(homeEdit).toBeTruthy(); // AC1: the slide renders again
    expect(travelEdit).toBeTruthy();
    expect(homeEdit!.primary_cta_url).toBe('/category/home-kitchen'); // AC1 repoint
    expect(travelEdit!.primary_cta_url).toBe('/category/travel'); // AS-1 supersedes the luggage-bags AC1 target BY NAME
    expect(gated.some((s) => s.eyebrow === 'STYLE EDIT')).toBe(false); // /category/fashion still empty
    expect(gated.some((s) => s.eyebrow === 'BEAUTY PICKS')).toBe(true); // /category/beauty IS a target main
    expect(gated.some((s) => s.eyebrow === 'SMART LIVING')).toBe(true); // /category/electronics IS a target main
  });

  it('O2: a SECONDARY CTA targeting a non-promotable category is dropped; the slide and its primary stay', async () => {
    const { gateHeroSlides } = await import('@/lib/category-promotion');
    const db = new Database(tmpDbPath);
    const slides = db.prepare('SELECT * FROM hero_slides ORDER BY sort_order').all() as any[];
    db.close();
    const gated = gateHeroSlides(slides);
    const beauty = gated.find((s) => s.eyebrow === 'BEAUTY PICKS');
    expect(beauty).toBeTruthy();
    expect(
      beauty!.secondary_cta_url
        ? `HERO SECONDARY CTA LEAKS: BEAUTY PICKS still carries secondary → ${beauty!.secondary_cta_url} while lifestyle holds zero live products — non-promotable category targets must be dropped from slide links (UNIT O item 2).`
        : '',
    ).toBe('');
    expect(beauty!.primary_cta_url).toBe('/category/beauty'); // the slide stays, primary intact
    // non-category secondaries are untouched (the gate is the predicate, not a censor):
    const curated = gated.find((s) => s.eyebrow === 'CURATED THIS SEASON');
    expect(curated!.secondary_cta_url).toBe('/collections');
    expect(curated!.primary_cta_url).toBe('/products');
  });
});
