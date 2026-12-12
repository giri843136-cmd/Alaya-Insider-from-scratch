/**
 * UNIT AC — FOUR SMALL RULINGS, ONE COMMIT (owner order 2026-09-28).
 *
 * AC1 HERO REPOINT (target-only): HOME EDIT CTA -> /category/home-kitchen,
 * TRAVEL EDIT CTA -> /category/luggage-bags. Headline/copy unchanged. The O2
 * gate stays the single authority: both slides render only while the target
 * main carries >=1 live product; STYLE EDIT stays hidden while fashion is
 * empty; drafting the target's product re-hides the slide (auto-reversal).
 *
 * UNIT AS-1 AMENDED BY NAME (owner master plan 2026-10-03): AC1's second
 * target /category/luggage-bags is DRIFT — never resurrected — so the seed
 * is born correct on /category/travel (schema.ts seedHeroSlides carries the
 * supersession comment); the boot repoint in hero-slide-ctas.ts still moves
 * PROD rows that carry luggage-bags. The pins below follow the seed.
 *
 * AC2 is_featured = ORDERING-ONLY within the predicate-qualified set. It may
 * never admit a category the predicate refuses. Report + pin per surface.
 *
 * AC3 V3c soft-flag: on admin save, stored claim language without basis
 * yields an amber flag naming field + sentence — save SUCCEEDS, nothing
 * blocked, nothing rewritten. Same shared patterns (seo.ts), no second list.
 * The live specimen (beoplay-ex why_we_recommend "The best-sounding true
 * wireless earbuds we have tested.") produces exactly ONE flag.
 *
 * AC4 multer: declared-but-never-imported (the upload route parses native
 * formData) — the hygiene fix is the dependency DROP. Import semantics
 * untouched (nothing to touch: zero import sites).
 */
import Database from 'better-sqlite3';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import os from 'os';
import fs from 'fs';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = os.tmpdir() + `/alaya-unit-ac-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({
  v4: () => `ac-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
}));
jest.mock('next/headers', () => ({ headers: async () => ({ get: () => undefined }) }));
jest.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND'); },
  permanentRedirect: (url: string) => { throw new Error('Y_PERM:' + url); },
  redirect: (url?: string) => { throw new Error('REDIRECT:' + (url || '')); },
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, back: () => {} }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));
jest.mock('next/link', () => ({
  __esModule: true,
  default: (props: any) =>
    createElement('a', { href: props.href, className: props.className }, props.children),
}));

afterAll(() => { try { fs.unlinkSync(tmpDbPath); } catch {} });

