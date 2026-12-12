/**
 * CONDITIONAL POPULARITY SUBTITLE (owner UNIT M, 2026-09-26) + the M3
 * never-public-click-count guard.
 *
 * RULING M1: "Establish the production fact first: the owner's admin paste
 * showed Clicks 0 on all 20 rows. State from the test environment what the
 * subtitle implies when every promoted row has click_count 0, and confirm
 * whether sort=popular is today an unstable tie-break that renders as
 * created_at order."
 *   TEST-ENV FACT: with every promoted row at click_count 0,
 *   `ORDER BY p.click_count DESC` has no ordering information left — SQLite
 *   returns the tied rows in scan order, which for this query is the
 *   created_at DESC insertion/scan order. The subtitle
 *   "Products our readers are loving right now" therefore asserted a
 *   popularity the ordering could not evidence. (Proven live by
 *   task18-click-durability's own test: rows created in order
 *   trend-two → trend-one render in trend-one → trend-two order at all-zero
 *   click_count.)
 *
 * RULING M2: "Make the subtitle CONDITIONAL, not permanent: when promoted
 * rows carry real click counts, a claim the data supports; when they do not,
 * a neutral editorial line. The owner supplies both strings; invent
 * neither." → The mechanism ships; the seed NO LONGER carries the
 * unverifiable claim; the two strings are OWNER-TO-PASTE placeholders until
 * the owner supplies them. The page renders the owner's old string only as
 * an explicit UNBACKED interim default (it is the current live copy — kept
 * visible, marked in code, never stored in a seed).
 *
 * RULING M3: "Never render a numeric click count publicly." Homepage and
 * /products read the shared public allow-list, which already excludes
 * click/view counters; this suite now pins that guarantee permanently.
 */
import Database from 'better-sqlite3';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import os from 'os';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = os.tmpdir() + `/alaya-trending-subtitle-${Date.now()}.db`;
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

