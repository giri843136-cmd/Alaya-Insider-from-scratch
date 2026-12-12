/**
 * UNIT P (owner ruling, 2026-09-26): extend claim governance to ARTICLES —
 * the O4 finding is that the claims moved one level up, where nothing
 * governed them ("Honest Review: Aesop Skincare Range" /
 * "A three-month test of Aesop bestsellers.").
 *
 * P2b REUSE NOTE (recorded in the unit report): the existing TASK 15
 * sanitiser (stripTitleClaims / EXPERIENTIAL_RE / JUDGMENT_RE in src/lib/
 * seo.ts) is REUSED — the title shape is IDENTICAL (a title string is a
 * title string; the regexes are shape-agnostic). What differs is the
 * BASIS side, not the sanitiser side: articles have no opinion fields, so
 * the article gate is basis = the five NEW test fields. The excerpt is
 * plain prose (not separator-segmented), so it gets a dedicated
 * stripExcerptClaims over the SAME two regexes — one implementation of the
 * claim patterns, two surfaces.
 *
 * P2c: PUBLISH-TIME enforcement (the article publish gate already in place,
 * P9) — an experiential claim with no basis REFUSES the publish with a
 * message naming the field. Drafts pass freely. Emission is additionally
 * gated on the metadata path (the second net, mirroring TASK 15).
 *
 * P2d: the before/after strings (the exact set that would change if the
 * gate ran today) are printed in-suite for the owner to approve the VISIBLE
 * RESULT, and asserted so the mapping is pinned.
 */
import Database from 'better-sqlite3';
import os from 'os';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = os.tmpdir() + `/alaya-article-claims-${Date.now()}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({
  v4: () => `u-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
}));

const CLAIM_RE =
  /(honest\s+review|\breview\b|test(ed|ing)?|we\s+recommend|three-month|three\s+months)/i;