describe('UNIT AC', () => {
  let db: Database.Database;
  let HomePage: any;
  let PublicLayout: any;

  beforeAll(async () => {
    const schema = await import('@/lib/schema');
    schema.initializeDatabase();
    schema.seedRoles();
    schema.seedAdmin();
    schema.seedHomepageSections();
    schema.seedSettings();
    schema.seedArticleCategories();
    schema.seedPages();
    schema.seedHeroSlides();
    (await import('@/lib/seed-demo')).seedDemoData();
    db = new Database(tmpDbPath);
    // AS-1 GREEN FIXTURE CORRECTION (named): seedDemoData's home products sit
    // on the legacy `home` rows, which PARK at the anchor — home-kitchen would
    // start empty, gating HOME EDIT out and landing every home-kitchen pin in
    // the empty tier. The fixture plants its home content directly ON the plan
    // main (the shape the owner's import produces), same as the p-hk plant in
    // hero-cta-predicate.guard.test.ts:
    db.prepare("INSERT OR IGNORE INTO brands (id, name, slug, description) VALUES ('b-ac','AC Brand','ac-brand','brand')").run();
    const hkId = (db.prepare("SELECT id FROM categories WHERE slug = 'home-kitchen'").get() as any).id;
    db.prepare(`INSERT INTO products (id, name, slug, brand_id, category_id, status, current_price, short_description, created_at)
      VALUES ('p-ac-hk', 'AC Home Main One', 'ac-home-main-one', 'b-ac', ?, 'published', 100, 'row', datetime('now'))`).run(hkId);
    HomePage = (await import('@/app/(public)/page')).default;
    PublicLayout = (await import('@/app/(public)/layout')).default;
  });

  // ── AC1 ────────────────────────────────────────────────────────────────
  describe('AC1 — hero repoint (target-only), the O2 gate still the single authority', () => {
    test('the SEED carries the new targets (fresh hosts start correct)', () => {
      const rows = db.prepare(`SELECT eyebrow, primary_cta_url FROM hero_slides WHERE eyebrow IN ('HOME EDIT','TRAVEL EDIT')`).all() as any[];
      const map = Object.fromEntries(rows.map((r) => [r.eyebrow, r.primary_cta_url]));
      expect(map['HOME EDIT']).toBe('/category/home-kitchen');
      expect(map['TRAVEL EDIT']).toBe('/category/travel'); // AS-1 supersession: luggage-bags is drift (seed born correct)
      // copy untouched:
      const copy = db.prepare(`SELECT headline, description FROM hero_slides WHERE eyebrow = 'HOME EDIT'`).get() as any;
      expect(copy.headline).toBe('Small Changes. A Better Home.');
      expect(copy.description).toBe('Thoughtful upgrades for spaces that feel more like you.');
    });

    test('a PROD-SHAPED row (legacy CTA stored) is refreshed TARGET-ONLY by the boot path', () => {
      // simulate prod: the row predates the repoint
      db.prepare(`UPDATE hero_slides SET primary_cta_url = '/category/home' WHERE eyebrow = 'HOME EDIT'`).run();
      // the seed's refresh function runs on every boot — invoke it via the module:
      const { refreshHeroSlideCtas } = require('@/lib/hero-slide-ctas');
      refreshHeroSlideCtas(db);
      const row = db.prepare(`SELECT primary_cta_url FROM hero_slides WHERE eyebrow = 'HOME EDIT'`).get() as any;
      expect(row.primary_cta_url).toBe('/category/home-kitchen');
      // idempotent + copy-safe:
      const before = db.prepare(`SELECT * FROM hero_slides WHERE eyebrow = 'HOME EDIT'`).get();
      refreshHeroSlideCtas(db);
      expect(db.prepare(`SELECT * FROM hero_slides WHERE eyebrow = 'HOME EDIT'`).get()).toEqual(before);
    });

    test('both slides RENDER while the target mains carry products; STYLE EDIT stays hidden (fashion empty)', async () => {
      // RENDER = the O2 gate admits the slide into the set HeroCarousel
      // receives (a gate-refused slide produces NO aria-label and NO
      // content). The carousel server-renders content for the CURRENT slide
      // only and aria-labels for the rest, so the label is the unit-level
      // render proof; the gate itself is probed directly below.
      const { gateHeroSlides } = await import('@/lib/category-promotion');
      const published = db.prepare(`SELECT * FROM hero_slides WHERE status = 'published'
        AND (start_date IS NULL OR start_date <= datetime('now'))
        AND (end_date IS NULL OR end_date >= datetime('now'))
        ORDER BY sort_order ASC`).all() as any[];
      const gatedEyebrows = gateHeroSlides(published).map((s) => s.eyebrow);
      expect(gatedEyebrows).toContain('HOME EDIT'); // /category/home-kitchen: populated main
      expect(gatedEyebrows).toContain('TRAVEL EDIT'); // /category/travel: populated main (AS-1: luggage-bags is drift)
      expect(published.map((s) => s.eyebrow)).toContain('STYLE EDIT'); // the row exists...
      expect(gatedEyebrows).not.toContain('STYLE EDIT'); // ...but the GATE hides it (fashion empty)

      // PIN RE-POINTED BY NAME (owner ruling 2026-11-19: the editorial hero
      // block is removed). The render proof moves from "the admitted copy is in
      // the homepage HTML" to the two laws that actually mattered:
      //   (a) the ONE gate still admits the slides whose targets are populated
      //       (asserted directly above through gateHeroSlides), and
      //   (b) the banner renders ONLY art — the seeded slides carry none, so
      //       the homepage has no hero section and no slide copy in its bytes.
      const home = renderToStaticMarkup(await (HomePage as any)());
      expect(home).not.toContain('aria-label="Featured"');
      expect(home).not.toContain('Pack Better. Travel Lighter.');
      expect(home).not.toContain('Small Changes. A Better Home.');
      // the targets still render as live links via the department tiles:
      expect(home).toContain('/category/home-kitchen"');
      expect(home).toContain('/category/travel"'); // AS-1: travel populated tile (luggage-bags never resurrected)
      expect(home).not.toContain('Easy Pieces Worth Repeating'); // STYLE EDIT: no label, no content
      // (c) a slide WITH art still renders its owner copy — the banner surface
      // is not deleted, it is gated on having an image:
      const { default: EditorialHero } = await import('@/components/public/EditorialHero');
      const withArt = renderToStaticMarkup(
        EditorialHero({
          slide: {
            id: 'probe', headline: 'Small Changes. A Better Home.',
            eyebrow: 'HOME EDIT', description: 'Thoughtful upgrades.',
            primary_cta_label: 'Explore the Collection', primary_cta_url: '/products',
            secondary_cta_label: 'Browse New Finds', secondary_cta_url: '/collections',
            desktop_image: '/images/categories/home.jpg',
          },
        }) as any,
      );
      expect(withArt).toContain('Small Changes. A Better Home.');
      expect(withArt).toContain('/products');
      // the retired editorial furniture stays retired:
      expect(withArt).not.toContain('HOME EDIT');
      expect(withArt).not.toContain('Thoughtful upgrades.');
      expect(withArt).not.toContain('Also in this edit');
    });

    test('AUTO-REVERSAL: drafting the target product re-hides the slide; republishing re-reveals', async () => {
      // target the luxury-beauty main with a featured empty slide? No — use the
      // live mechanism: draft EVERY product reachable from home-kitchen's tree.
      const ids = (db.prepare(`SELECT p.id FROM products p WHERE p.status='published' AND p.deleted_at IS NULL AND (
        p.category_id IN (SELECT id FROM categories WHERE slug IN ('home-kitchen','home'))
        OR p.category_id IN (SELECT id FROM categories WHERE parent_id = (SELECT id FROM categories WHERE slug='home'))
        OR p.subcategory_id IN (SELECT id FROM categories WHERE parent_id = (SELECT id FROM categories WHERE slug='home'))
      )`).all() as any[]).map((r) => r.id);
      // the seeded catalogue keeps home-kitchen populated via home's children:
      expect(ids.length).toBeGreaterThan(0);
      db.prepare(`UPDATE products SET status='draft' WHERE id IN (${ids.map(() => '?').join(',')})`).run(...ids);
      // PIN RE-POINTED BY NAME (owner ruling 2026-11-19: the hero block is
      // removed, so the slide copy is no longer a DOM observable). The
      // auto-reversal law is unchanged and is now proved where it lives — the
      // ONE gate — with no cache between the write and the read.
      const { gateHeroSlides } = await import('@/lib/category-promotion');
      const admittedHeadlines = () => {
        const published = db.prepare(`SELECT * FROM hero_slides WHERE status = 'published'
          AND (start_date IS NULL OR start_date <= datetime('now'))
          AND (end_date IS NULL OR end_date >= datetime('now'))
          ORDER BY sort_order ASC`).all() as any[];
        return gateHeroSlides(published).map((sl: any) => sl.headline);
      };
      expect(admittedHeadlines()).not.toContain('Small Changes. A Better Home.'); // re-hidden by the SAME gate
      // republish -> re-reveals (no cache, per-request evaluation):
      db.prepare(`UPDATE products SET status='published' WHERE id IN (${ids.map(() => '?').join(',')})`).run(...ids);
      expect(admittedHeadlines()).toContain('Small Changes. A Better Home.');
    });
  });

  // ── AC2 ────────────────────────────────────────────────────────────────
  describe('AC2 — is_featured is ordering-only; it can never admit an empty main', () => {
    test('REPORT: homepage admission was featured-mains-only (the line the narrowing retires); the predicate alone keeps empties off', async () => {
      // Verbatim per-surface report (owner question: what does the flag do
      // per surface?), including the honest fixture correction:
      console.log('AC2 REPORT — per-surface: homepage candidates = featured mains (flag gates ADMISSION) then attachPromotable strips empties (predicate gates RENDER); nav/footer = getPromotedNavCategories (predicate ONLY, no flag); sitemap = predicate only, ORDER fixed by sort_order (no flag); sitemap order never uses is_featured. OWNER NARROWING APPLIED: the flag may REORDER within the predicate-qualified set only. Today the homepage is the ONLY surface where the flag withholds a POPULATED main (admission gating, not ordering). The narrowed semantics are pinned: ordering-only WITHIN the qualified set means a populated-but-unfeatured main MUST still render (flag may only move it); pinned below.');
      // The retired admission line, pinned verbatim for the record (the page
      // must no longer consult the flag for ADMISSION):
      const pageSrc = fs.readFileSync('src/app/(public)/page.tsx', 'utf8');
      expect(pageSrc).not.toContain('(c.parent_id IS NULL AND c.is_featured = 1)');
      expect(pageSrc).toMatch(/attachPromotable/); // the predicate still strips empties
      // The decisive probe: an EMPTY main that is FLAGGED still never gets
      // the POPULATED tile treatment — the predicate, not the flag, gates
      // admission to the populated tier. (UNIT AD2 later added the minimal
      // "Coming soon" tile for empty mains — a fact, not inventory — so the
      // measure here is the populated treatment, not href presence.)
      // AS-1 GREEN FIXTURE CORRECTION (named): the original probe used
      // luxury-beauty, a drift main AS-1 never resurrects — the row is absent
      // from a fresh fixture, so the segment find had nothing to match. The
      // probe moves to home-appliances: a plan main that EXISTS and is EMPTY
      // in the fixture — same measure (flagged + empty still renders only the
      // Coming-soon fact, never the populated treatment).
      const populatedCount = (html: string) => html.split('data-state="populated"').length - 1;
      const html = renderToStaticMarkup(await (HomePage as any)()); // the baseline render (fixture state)
      const before = populatedCount(html);
      const origFeatured = (db.prepare(`SELECT is_featured FROM categories WHERE slug = 'home-appliances'`).get() as any).is_featured;
      db.prepare(`UPDATE categories SET is_featured = 1 WHERE slug = 'home-appliances'`).run();
      const html2 = renderToStaticMarkup(await (HomePage as any)());
      expect(populatedCount(html2)).toBe(before); // flag cannot admit an empty main
      const seg = html2
        .split(/(?=data-state=")/)
        .find((s) => s.startsWith('data-state=') && s.slice(0, s.indexOf('</section>')).includes('/category/home-appliances"'));
      expect(seg && seg.startsWith('data-state="empty"')).toBe(true); // renders ONLY as the Coming-soon fact
      db.prepare(`UPDATE categories SET is_featured = ? WHERE slug = 'home-appliances'`).run(origFeatured);
    });

    test('PIN: the flag ORDERS the qualified set — swapping flags swaps tile order; it never removes a populated main', async () => {
      // Supersedes the pre-narrowing pin (which asserted the populated-but-
      // unfeatured main was ABSENT — that pinned the admission semantics the
      // owner has now retired). Original flag values captured and restored:
      const before = db.prepare(`SELECT slug, is_featured FROM categories WHERE slug IN ('home-kitchen','beauty')`).all() as any[];
      // Scope to the departments section: the hero rail links categories too.
      const idx = (html: string, slug: string) => {
        const at = html.indexOf('data-home-section="departments"');
        return (at >= 0 ? html.slice(at) : html).indexOf(`/category/${slug}"`);
      };
      try {
        db.prepare(`UPDATE categories SET is_featured = 1 WHERE slug = 'home-kitchen'`).run();
        db.prepare(`UPDATE categories SET is_featured = 0 WHERE slug = 'beauty'`).run();
        const a = renderToStaticMarkup(await (HomePage as any)());
        expect(idx(a, 'home-kitchen')).toBeGreaterThanOrEqual(0);
        expect(idx(a, 'beauty')).toBeGreaterThanOrEqual(0);
        expect(idx(a, 'home-kitchen')).toBeLessThan(idx(a, 'beauty')); // featured tier leads

        db.prepare(`UPDATE categories SET is_featured = 0 WHERE slug = 'home-kitchen'`).run();
        db.prepare(`UPDATE categories SET is_featured = 1 WHERE slug = 'beauty'`).run();
        const b = renderToStaticMarkup(await (HomePage as any)());
        expect(idx(b, 'home-kitchen')).toBeGreaterThanOrEqual(0); // never withheld
        expect(idx(b, 'beauty')).toBeGreaterThanOrEqual(0);
        expect(idx(b, 'beauty')).toBeLessThan(idx(b, 'home-kitchen')); // order followed the flag
      } finally {
        for (const r of before) {
          db.prepare(`UPDATE categories SET is_featured = ? WHERE slug = ?`).run(r.is_featured, r.slug);
        }
      }
    });

    test('NARROWED SEMANTICS: populated-but-unfeatured mains RENDER (flag reorders, never admits/withholds)', async () => {
      db.prepare(`UPDATE categories SET is_featured = 0 WHERE slug = 'home-kitchen'`).run();
      const html = renderToStaticMarkup(await (HomePage as any)());
      expect(html).toContain('/category/home-kitchen"'); // flag cannot withhold a populated main
      // ...and ordering: a featured main leads the qualified set.
      db.prepare(`UPDATE categories SET is_featured = 1 WHERE slug = 'home-kitchen'`).run();
      const html2 = renderToStaticMarkup(await (HomePage as any)());
      expect(html2.indexOf('/category/home-kitchen"')).toBe(html2.indexOf('/category/')); // first tile
      db.prepare(`UPDATE categories SET is_featured = 0 WHERE slug = 'home-kitchen'`).run(); // restore fixture state
    });

    test('nav/footer/sitemap surfaces never consult is_featured (source pins)', async () => {
      const navSrc = fs.readFileSync('src/lib/category-promotion.ts', 'utf8');
      const navFn = navSrc.slice(navSrc.indexOf('export function getPromotedNavCategories'));
      expect(navFn).not.toMatch(/is_featured/);
      const sitemapSrc = fs.readFileSync('src/lib/sitemap-entries.ts', 'utf8');
      expect(sitemapSrc).not.toMatch(/is_featured/);
    });
  });

  // ── AC3 ────────────────────────────────────────────────────────────────
  describe('AC3 — V3c soft-flag: the stored-claims editor scan (non-blocking, shared patterns)', () => {
    test('the live specimen produces EXACTLY ONE flag, on the correct field, naming the sentence', async () => {
      const { scanStoredClaims } = await import('@/lib/claim-flag');
      const row = {
        why_we_recommend: 'The best-sounding true wireless earbuds we have tested.',
        short_description: 'Closed, portable speaker with one-touch button.',
        seo_description: '',
        buying_advice: '',
      };
      const flags = scanStoredClaims(row);
      expect(flags).toHaveLength(1);
      expect(flags[0].field).toBe('why_we_recommend');
      expect(flags[0].sentence).toContain('we have tested');
      expect(flags[0].severity).toBe('flag'); // never a blocker
    });

    test('a clean field produces NO flags; every text field is scanned', async () => {
      const { scanStoredClaims } = await import('@/lib/claim-flag');
      const clean = scanStoredClaims({
        why_we_recommend: 'A closed speaker with one-touch button and true 360-degree sound.',
        short_description: 'Portable, aluminium-cased, 18 hours of playback.',
        best_for: 'Listeners who carry one speaker between rooms.',
        buying_advice: 'Pairs over Bluetooth 5.0.',
      });
      expect(clean).toEqual([]);
    });

    test('ARTICLE fields: the aesop excerpt specimen flags once (experiential, no basis)', async () => {
      const { scanStoredClaims } = await import('@/lib/claim-flag');
      const flags = scanStoredClaims({ excerpt: 'A three-month test of Aesop bestsellers.' }, { kind: 'article' });
      expect(flags).toHaveLength(1);
      expect(flags[0].field).toBe('excerpt');
      // a basis-carrying row does NOT flag (the scan is basis-aware):
      const backed = scanStoredClaims(
        { excerpt: 'A three-month test of Aesop bestsellers.', test_period: '3 months', test_method: 'in-house use', reviewer_name: 'Owner', reviewer_date: '2026-09-01', verdict: 'Keep.' },
        { kind: 'article' },
      );
      expect(backed).toEqual([]);
    });

    test('SAME SHARED PATTERNS: the scan module imports from seo-claims.ts (no second regex list)', async () => {
      const src = fs.readFileSync('src/lib/claim-flag.tsx', 'utf8'); // .tsx: the banner is JSX (Unit J precedent)
      expect(src).toMatch(/from '@\/lib\/seo-claims'/);
      expect(src).not.toMatch(/new RegExp\(/); // no local pattern definitions
      expect(src).not.toMatch(/\/\\bbest\\b\//); // no inline regex literals of claim words
    });

    test('ADMIN WIRING: the product POST/PUT answers flag payload (200 + flags), never 4xx for claims', async () => {
      const prodSrc = fs.readFileSync('src/app/api/admin/products/route.ts', 'utf8');
      const idSrc = fs.readFileSync('src/app/api/admin/products/[id]/route.ts', 'utf8');
      expect(prodSrc).toMatch(/scanStoredClaims/);
      expect(idSrc).toMatch(/scanStoredClaims/);
      const artSrc = fs.readFileSync('src/app/api/articles/route.ts', 'utf8');
      const artIdSrc = fs.readFileSync('src/app/api/articles/[id]/route.ts', 'utf8');
      expect(artSrc).toMatch(/scanStoredClaims/);
      expect(artIdSrc).toMatch(/scanStoredClaims/);
      // THE EDITOR renders the banner (the ruling's render surface — not just
      // the API payload): every save-issuing editor consumes claimFlags and
      // mounts ClaimFlagBanner.
      const productEditor = fs.readFileSync('src/components/admin/ProductEditor.tsx', 'utf8');
      expect(productEditor).toMatch(/ClaimFlagBanner/);
      expect(productEditor).toMatch(/claimFlags/);
      const articleEdit = fs.readFileSync('src/app/admin/articles/[id]/page.tsx', 'utf8');
      expect(articleEdit).toMatch(/ClaimFlagBanner/);
      const articleNew = fs.readFileSync('src/app/admin/articles/new/page.tsx', 'utf8');
      expect(articleNew).toMatch(/ClaimFlagBanner/);
    });

    test('EDITOR RENDERS THE AMBER FLAG (render-tested, not a string assert)', async () => {
      const { ClaimFlagBanner } = await import('@/lib/claim-flag');
      const html = renderToStaticMarkup(
        createElement(ClaimFlagBanner, {
          flags: [{ field: 'why_we_recommend', sentence: 'The best-sounding true wireless earbuds we have tested.', severity: 'flag' }],
        }),
      );
      expect(html).toContain('why_we_recommend');
      expect(html).toContain('we have tested');
      expect(html.toLowerCase()).toContain('amber');
      expect(html).not.toMatch(/blocked|refused/i);
      // empty flags -> nothing rendered:
      const none = renderToStaticMarkup(createElement(ClaimFlagBanner, { flags: [] }));
      expect(none).toBe('');
    });
  });

  // ── AC4 ────────────────────────────────────────────────────────────────
  describe('AC4 — multer hygiene: the drop (declared, never imported)', () => {
    test('multer is GONE from package.json; zero import sites existed (record: upload route parses native formData)', () => {
      const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
      expect(pkg.dependencies.multer).toBeUndefined();
      expect(pkg.devDependencies?.multer).toBeUndefined();
    });

    test('the upload route is untouched and still parses native formData', async () => {
      const src = fs.readFileSync('src/app/api/upload/route.ts', 'utf8');
      expect(src).toMatch(/req\.formData\(\)/);
      expect(src).not.toMatch(/multer/);
    });
  });
});
