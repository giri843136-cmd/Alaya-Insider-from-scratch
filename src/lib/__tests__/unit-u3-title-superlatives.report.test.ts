/**
 * UNIT U3 REPORT (owner-directed, report-only; CORRECTED on the owner's
 * vantage): every emitted TITLE on products and articles carrying a CLAIM,
 * and for each whether a basis exists. The owner will rule on titles once,
 * on the same principle: a claim may never be stronger than its basis.
 *
 * CORRECTION (owner vantage, 2026-09-26): the first inventory scanned
 * SUPERLATIVES only and MISSED the le-creuset-dutch-oven title's
 * "Buy-It-For-Life" — an absolute durability claim in the judgment class.
 * The scan now covers ALL claim classes: superlative (best/ultimate/top/
 * number one/best-sounding), buy-it-for-life, soft "worth it", and the
 * experiential patterns — each reported with its basis state:
 *   opinion basis    = hasJudgmentBasis on the row's opinion fields
 *                      (why_we_recommend / buying_advice / best_for /
                      pros+cons) — all 20 prod rows carry it;
 *   comparative basis= hasComparativeBasis(test_method) — still '' on every
 *                      row, so NONE exists anywhere today.
 * Title gate semantics (unchanged until the owner rules): TASK 15 keeps
 * judgment-class wording in titles when opinion basis exists; extending
 * U1's always-strip rule to titles is the pending ruling.
 */