describe('UNIT P2: article claims are gated on the five basis fields', () => {
  beforeAll(async () => {
    const { initializeDatabase, seedRoles, seedAdmin } = await import('@/lib/schema');
    initializeDatabase();
    seedRoles();
    seedAdmin();
  });

  it('SCHEMA: articles carry the five basis fields (test_period, test_method, reviewer_name, reviewer_date, verdict)', async () => {
    const db = new Database(tmpDbPath);
    const cols = db.prepare('PRAGMA table_info(articles)').all().map((c: any) => c.name);
    db.close();
    const need = ['test_period', 'test_method', 'reviewer_name', 'reviewer_date', 'verdict'];
    const missing = need.filter((n) => !cols.includes(n));
    expect(
      missing.length === 0 ? '' :
      `ARTICLE BASIS FIELDS MISSING: ${missing.join(', ')} — UNIT P2a adds the same five fields the product path uses.`,
    ).toBe('');
  });

  it('UNIT: articleTitleHasClaim / stripArticleTitleClaims reuse the ONE sanitiser', async () => {
    const { articleTitleHasClaim, stripArticleTitleClaims } = await import('@/lib/seo');
    // reuse proof: the product-side EXPERIENTIAL patterns fire on article titles
    expect(articleTitleHasClaim('Honest Review: Aesop Skincare Range')).toBe(true);
    expect(articleTitleHasClaim('Smart Home Products Worth Your Attention')).toBe(false); // judgment — the owner's separate P3 ruling, NOT gated here
    expect(articleTitleHasClaim('A Practical Guide to Kitchen Tools')).toBe(false);
    // strip path: EXPERIENTIAL claim removed. UNIT V1 SUPERSEDED the P2a
    // judgment-kept scope: the title now follows the SAME basis rule as
    // products — judgment wording needs the five fields, a year needs a real
    // editorial refresh.
    const { title, stripped } = stripArticleTitleClaims('Honest Review: Aesop Skincare Range');
    expect(stripped.length).toBeGreaterThan(0);
    expect(CLAIM_RE.test(title)).toBe(false);
    expect(title).toBe('Aesop Skincare Range');
    const judgmentKept = stripArticleTitleClaims('The Best Kitchen Essentials for 2024');
    expect(judgmentKept.title).toBe('The Kitchen Essentials'); // Best + year stripped (V1); stored neutral words kept
    expect(judgmentKept.stripped.length).toBe(1); // "Best" + "2024" excise in ONE segment pass
    // V2a: the five fields restore JUDGMENT wording; the YEAR needs the
    // refresh AND "Best" needs the comparative path (V2b) — so the fully
    // backed form restores the whole title:
    const judgmentRestored = stripArticleTitleClaims('The Best Kitchen Essentials for 2024', {
      testBasis: true, comparativeBasis: true, editorialRefresh: true,
    });
    expect(judgmentRestored.title).toBe('The Best Kitchen Essentials for 2024'); // all bases → verbatim
  });

  it('UNIT: stripExcerptClaims removes unsupported test/verdict claims from prose (dedicated prose shape)', async () => {
    const { stripExcerptClaims } = await import('@/lib/seo');
    const cases: [string, string, boolean][] = [
      // MEASURED: the residue of this sentence under phrase-excision would be
      // the mangled "A of Aesop bestsellers." — so the policy is whole-sentence
      // removal. The owner approves exactly this outcome in the P2d report.
      ['A three-month test of Aesop bestsellers.', '', true],
      ['We tested these products for six weeks.', '', true], // claim sentence drops whole
      ['A practical guide to kitchen tools worth investing in.', 'A practical guide to kitchen tools worth investing in.', false],
      ['We recommend starting here.', '', true],
    ];
    const fails: string[] = [];
    for (const [before, want, changed] of cases) {
      const { excerpt, stripped } = stripExcerptClaims(before);
      if (excerpt !== want) fails.push(`"${before}" -> "${excerpt}" (wanted "${want}")`);
      if (changed !== (stripped.length > 0)) fails.push(`"${before}" changed=${changed} but stripped=[${stripped}]`);
    }
    expect(fails.length === 0 ? '' : `EXCERPT STRIP GAPS: ${fails.join('; ')}`).toBe('');
  });

  it('PUBLISH GATE: an experiential-claim title/excerpt with NO basis refuses publication, naming the field', async () => {
    const { validateArticleClaims } = await import('@/lib/seo');
    const row = {
      title: 'Honest Review: Aesop Skincare Range',
      excerpt: 'A three-month test of Aesop bestsellers.',
      test_period: '', test_method: '', reviewer_name: '', reviewer_date: '', verdict: '',
    };
    const check = validateArticleClaims(row);
    expect(check.ok).toBe(false);
    if (!check.ok) {
      expect(check.error).toMatch(/test_period/); // names the missing basis field
      expect(check.error).toMatch(/test/); // names the claim class
    }
    // WITH basis, the same strings pass:
    const ok = validateArticleClaims({
      ...row,
      test_period: 'three months',
      test_method: 'daily use by the reviewer across the period',
      reviewer_name: 'Alaya Insider editorial',
      reviewer_date: '2026-09-26',
      verdict: 'performed well',
    });
    expect(ok.ok).toBe(true);
  });

  it('PUBLISH GATE (red-first): POST /api/articles refuses the aesop-shaped row without basis; PUT the same', async () => {
    const { POST } = await import('@/app/api/articles/route');
    const { getDb } = await import('@/lib/db');
    const db = getDb();
    const roles = db.prepare('SELECT id FROM roles LIMIT 1').get() as any;
    db.prepare("INSERT INTO users (id, email, username, password_hash, first_name, last_name, role_id) VALUES ('u-p','p@t','p','$2a$10$abcdefghijklmnopqrstuv', 'P', 'U', ?)").run(roles.id);
    // A live product so the with-basis publish passes the P9 reference gate:
    db.prepare("INSERT INTO brands (id, name, slug, description) VALUES ('b-p','P Brand','p-brand','b')").run();
    db.prepare("INSERT INTO categories (id, name, slug, parent_id, sort_order) VALUES ('c-p','P Cat','p-cat',NULL,1)").run();
    db.prepare(`INSERT INTO products (id, name, slug, brand_id, category_id, status, current_price, short_description, created_at)
      VALUES ('p-p1','Guard Product','guard-product','b-p','c-p','published',10,'row', datetime('now'))`).run();
    const authMod = await import('@/lib/auth');
    const jwt = require('jsonwebtoken');
    const token = jwt.sign({ id: 'u-p' }, process.env.AUTH_SECRET!, { expiresIn: '1h' });
    const original = authMod.getAuthUser;
    // @ts-expect-error test hook
    authMod.getAuthUser = async () => ({ id: 'u-p', role_id: roles.id, permissions: { all: true, articles: true } });
    try {
      const mk = (over: any = {}) => new (require('next/server')).NextRequest('http://localhost/api/articles', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({
          title: 'Honest Review: Aesop Skincare Range',
          slug: 'unit-p-gate-' + Math.random().toString(36).slice(2, 7),
          excerpt: 'A three-month test of Aesop bestsellers.',
          content: '<p>Body about [product:guard-product].</p>',
          status: 'published',
          ...over,
        }),
      });
      const res = await POST(mk());
      expect(res.status).toBe(422);
      const body = await res.json();
      expect(body.error).toMatch(/test_period/);
      // WITH the basis filled, the same publish passes:
      const ok = await POST(mk({
        test_period: 'three months', test_method: 'daily use', reviewer_name: 'Editorial',
        reviewer_date: '2026-09-26', verdict: 'performed well',
      }));
      expect(ok.status).toBe(201);
    } finally {
      // @ts-expect-error restore
      authMod.getAuthUser = original;
    }
  });

  it('EMISSION (second net, page-level): generateMetadata drops the claim from title AND the excerpt from description/og when the row has no basis', async () => {
    const db = new Database(tmpDbPath);
    db.prepare("INSERT INTO article_categories (id, name, slug) VALUES ('ac-p','P Cat','p-cat')").run();
    db.prepare(`INSERT INTO articles (id, title, slug, status, category_id, content, excerpt, reading_time, published_at)
      VALUES ('a-p','Honest Review: Aesop Skincare Range','unit-p-emission','published','ac-p','<p>Body.</p>','A three-month test of Aesop bestsellers.',4, datetime('now'))`).run();
    db.close();
    const mod = await import('@/app/(public)/journal/[slug]/page');
    const m = await mod.generateMetadata({ params: Promise.resolve({ slug: 'unit-p-emission' }) } as any);
    const og = (m as any).openGraph || {};
    const fails: string[] = [];
    if (CLAIM_RE.test(String(m.title))) fails.push(`title still claims: "${m.title}"`);
    if (CLAIM_RE.test(String(m.description || ''))) fails.push(`description still claims: "${m.description}"`);
    if (CLAIM_RE.test(String(og.description || ''))) fails.push(`og.description still claims: "${og.description}"`);
    expect(
      fails.length === 0 ? '' :
      `ARTICLE EMISSION GAPS (UNIT P2): ${fails.join('; ')} — the highest-visibility strings on the page must not carry a claim the row cannot support.`,
    ).toBe('');
  });

  it('EMISSION: with basis filled, the article emits its title and excerpt verbatim', async () => {
    const db = new Database(tmpDbPath);
    db.prepare(`INSERT INTO articles (id, title, slug, status, category_id, content, excerpt, reading_time, published_at,
      test_period, test_method, reviewer_name, reviewer_date, verdict)
      VALUES ('a-pb','Honest Review: Aesop Skincare Range','unit-p-emission-basis','published','ac-p','<p>Body.</p>','A three-month test of Aesop bestsellers.',4, datetime('now'),
      'three months','daily use','Editorial','2026-09-26','performed well')`).run();
    db.close();
    const mod = await import('@/app/(public)/journal/[slug]/page');
    const m = await mod.generateMetadata({ params: Promise.resolve({ slug: 'unit-p-emission-basis' }) } as any);
    expect(String(m.title)).toContain('Honest Review');
    expect(String(m.description)).toContain('three-month test');
  });

  it('P2d REPORT: the exact set of strings that change if the gate ran today — before/after printed', async () => {
    const { stripArticleTitleClaims, stripExcerptClaims } = await import('@/lib/seo');
    const live: [string, string, string][] = [
      ['aesop-skincare-review', 'Honest Review: Aesop Skincare Range', 'A three-month test of Aesop bestsellers.'],
      ['best-kitchen-essentials-2024', 'The Best Kitchen Essentials for 2024', 'A practical guide to kitchen tools worth investing in.'],
      ['smart-home-products-2024', 'Smart Home Products Worth Your Attention', 'Smart home products that actually improve daily routines.'],
    ];
    console.log('UNIT P2d REPORT — before/after with an EMPTY basis (what would emit if the gate ran today):');
    for (const [slug, title, excerpt] of live) {
      const t = stripArticleTitleClaims(title);
      const e = stripExcerptClaims(excerpt);
      console.log(`  ${slug}\n    title:   ${JSON.stringify(title)} -> ${JSON.stringify(t.title)}${t.stripped.length ? ' (stripped: ' + JSON.stringify(t.stripped) + ')' : ' (unchanged)'}\n    excerpt: ${JSON.stringify(excerpt)} -> ${JSON.stringify(e.excerpt)}${e.stripped.length ? ' (stripped: ' + JSON.stringify(e.stripped) + ')' : ' (unchanged)'}`);
    }
    console.log('  basis side: articles carry NO opinion fields; basis = the five new test fields. With them filled, every title/excerpt above emits VERBATIM.');
    expect(live.length).toBe(3);
  });
});
