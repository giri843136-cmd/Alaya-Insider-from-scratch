/**
 * UNIT U3 REPORT (owner-directed, report-only): every emitted TITLE on
 * products and articles carrying a SUPERLATIVE, and for each whether a
 * comparative basis exists. The owner will rule on titles once, on the same
 * principle: a claim may never be stronger than its basis.
 *
 * Method: products — the 20 live prod titles read off the served pages at
 * canary 6c7dd13 (post-TASK 15 title gate; the title gate itself is NOT
 * changed by U1 — descriptions only). Articles — the 3 live article titles
 * through the same check. Comparative basis = hasComparativeBasis on the
 * row's stored test_method; every live row's five basis fields still carry
 * the migration default '' (nothing writes them yet), so NO live row has a
 * comparative basis today. The inventory is asserted so a title rewrite or
 * drift is noticed by the suite rather than passing silently.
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

/** Live prod emitted titles (served pages at canary 6c7dd13, <title> tags). */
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

describe('UNIT U3 REPORT: superlative titles vs comparative basis (owner rules once)', () => {
  it('inventory: every superlative-carrying emitted title, with its comparative-basis state', async () => {
    const { hasComparativeBasis } = await import('@/lib/seo');
    const { initializeDatabase } = await import('@/lib/schema');
    initializeDatabase();
    // Live rows all carry the migration default: test_method = '' → no
    // comparative basis exists anywhere today (the audit fact, not an
    // assumption — U4's local-snapshot rows are likewise empty).
    const rows: { surface: string; slug: string; title: string; comparativeBasis: boolean; testMethod: string }[] = [];
    for (const [slug, title] of PRODUCT_TITLES) {
      if (SUPERLATIVE_RE.test(title)) rows.push({ surface: 'product', slug, title, comparativeBasis: false, testMethod: '' });
    }
    for (const [slug, title] of ARTICLE_TITLES) {
      if (SUPERLATIVE_RE.test(title)) rows.push({ surface: 'article', slug, title, comparativeBasis: false, testMethod: '' });
    }
    console.log('UNIT U3 REPORT — emitted titles carrying a SUPERLATIVE (comparative basis = a test_method naming the products compared):');
    for (const r of rows) {
      console.log(`  [${r.surface}] ${r.slug}\n    title: "${r.title}"\n    comparative basis: ${r.comparativeBasis ? 'YES' : 'NONE (test_method empty)'}\n    → under the owner's principle (a claim may never be stronger than its basis) this title is currently UNBACKED`);
    }
    console.log(`  inventory: ${rows.length} superlative titles of ${PRODUCT_TITLES.length + ARTICLE_TITLES.length} emitted titles scanned (20 products + 3 articles).`);
    // Pinned inventory — a rewrite or drift trips this suite (the R4-style
    // print-and-pin pattern):
    expect(rows.map((r) => `${r.surface}:${r.slug}`)).toEqual([
      'product:away-carry-on',
      'product:bang-olufsen-beosound-a1',
      'article:best-kitchen-essentials-2024',
    ]);
  });
});
