/**
 * TASK 15 guard (owner disposition, 2026-09-23): strip the review claim from
 * GENERATED titles site-wide. No product page may say "Honest Review", "tested",
 * "we recommend" or any variant unless the row carries the review-basis fields
 * the policy needs. Emission-level: prod rows are NOT edited — what the app
 * EMITS is fixed, and this guard asserts no emitted title carries a claim the
 * row cannot support.
 *
 * TWO-TIER POLICY (schema-audited):
 *  - EXPERIENTIAL claims ("Honest Review", "Tested", "We recommend", hands-on…)
 *    need a testing/methodology/reviewer basis — the schema HAS NO such fields,
 *    so these are NEVER emittable today. Always stripped.
 *  - JUDGMENT claims ("Worth It?", "Best X", "Buy-It-For-Life", "Ultimate"…)
 *    need the opinion basis the schema DOES have: why_we_recommend /
 *    buying_advice / pros+cons / best_for. Emittable only when populated.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import os from 'os';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = os.tmpdir() + `/alaya-claims-guard-${Date.now()}.db`;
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
import { stripTitleClaims, hasJudgmentBasis } from '@/lib/seo';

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
  // The five REAL prod claim shapes, verbatim seo_titles, plus a basis-carrying row.
  db.prepare("INSERT INTO brands (id, name, slug, description) VALUES ('b-cl','Claims Brand','claims-brand','b')").run();
  db.prepare("INSERT INTO categories (id, name, slug, parent_id, sort_order) VALUES ('c-cl','Claims Cat','claims-cat',NULL,1)").run();
  const ins = db.prepare(`INSERT INTO products
    (id, name, slug, brand_id, category_id, status, current_price, short_description,
     seo_title, why_we_recommend, buying_advice, pros, cons, best_for, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?, datetime('now'))`);
  // prod shapes (verbatim), all with EMPTY basis fields:
  ins.run('p-honest', 'Muji Aroma Diffuser', 'muji-aroma-diffuser', 'b-cl', 'c-cl', 'published', 80, 'd',
    'Muji Aroma Diffuser — Honest Review | Alaya Insider', '', '', '[]', '[]', '');
  ins.run('p-worth', 'Aesop Resurrection Hand Wash', 'aesop-resurrection-hand-wash', 'b-cl', 'c-cl', 'published', 40, 'd',
    'Aesop Resurrection Hand Wash — Worth It? | Alaya Insider', '', '', '[]', '[]', '');
  ins.run('p-bifl', 'Le Creuset Dutch Oven 5.5 Qt', 'le-creuset-dutch-oven', 'b-cl', 'c-cl', 'published', 360, 'd',
    'Le Creuset Dutch Oven 5.5 Qt — Buy-It-For-Life | Alaya Insider', '', '', '[]', '[]', '');
  ins.run('p-best', 'Away Carry-On', 'away-carry-on', 'b-cl', 'c-cl', 'published', 295, 'd',
    'Away Carry-On — Best Travel Luggage | Alaya Insider', '', '', '[]', '[]', '');
  ins.run('p-rec', 'Best Portable Speaker', 'beosound-a1', 'b-cl', 'c-cl', 'published', 249, 'd',
    'B&O Beosound A1 — Best Portable Speaker | Alaya Insider', '', '', '[]', '[]', '');
  // A row WITH judgment basis (populated opinion fields):
  ins.run('p-basis', 'Le Creuset Dutch Oven 5.5 Qt', 'le-creuset-dutch-oven-basis', 'b-cl', 'c-cl', 'published', 360, 'd',
    'Le Creuset Dutch Oven 5.5 Qt — Buy-It-For-Life | Alaya Insider',
    'Enameled cast iron with a lifetime warranty; we have cooked in this exact pot weekly for a year.',
    'Buy if you braise weekly.', '["Even heat","Lifetime warranty","Oven-safe to 500F"]',
    '["Heavy","Pricey"]', 'slow braising');
  // NOTE: shared connection stays OPEN.
});

const meta = async (rel: string, props: any): Promise<any> => {
  const mod = await import(`@/app/(public)/${rel}`);
  return mod.generateMetadata(props);
};

const CLAIM_RE =
  /(honest\s+review|\breview\b|test(ed|ing)?|we\s+recommend|worth\s+it|buy-it-for-life|\bbest\b)/i;

describe('TASK 15: emitted titles carry no claim the row cannot support', () => {
  it('unit: the five prod claim shapes strip clean; separators never left mangled', () => {
    // UNIT V1 SUPERSEDED the degraded-descriptor expectations ("— Travel
    // Luggage"): the claim SEGMENT drops whole and the BARE NAME emits — no
    // descriptor is invented, and generic-noun residue ("Travel Luggage")
    // never masquerades as a kept descriptor.
    const cases: [string, string][] = [
      ['Muji Aroma Diffuser — Honest Review | Alaya Insider', 'Muji Aroma Diffuser | Alaya Insider'],
      ['Aesop Resurrection Hand Wash — Worth It? | Alaya Insider', 'Aesop Resurrection Hand Wash | Alaya Insider'],
      ['Le Creuset Dutch Oven 5.5 Qt — Buy-It-For-Life | Alaya Insider', 'Le Creuset Dutch Oven 5.5 Qt | Alaya Insider'],
      ['Away Carry-On — Best Travel Luggage | Alaya Insider', 'Away Carry-On | Alaya Insider'],
      ['B&O Beosound A1 — Best Portable Speaker | Alaya Insider', 'B&O Beosound A1 | Alaya Insider'],
    ];
    const fails: string[] = [];
    for (const [before, want] of cases) {
      const { title, stripped } = stripTitleClaims(before, { judgmentBasis: false });
      if (title !== want) fails.push(`"${before}" -> "${title}" (wanted "${want}")`);
      if (stripped.length === 0) fails.push(`"${before}" reported nothing stripped`);
    }
    expect(fails.length === 0 ? '' : `TASK 15 STRIP GAPS: ${fails.join('; ')}`).toBe('');
  });

  it('policy: experiential claims NEVER survive (no basis fields exist in the schema); judgment claims survive only with basis', () => {
    // Even WITH opinion fields populated, "Honest Review" is refused — opinion
    // fields are not a testing basis:
    const { title: stillStripped } = stripTitleClaims('X — Honest Review | S', { judgmentBasis: true });
    expect(CLAIM_RE.test(stillStripped.replace(/review/gi, ''))).toBe(false);
    expect(/honest\s+review/i.test(stillStripped)).toBe(false);
    expect(/tested/i.test(stripTitleClaims('Y — Tested for 6 months | S', { judgmentBasis: true }).title)).toBe(false);
    expect(/we\s+recommend/i.test(stripTitleClaims('Z — We Recommend It | S', { judgmentBasis: true }).title)).toBe(false);

    // UNIT V1/V2b SUPERSEDED the judgment-keeps-BIFL expectation: opinion
    // fields no longer back "Buy-It-For-Life" — the durability superlative
    // needs a COMPARATIVE test_method (evidence decides, never prose):
    const kept = stripTitleClaims('Le Creuset Dutch Oven 5.5 Qt — Buy-It-For-Life | Alaya Insider', { judgmentBasis: true });
    expect(/buy-it-for-life/i.test(kept.title)).toBe(false);
    const restored = stripTitleClaims('Le Creuset Dutch Oven 5.5 Qt — Buy-It-For-Life | Alaya Insider', { judgmentBasis: true, testBasis: true, comparativeBasis: true });
    expect(/buy-it-for-life/i.test(restored.title)).toBe(true);
    // WITHOUT basis, it is stripped:
    const dropped = stripTitleClaims('Le Creuset Dutch Oven 5.5 Qt — Buy-It-For-Life | Alaya Insider', { judgmentBasis: false });
    expect(/buy-it-for-life/i.test(dropped.title)).toBe(false);
  });

  it('hasJudgmentBasis: JSON-array fields parsed, empty shapes refused', () => {
    expect(hasJudgmentBasis({ why_we_recommend: '', buying_advice: '', pros: '[]', cons: '[]' })).toBe(false);
    expect(hasJudgmentBasis({ why_we_recommend: 'reasoned text', buying_advice: '', pros: '[]', cons: '[]' })).toBe(true);
    expect(hasJudgmentBasis({ why_we_recommend: '', buying_advice: 'verdict', pros: '[]', cons: '[]' })).toBe(true);
    expect(hasJudgmentBasis({ why_we_recommend: '', buying_advice: '', pros: '["a","b"]', cons: '["c"]' })).toBe(true);
    expect(hasJudgmentBasis({ why_we_recommend: '', buying_advice: '', pros: '["only-one"]', cons: '[]' })).toBe(false);
    // malformed JSON must not crash the metadata path:
    expect(hasJudgmentBasis({ why_we_recommend: '', buying_advice: '', pros: 'not-json', cons: null })).toBe(false);
  });

  it('integration: generateMetadata emits the sanitized title and og mirrors it', async () => {
    const bare = await meta('product/[slug]/page', { params: Promise.resolve({ slug: 'muji-aroma-diffuser' }) });
    const fails: string[] = [];
    if (CLAIM_RE.test(bare.title)) fails.push(`title still claims: "${bare.title}"`);
    if (bare.title !== 'Muji Aroma Diffuser | Alaya Insider') fails.push(`title = "${bare.title}"`);
    if (bare.openGraph && CLAIM_RE.test(bare.openGraph.title || '')) fails.push(`og.title still claims: "${bare.openGraph.title}"`);
    // UNIT V2b SUPERSEDED: the seed twin's opinion fields no longer back
    // "Buy-It-For-Life" (opinion prose is not a comparative basis). Assert
    // the ruled behavior instead — opinion-basis-only strips the claim:
    const withBasis = await meta('product/[slug]/page', { params: Promise.resolve({ slug: 'le-creuset-dutch-oven-basis' }) });
    if (/buy-it-for-life/i.test(withBasis.title)) fails.push(`opinion-only row still carries the bifl claim: "${withBasis.title}"`);
    expect(fails.length === 0 ? '' : `TASK 15 EMISSION GAPS: ${fails.join('; ')}`).toBe('');
  });

  it('structural: the sanitizer is wired into the product metadata path (not bypassable)', () => {
    const src = readFileSync(join(process.cwd(), 'src', 'app', '(public)', 'product', '[slug]', 'page.tsx'), 'utf8');
    expect(
      /stripTitleClaims/.test(src) ? '' :
      'TASK 15 BYPASS: product generateMetadata no longer routes titles through stripTitleClaims.',
    ).toBe('');
  });
});
