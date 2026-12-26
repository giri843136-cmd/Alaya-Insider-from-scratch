/**
 * UNIT U (owner rulings 2026-09-26, on descriptions + basis provenance):
 *
 * U1 — DESCRIPTION RULE: superlative claims (best, best-sounding, ultimate,
 * top, number one) NEVER emit in a product description, its meta description,
 * og:description, JSON-LD description or visible short description,
 * REGARDLESS of opinion fields. Softer personal recommendation wording
 * ("worth it", "we recommend", "our pick") may still emit when the row
 * carries opinion basis — that part of the two-tier stands. The ONE path
 * back for a superlative is a genuinely comparative basis: a test_method
 * that names the products compared. Evidence decides, never prose that
 * restates the claim.
 *
 * U1a — live correction being fixed: h95 and beosound-a1 KEEP their
 * superlative sentences today because their why_we_recommend field contains
 * the very claim sentence (self-certified basis) — the circularity the
 * owner's vantage exposed.
 *
 * U1b — SELF-CERTIFICATION GUARD: a description claim asserted only by
 * why_we_recommend or pros text that restates the claim must never count as
 * basis. Proven with a row whose opinion prose repeats the claim.
 *
 * U2 — DUTCH-OVEN RESIDUE: possessive+modifier forms ("Our full
 * recommendation.") join the SHARED list. Negative pin: a factual string
 * such as "Full specifications and the current price are on Amazon." must
 * NOT be stripped, and neither must any string carrying no claim.
 *
 * Coherent emission semantics pinned here (the R-unit gap the owner's
 * vantage surfaced): the display gate mirrors the publish gate — an
 * experiential sentence emits when the five basis fields are filled
 * (testBasis), a superlative ONLY via comparativeBasis, soft wording via
 * judgmentBasis or testBasis. No path exists where publish allows what
 * display then strips.
 */
import Database from 'better-sqlite3';
import os from 'os';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = os.tmpdir() + `/alaya-unit-u-tiers-${Date.now()}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));

jest.mock('uuid', () => ({
  v4: () => `u-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
}));

const SUPERLATIVE_RE = /\b(best|best-sounding|ultimate|top|number\s*(?:one|1))\b/i;

beforeAll(async () => {
  const { initializeDatabase, seedRoles, seedAdmin } = await import('@/lib/schema');
  initializeDatabase();
  seedRoles();
  seedAdmin();
});