describe('UNIT M: the popularity claim is conditional on evidence', () => {
  let homeHtml0 = '';

  beforeAll(async () => {
    const { initializeDatabase, seedRoles, seedAdmin, seedHomepageSections } =
      await import('@/lib/schema');
    initializeDatabase();
    seedRoles();
    seedAdmin();
    seedHomepageSections();

    const db = new Database(tmpDbPath);
    // UNIT W UPDATE (2026-09-28): beauty is now one of the owner's 15 target
    // mains (created by initializeDatabase's reconciliation) — resolve it
    // instead of blind-inserting.
    db.prepare(
      `INSERT INTO categories (id, name, slug, parent_id, sort_order)
       SELECT 'c-beauty', 'Beauty', 'beauty', NULL, 1
       WHERE NOT EXISTS (SELECT 1 FROM categories WHERE slug = 'beauty')`,
    ).run();
    // products FK-reference the RESOLVED id — hard-coded 'c-beauty' only
    // exists when the fixture itself created the row.
    const beautyId = (db.prepare(`SELECT id FROM categories WHERE slug = 'beauty'`).get() as any).id;
    db.prepare("INSERT OR IGNORE INTO brands (id, name, slug, description) VALUES ('b-1','Guard Brand','guard-brand','brand')").run();
    const ins = db.prepare(`INSERT INTO products
      (id, name, slug, brand_id, category_id, status, current_price, short_description, is_trending, click_count, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?, datetime('now'))`);
    // is_trending rows created BACKWARDS on purpose: proves all-zero clicks
    // render in creation order (the unstable tie-break, M1's confirmation).
    ins.run('p-t2', 'Guard Trend Two', 'guard-trend-two', 'b-1', beautyId, 'published', 110, 'row', 1, 0);
    ins.run('p-t1', 'Guard Trend One', 'guard-trend-one', 'b-1', beautyId, 'published', 100, 'row', 1, 0);
    db.close();

    const HomePage = (await import('@/app/(public)/page')).default;
    homeHtml0 = renderToStaticMarkup(await (HomePage as any)());
  });

  it('M1 evidence: the TRENDING section renders the neutral line when promoted rows carry zero clicks', () => {
    expect(homeHtml0).toContain('/product/guard-trend-one'); // the section still renders its curated rows
    expect(
      homeHtml0.includes('Products our readers are loving right now')
        ? 'POPULARITY CLAIM WITHOUT EVIDENCE: every promoted row has click_count 0, yet the subtitle asserts reader popularity (the D2 finding). The subtitle must be conditional on real click data (UNIT M item 2).'
        : '',
    ).toBe('');
  });

  it('M2: with REAL click counts, the subtitle renders the owner evidence string and /products orders by the clicks', async () => {
    const db = new Database(tmpDbPath);
    db.prepare("UPDATE products SET click_count = 7 WHERE id = 'p-t1'").run();
    db.prepare("UPDATE products SET click_count = 3 WHERE id = 'p-t2'").run();
    db.close();
    const HomePage = (await import('@/app/(public)/page')).default;
    const html = renderToStaticMarkup(await (HomePage as any)());
    // The BACKED state renders the ROW's evidence copy (owner's words from
    // homepage_sections) — never a module placeholder, never an agent string:
    expect(html).toContain('Curated picks from our editors');
    // /products?sort=popular now carries real ordering information (7 vs 3):
    const { getProductsPageData } = await import('@/lib/products-page-data');
    const ordered = (await getProductsPageData({ sort: 'popular' } as any)).products.map((p: any) => p.slug);
    expect(ordered.indexOf('guard-trend-one')).toBeLessThan(ordered.indexOf('guard-trend-two'));
  });

  it('O1 RED (current tree): no OWNER_*_PLACEHOLDER token may reach the rendered homepage', async () => {
    const HomePage = (await import('@/app/(public)/page')).default;
    const html = renderToStaticMarkup(await (HomePage as any)());
    const hits = html.match(/OWNER_[A-Z0-9_]+_PLACEHOLDER/g) || [];
    expect(
      hits.length === 0 ? '' :
      `PLACEHOLDER TOKEN REACHES VISITORS: ${hits.join(', ')} rendered on the homepage (prod-measured 2026-09-26: the string appears in the HTML AND the flight payload under Trending Picks). A token shown to visitors reads as a broken site — when the owner copy is unset, NO subtitle node may render (UNIT O item 1).`,
    ).toBe('');
  });

  it('O1: the unset state renders NO subtitle element under the Trending heading — not a token, not an empty node', async () => {
    // Prod shape: the row carries ONLY the old claim in subtitle (which must
    // stay suppressed without click data) and NO subtitle_neutral — so the
    // unset state must render no <p> under the heading at all.
    const db = new Database(tmpDbPath);
    db.prepare('UPDATE products SET click_count = 0').run(); // deterministic: zero-click state
    db.prepare("UPDATE homepage_sections SET content = ? WHERE section_key = 'trending'")
      .run(JSON.stringify({ subtitle: 'Products our readers are loving right now' }));
    db.close();
    const HomePage = (await import('@/app/(public)/page')).default;
    const html = renderToStaticMarkup(await (HomePage as any)());
    const violation =
      /Trending Picks<\/h2>\s*<p[\s>]/.test(html)
        ? 'UNSET STATE RENDERS A SUBTITLE NODE: a <p> appears directly under the Trending Picks heading while the owner copy is unset. UNIT O item 1: render NO subtitle node — not a token, not an empty element, not a hidden node.'
        : /OWNER_[A-Z0-9_]+_PLACEHOLDER/.test(html)
        ? 'PLACEHOLDER TOKEN in the unset state render.'
        : '';
    expect(violation).toBe('');
  });

  it('O1: no source file outside tests may carry a placeholder token (any code path)', () => {
    const { execSync } = require('child_process');
    let out = '';
    try {
      out = execSync('git grep -l -E "OWNER_[A-Z0-9_]+_PLACEHOLDER" -- src scripts', { cwd: process.cwd() }).toString().trim();
    } catch {
      out = ''; // git grep exits 1 on zero matches — that is the GOOD state
    }
    expect(
      out === '' ? '' :
      `PLACEHOLDER TOKENS IN SOURCE: ${out.split('\n').join(', ')} — placeholder strings were removed from the module (UNIT O item 1); the admin prompts for the owner copy instead.`,
    ).toBe('');
  });

  it('O1 PAGE-LEVEL WIRING (the O3c confirmation): the subtitle mechanism renders on the HOMEPAGE, not merely in a module', async () => {
    // The regression that motivated O3c: 60eac10 was green alone while the
    // page wiring was missing. This assertion binds the rendered homepage —
    // neutral state renders the row's neutral copy as the <p> directly under
    // the heading.
    const db = new Database(tmpDbPath);
    db.prepare('UPDATE products SET click_count = 0').run(); // neutral state is a zero-click state
    db.prepare("UPDATE homepage_sections SET content = ? WHERE section_key = 'trending'")
      .run(JSON.stringify({ subtitle: 'Backed-by-data line', subtitle_neutral: 'Curated picks from our editors' }));
    db.close();
    const HomePage = (await import('@/app/(public)/page')).default;
    const html = renderToStaticMarkup(await (HomePage as any)());
    // RE-POINTED BY NAME (2026-11-19 commerce pass): the band title is now an
    // <h2> whose inside is a link to the full listing ("Trending Picks ›"),
    // and the subtitle is still the <p> DIRECTLY under that heading. The law
    // (page-level wiring, not green-in-a-module) is unchanged.
    const wired =
      /Trending Picks[\s\S]{0,400}?<\/h2>\s*<p[^>]*>Curated picks from our editors<\/p>/.test(html)
        ? ''
        : 'SUBTITLE WIRING MISSING ON THE PAGE: the homepage does not render the neutral subtitle as a <p> directly under the Trending Picks heading. Green-in-a-module is not green (the 60eac10 regression class); the wiring must render.';
    expect(wired).toBe('');
  });

  it('M2 (tie-break, RE-MEASURED 2026-11-26): with equal clicks the popular key still carries no signal — ties now fall to id, not to plan order', async () => {
    const { getProductsPageData } = await import('@/lib/products-page-data');
    // Distinct created_at, equal (zero) clicks. MEASURED (correcting the
    // agent's initial assumption): SQLite used to resolve the ORDER BY tie in
    // the query plan's scan order — rowid/insertion order — which is UNSPECIFIED
    // by SQL and, on Postgres, silently different: the same catalogue listed
    // products in another order. The ordering now ends with `p.id ASC`, so ties
    // are deterministic and identical on both engines. This pin was RE-MEASURED
    // when that tiebreaker landed (the old pin failed, as designed) and now
    // asserts the new, deliberate order: p-t1 ('guard-trend-one') before p-t2.
    // The claim M2 guards is unchanged — equal clicks are still not a popularity
    // signal, whatever the tie is broken by.
    const db = new Database(tmpDbPath);
    db.prepare("UPDATE products SET click_count = 0, created_at = datetime('now', '-3600 seconds') WHERE id = 'p-t2'").run();
    db.prepare("UPDATE products SET click_count = 0, created_at = datetime('now') WHERE id = 'p-t1'").run();
    db.close();
    const tied = (await getProductsPageData({ sort: 'popular' } as any)).products.map((p: any) => p.slug);
    expect(
      tied.indexOf('guard-trend-one') < tied.indexOf('guard-trend-two')
        ? ''
        : 'TIE-BREAK PIN STALE: at equal click_count the popular ordering is no longer broken by id (' + tied.join(', ') + ') — re-measure and update the M1 statement in the ledger, or the listing order has become engine-dependent again.',
    ).toBe('');
  });

  it('M3: no numeric click count can reach the public homepage render', () => {
    const html = homeHtml0;
    const leaks = ['click_count', 'clickCount'];
    const hits = leaks.filter((k) => html.includes(k));
    expect(
      hits.length === 0 ? '' :
      `PUBLIC CLICK-COUNT LEAK: homepage HTML carries ${hits.join(', ')} — M3 forbids public numeric click counts (beacon counts are a directional signal, not a bill).`,
    ).toBe('');
  });

  it('M3: the shared public projection excludes click/view counters (both /products and /api/products read it)', async () => {
    const { PUBLIC_PRODUCT_FIELDS } = await import('@/lib/public-product');
    const banned = ['click_count', 'view_count', 'global_click_count', 'india_click_count'];
    const leaked = banned.filter((f) => (PUBLIC_PRODUCT_FIELDS as readonly string[]).includes(f));
    expect(
      leaked.length === 0 ? '' :
      `PUBLIC ALLOW-LIST LEAK: ${leaked.join(', ')} in PUBLIC_PRODUCT_FIELDS — click/view counters must never leave the server unauthenticated (M3).`,
    ).toBe('');
  });

  it('M2: the seed no longer stores the unverifiable popularity claim', async () => {
    const db = new Database(tmpDbPath);
    const row = db.prepare("SELECT content FROM homepage_sections WHERE section_key = 'trending'").get() as any;
    db.close();
    const content = JSON.parse(row.content || '{}');
    expect(
      content.subtitle && String(content.subtitle).includes('readers are loving')
        ? 'SEED STILL CARRIES THE CLAIM: the trending seed subtitle asserts reader popularity with no evidence behind it (the D2 finding). The seed must stay neutral; the claim exists only when click data backs it (UNIT M item 2).'
        : '',
    ).toBe('');
  });
});