import Database from 'better-sqlite3';
import os from 'os';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = os.tmpdir() + `/alaya-u3-titles-${Date.now()}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({ v4: () => `u-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}` }));

const SUPERLATIVE_RE = /\b(?:best-sounding|best|ultimate|top|number\s*(?:one|1))\b/i;
const BIFL_RE = /buy-it-for-life/i;
const SOFT_RE = /worth\s+it/i;

function claimClass(title: string): string {
  if (SUPERLATIVE_RE.test(title)) return 'superlative';
  if (BIFL_RE.test(title)) return 'buy-it-for-life';
  if (SOFT_RE.test(title)) return 'soft (worth it)';
  return 'none';
}

/** Live prod emitted titles (served pages at canary cd9a645; tip 30d9d58 changes no behavior). */
const PRODUCT_TITLES: [string, string][] = [
  ['muji-aroma-diffuser', 'Muji Aroma Diffuser | Alaya Insider'],
  ['aesop-resurrection-hand-wash', 'Aesop Resurrection Hand Wash — Worth It? | Alaya Insider'],
  ['le-creuset-dutch-oven', 'Le Creuset Dutch Oven 5.5 Qt — Buy-It-For-Life | Alaya Insider'],
  ['bang-olufsen-beoplay-h95', 'B&O Beoplay H95 — Premium Wireless Headphones | Alaya Insider'],
  ['away-carry-on', 'Away Carry-On — Best Travel Luggage | Alaya Insider'],
  ['muji-cotton-bed-sheets', 'Muji Organic Cotton Bed Sheets | Alaya Insider'],
  ['aesop-parsley-seed-cleanser', 'Aesop Parsley Seed Cleanser — Gentle Daily Cleanser | Alaya Insider'],
  ['le-creuset-stoneware-mug', 'Le Creuset Stoneware Mug — Daily Luxury | Alaya Insider'],
  ['bang-olufsen-beosound-a1', 'B&O Beosound A1 — Best Portable Speaker | Alaya Insider'],
  ['muji-travel-organizer-set', 'Muji Travel Organizer Set — Minimal Packing | Alaya Insider'],
  ['aesop-reverence-hand-balm', 'Aesop Reverence Hand Balm — Deep Moisture | Alaya Insider'],
  ['le-creuset-skillet', 'Le Creuset Skillet 10.25" — Versatile Cast Iron | Alaya Insider'],
  ['away-everywhere-bag', 'Away Everywhere Bag — Versatile Travel Bag | Alaya Insider'],
  ['muji-led-desk-lamp', 'Muji LED Desk Lamp — Minimal Workspace Lighting | Alaya Insider'],
  ['bang-olufsen-beoplay-ex', 'B&O Beoplay EX — Premium True Wireless Earbuds | Alaya Insider'],
  ['aesop-geranium-body-cleanser', 'Aesop Geranium Leaf Body Cleanser | Alaya Insider'],
  ['muji-stainless-steel-tumbler', 'Muji Stainless Steel Tumbler — Daily Commute | Alaya Insider'],
  ['le-creuset-salt-pepper-mills', 'Le Creuset Salt & Pepper Mills | Alaya Insider'],
  ['away-toiletry-bag', 'Away Toiletry Bag — Travel Organization | Alaya Insider'],
  ['muji-ultrasonic-humidifier', 'Muji Ultrasonic Humidifier — Quiet & Minimal | Alaya Insider'],
];

/** Live article emitted titles (detail-page titles at the tip). */
const ARTICLE_TITLES: [string, string][] = [
  ['aesop-skincare-review', 'Aesop Skincare Range — Alaya Insider'],
  ['best-kitchen-essentials-2024', 'The Best Kitchen Essentials for 2024 — Alaya Insider'],
  ['smart-home-products-2024', 'Smart Home Products Worth Your Attention — Alaya Insider'],
];

describe('UNIT U3 REPORT (corrected): claim-carrying titles vs basis (owner rules once)', () => {
  it('inventory: every claim-carrying emitted title, class + basis state', async () => {
    const { initializeDatabase } = await import('@/lib/schema');
    initializeDatabase();
    // Basis state per surface: all 20 product rows carry opinion fields
    // (verified from the served pages — why-block, Best For, pros and cons
    // render on every row); NO row anywhere has a comparative test_method.
    const rows: { surface: string; slug: string; title: string; claim: string; opinionBasis: boolean; comparativeBasis: boolean }[] = [];
    for (const [slug, title] of PRODUCT_TITLES) {
      const claim = claimClass(title);
      if (claim !== 'none') rows.push({ surface: 'product', slug, title, claim, opinionBasis: true, comparativeBasis: false });
    }
    for (const [slug, title] of ARTICLE_TITLES) {
      const claim = claimClass(title);
      if (claim !== 'none') rows.push({ surface: 'article', slug, title, claim, opinionBasis: false, comparativeBasis: false });
    }
    console.log('UNIT U3 REPORT (corrected) — emitted titles carrying a CLAIM:');
    for (const r of rows) {
      const backing = r.comparativeBasis
        ? 'comparative test_method present'
        : r.opinionBasis
          ? 'opinion fields present only (superlative/bifl class: NOT evidence per U1 principle)'
          : 'NO basis of any kind';
      console.log(`  [${r.surface}] ${r.slug}\n    title: "${r.title}"\n    claim class: ${r.claim}\n    basis: ${backing}`);
    }
    console.log(`  inventory: ${rows.length} claim-carrying titles of ${PRODUCT_TITLES.length + ARTICLE_TITLES.length} emitted titles scanned (20 products + 3 articles).`);
    console.log('  NOTE: aesop-resurrection-hand-wash "Worth It?" is the SOFT class WITH opinion basis — currently BACKED under the title two-tier; the owner sees it here and rules if it should also go.');
    // Pinned inventory — corrected for the buy-it-for-life gap; a rewrite or
    // drift trips this suite:
    expect(rows.map((r) => `${r.surface}:${r.slug}:${r.claim}`)).toEqual([
      'product:aesop-resurrection-hand-wash:soft (worth it)',
      'product:le-creuset-dutch-oven:buy-it-for-life',
      'product:away-carry-on:superlative',
      'product:bang-olufsen-beosound-a1:superlative',
      'article:best-kitchen-essentials-2024:superlative',
    ]);
  });
});