describe('UNIT U: description claim tiers — evidence decides, never restated prose', () => {
  it('U1: superlative sentences NEVER emit regardless of opinion fields; the comparative path back is test_method only', async () => {
    const { stripProductDescriptionClaims } = await import('@/lib/seo');
    const desc = 'Premium wireless headphones with adaptive ANC. For those who want the absolute best in wireless audio.';
    // Opinion basis present (the h95 live shape) — the superlative sentence
    // still strips (this is the exact case that survives today):
    const withOpinion = stripProductDescriptionClaims(desc, { judgmentBasis: true });
    expect(withOpinion.description).toBe('Premium wireless headphones with adaptive ANC.');
    expect(withOpinion.stripped.length).toBe(1);
    expect(SUPERLATIVE_RE.test(withOpinion.description)).toBe(false);
    // Five basis fields alone do NOT authorize a superlative (U1: the one
    // path back is comparative, evidence decides):
    const withTestBasis = stripProductDescriptionClaims(desc, { testBasis: true, judgmentBasis: true });
    expect(withTestBasis.description).toBe('Premium wireless headphones with adaptive ANC.');
    // THE path back — comparative test_method:
    const comparative = stripProductDescriptionClaims(desc, { comparativeBasis: true });
    expect(comparative.description).toBe(desc);
    expect(comparative.stripped.length).toBe(0);
    // Soft tier unchanged: "worth it" keeps with judgmentBasis:
    const soft = stripProductDescriptionClaims('A solid bag. It is worth it.', { judgmentBasis: true });
    expect(soft.description).toBe('A solid bag. It is worth it.');
  });

  it('U1 (LIVE CORRECTION, red today): the h95/beosound-a1 rows lose their superlative sentence — self-certified opinion prose is not basis', async () => {
    const { safeProductDescription } = await import('@/lib/seo');
    // h95's actual live shape: the claim sentence sits in why_we_recommend
    // AND best_for is populated. Pre-U this emits the full meta description.
    const h95 = safeProductDescription({
      short_description: 'Premium wireless headphones with adaptive ANC. For those who want the absolute best in wireless audio.',
      why_we_recommend: 'For those who want the absolute best in wireless audio.',
      best_for: 'Audiophiles who want reference sound',
    });
    expect(h95.metaDescription).toBe('Premium wireless headphones with adaptive ANC.');
    expect(h95.whyWeRecommend).toBe(''); // the why-block text IS the claim — it strips too
    const a1 = safeProductDescription({
      short_description: 'Portable Bluetooth speaker with true360 omnidirectional sound. One of the best-sounding portable speakers at any price.',
      why_we_recommend: 'One of the best-sounding portable speakers at any price.',
      best_for: 'Travel and outdoor listening',
    });
    expect(a1.metaDescription).toBe('Portable Bluetooth speaker with true360 omnidirectional sound.');
  });

  it('U1b: opinion prose that RESTATES the claim never counts as basis for the soft tier; genuine opinion prose does', async () => {
    const { safeProductDescription } = await import('@/lib/seo');
    // Self-certification: why_we_recommend restates "worth it" → not basis:
    const selfCert = safeProductDescription({
      short_description: 'A solid speaker. It is worth it.',
      why_we_recommend: 'Worth it — our pick.',
    });
    expect(selfCert.description).toBe('A solid speaker.');
    // Genuine (non-restating) opinion prose IS basis for the soft tier:
    const genuine = safeProductDescription({
      short_description: 'A solid speaker. It is worth it.',
      why_we_recommend: 'Two-year battery life and a replaceable parts program.',
    });
    expect(genuine.description).toBe('A solid speaker. It is worth it.');
    // No opinion basis at all → soft claim strips:
    const bare = safeProductDescription({ short_description: 'A solid speaker. It is worth it.' });
    expect(bare.description).toBe('A solid speaker.');
  });

  it('U1: the display gate mirrors the publish gate — with the five basis fields filled, an experiential sentence emits verbatim', async () => {
    const { safeProductDescription } = await import('@/lib/seo');
    const row = {
      short_description: 'A beautifully minimal ultrasonic aroma diffuser. See our honest recommendation and where to buy.',
      test_period: 'three months', test_method: 'daily use across the period', reviewer_name: 'Editorial',
      reviewer_date: '2026-09-26', verdict: 'performed well',
    };
    const gated = safeProductDescription(row);
    expect(gated.metaDescription).toBe('A beautifully minimal ultrasonic aroma diffuser. See our honest recommendation and where to buy.');
    // Empty basis strips the same sentence (the R behavior, unchanged):
    expect(safeProductDescription({ short_description: row.short_description }).metaDescription)
      .toBe('A beautifully minimal ultrasonic aroma diffuser.');
  });

  it('U2: possessive+modifier forms join the SHARED list ("Our full recommendation.") — and the negative pin holds', async () => {
    const { stripProductDescriptionClaims } = await import('@/lib/seo');
    const dutch = 'The iconic enameled cast iron Dutch oven. A kitchen investment that genuinely lasts a lifetime. Our full recommendation.';
    const gated = stripProductDescriptionClaims(dutch);
    expect(gated.description).toBe('The iconic enameled cast iron Dutch oven. A kitchen investment that genuinely lasts a lifetime.');
    expect(gated.stripped).toEqual(['Our full recommendation.']);
    // NEGATIVE PIN (owner): factual strings are untouched:
    const factual = 'Full specifications and the current price are on Amazon.';
    expect(stripProductDescriptionClaims(factual).description).toBe(factual);
    // A no-claim string is never touched:
    const plain = 'Slim, double-walled stainless steel tumbler that keeps drinks at temperature for hours.';
    expect(stripProductDescriptionClaims(plain).description).toBe(plain);
    // Other possessive+modifier forms of the same class:
    expect(stripProductDescriptionClaims('A capable pan. Our final recommendation for most kitchens.').description).toBe('A capable pan.');
  });

  it('U2/U1 publish path: a comparative test_method is the ONE way a superlative publishes; validateProductClaims names test_method otherwise', async () => {
    const { validateProductClaims, hasComparativeBasis } = await import('@/lib/seo');
    expect(hasComparativeBasis('Side-by-side compared against the Sonos Roam and JBL Flip 6 over three weeks.')).toBe(true);
    expect(hasComparativeBasis('Used daily for a month by one reviewer.')).toBe(false);
    expect(hasComparativeBasis('')).toBe(false);

    const superlativeRow = {
      name: 'Probe Speaker',
      short_description: 'Portable speaker with true360 sound. The best-sounding portable speaker at any price.',
      test_period: '', test_method: '', reviewer_name: '', reviewer_date: '', verdict: '',
    };
    // No comparative basis → refused, and the refusal NAMES test_method:
    const refused = validateProductClaims(superlativeRow);
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.error).toMatch(/test_method/);
    // With a comparative test_method → the superlative publishes:
    expect(validateProductClaims({
      ...superlativeRow,
      test_method: 'Compared against the Sonos Roam and JBL Flip 6 in three listening rooms.',
    }).ok).toBe(true);
    // Experiential claims still need the five fields even with opinion basis:
    const expRow = {
      name: 'Probe Diffuser',
      short_description: 'A minimal diffuser. See our honest recommendation and where to buy.',
      why_we_recommend: 'Sturdy build and honest pricing.',
      test_period: '', test_method: '', reviewer_name: '', reviewer_date: '', verdict: '',
    };
    expect(validateProductClaims(expRow).ok).toBe(false);
  });

  it('U STRUCTURAL: buildProductSchema applies the same tiers — comparative test_method keeps a superlative JSON-LD description', async () => {
    const { buildProductSchema } = await import('@/lib/product-schema');
    const base = { name: 'Probe Speaker', slug: 'probe-speaker', short_description: 'The best-sounding portable speaker at any price.' };
    // No basis → no description key at all (the unspecified state):
    const bare = buildProductSchema(base as any);
    expect(bare.description).toBeUndefined();
    // Opinion fields do NOT save a superlative (the U1 rule, at the schema boundary):
    const withOpinion = buildProductSchema({ ...base, why_we_recommend: 'The best-sounding portable speaker at any price.', best_for: 'Travel' } as any);
    expect(withOpinion.description).toBeUndefined();
    // The comparative path back:
    const comparative = buildProductSchema({ ...base, test_method: 'Compared against the Sonos Roam and JBL Flip 6.' } as any);
    expect(String(comparative.description)).toMatch(/best-sounding/);
    // Five fields keep an experiential description at the schema boundary too:
    const withBasis = buildProductSchema({
      ...base,
      short_description: 'A minimal diffuser. See our honest recommendation and where to buy.',
      test_period: 'three months', test_method: 'daily use', reviewer_name: 'Editorial', reviewer_date: '2026-09-26', verdict: 'performed well',
    } as any);
    expect(String(withBasis.description)).toMatch(/honest recommendation/);
  });

  it('U1a INPUTS: the gate functions expose per-tier outcomes for the report (module surface exists)', async () => {
    const seo = await import('@/lib/seo');
    expect(typeof seo.hasComparativeBasis).toBe('function');
    expect(typeof seo.descriptionOpinionBasis).toBe('function');
    expect(seo.descriptionOpinionBasis({ why_we_recommend: 'Worth it.', best_for: '', buying_advice: '', pros: '[]', cons: '[]' })).toBe(false);
    expect(seo.descriptionOpinionBasis({ why_we_recommend: 'Replaceable parts, two-year battery.', best_for: '', buying_advice: '', pros: '[]', cons: '[]' })).toBe(true);
  });
});

it('keeps a complete snippet while preserving the longer product copy', async () => {
  const { safeProductDescription } = await import('@/lib/seo');
  const first = 'The linen shirt has a button collar, a curved hem and two chest pockets.';
  const copy = first + ' ' + 'Measurements and fabric details '.repeat(8).trim();
  const result = safeProductDescription({ short_description: copy });
  expect(result.metaDescription).toBe(first);
  expect(result.description).toContain('fabric details');
});
