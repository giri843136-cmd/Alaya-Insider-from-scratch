/**
 * EDITORIAL COPY FROM THE SUPPLIER'S OWN TEXT (owner, 2026-12-03: "most of the
 * details are missing. i dont want that").
 *
 * The publish gate refuses a product without Why We Recommend, an SEO title and
 * a meta description — so 1,539 imported products could never go live. These
 * guards hold the line that matters: the fields get filled from the row's own
 * description, and NOTHING is invented. A section the supplier did not write
 * stays empty, a material is quoted only when a percentage is stated, and the
 * generated copy passes the same claim gate every other product write passes.
 */
import {
  deriveSupplierCopy,
  parseSections,
  parseMaterial,
  cleanShortDescription,
  labelledColour,
  labelledAudience,
  labelledCare,
  labelledOccasion,
  stripSupplierTemplate,
  stripCategoryEcho,
  whyFromStatement,
  describeProduct,
} from '@/lib/product-copy';
import { validateProductClaims, assertProductFirstPerson, JUDGMENT_RE, EXPERIENTIAL_RE } from '@/lib/seo';
import { validateProductPublish } from '@/lib/product-write-validation';

const CAPS_STYLE = 'FABRIC - Soft Stretch Knit: Crafted with 90% polyester and 10% elastane for bounce. ' +
  'SILHOUETTE - Curve-Hugging Fit: Designed with a slim cut that hugs the body. ' +
  'DESIGN - Thumb Hole Cuffs: Features thumb holes, a crew neck and a floral print. ' +
  'STYLING - Versatile Wardrobe Staple: Pair with jeans for daily wear and weekends. ' +
  'OCCASIONS - Vacay & Festival Vibe: Suitable for spring trips and beach sunsets. ' +
  'CARE INSTRUCTIONS: Machine wash, do not dry clean';

const TITLE_STYLE = 'Premium PU Leather & Stretch Fabric: Crafted with smooth PU leather (95% polyester, 5% elastane). ' +
  'Delicate Floral Lace Splicing: Features sheer floral lace panels along the sleeves. ' +
  'Flattering Ruched Waistline: Designed with subtle front ruching to define the waist.';

const base = { name: "Women's Floral Print Long Sleeve Top with Thumb Holes", slug: 'floral-print-top', colour: 'Multicolor', sizes: 'S,M,L,XL' };

describe('reading the two house styles the feed ships', () => {
  it('ALL-CAPS labelled sections', () => {
    const sections = parseSections(CAPS_STYLE);
    const labels = sections.map((s) => s.label);
    expect(labels).toContain('FABRIC');
    expect(labels).toContain('SILHOUETTE');
    expect(labels).toContain('DESIGN');
    expect(labels).toContain('STYLING');
    expect(labels).toContain('OCCASIONS');
    expect(labels).toContain('CARE INSTRUCTIONS');
  });

  it('title-case headings are headings and ordinary sentences are not', () => {
    const sections = parseSections(TITLE_STYLE);
    expect(sections.map((s) => s.subtitle)).toContain('Premium PU Leather & Stretch Fabric');
    // A sentence with lowercase words must never be mistaken for a heading.
    expect(sections.every((s) => s.label !== 'SECTION' || /^[A-Z0-9]/.test(s.subtitle))).toBe(true);
  });

  it('a material is quoted only when a percentage is actually stated', () => {
    expect(parseMaterial(CAPS_STYLE)).toBe('90% polyester, 10% elastane');
    expect(parseMaterial('A soft knit top with thumb holes.')).toBe('');
    expect(parseMaterial('100% smooth polyester with a crinkle texture.')).toBe('100% polyester');
  });
});

describe('the fields the publish gate requires get filled from facts', () => {
  const copy = deriveSupplierCopy({ ...base, description: CAPS_STYLE });

  it('Why We Recommend is assembled out of the supplier’s own headings', () => {
    expect(copy.why_we_recommend).toBe(
      'Soft Stretch Knit in 90% polyester, 10% elastane, cut for a curve-hugging silhouette, with thumb hole cuffs.',
    );
  });

  it('Best For is the occasion the supplier named, not one we picked', () => {
    expect(copy.best_for).toBe('Vacay & Festival Vibe');
  });

  it('specifications carry colour, sizes, material, fabric, fit, design and care', () => {
    // Occasion is the supplier's own OCCASIONS block ("Vacay & Festival Vibe"),
    // which used to surface only as Best For.
    expect(copy.specifications).toEqual({
      Colour: 'Multicolor', Sizes: 'S, M, L, XL', Material: '90% polyester, 10% elastane',
      Fabric: 'Soft Stretch Knit', Fit: 'Curve-Hugging', Design: 'Thumb Hole Cuffs',
      Care: 'Machine wash, do not dry clean', Occasion: 'Vacay & Festival Vibe',
    });
  });

  it('benefits quote the supplier’s headings and first sentence', () => {
    expect(copy.benefits.length).toBe(4);
    expect(copy.benefits[0].startsWith('Soft Stretch Knit: Crafted with 90% polyester')).toBe(true);
  });

  it('SEO title, meta description, canonical and focus keyword are real', () => {
    // A long product name cannot carry the site suffix inside 60 characters:
    // the name is trimmed at a word boundary, never mid-word, never left
    // dangling on "with" or "and".
    expect(copy.seo_title.length).toBeLessThanOrEqual(60);
    expect(copy.seo_title).not.toMatch(/\s(?:with|and|for|in|of|the|a|an|&)$/i);
    const shortName = deriveSupplierCopy({ ...base, name: 'Cotton Wrap Dress', description: CAPS_STYLE });
    expect(shortName.seo_title).toBe('Cotton Wrap Dress | Alaya Insider');
    expect(copy.seo_description).toContain('90% polyester');
    expect(copy.seo_description.length).toBeLessThanOrEqual(160);
    expect(copy.canonical_url).toBe('https://alayainsider.com/product/floral-print-top');
    expect(copy.focus_keyword).toBe('floral print long sleeve top with thumb holes');
  });

  it('the generated copy passes the publish gate', () => {
    const merged = {
      short_description: 'Soft stretch knit top with thumb holes.',
      seo_description: copy.seo_description,
      why_we_recommend: copy.why_we_recommend,
      buying_advice: copy.buying_advice,
      best_for: copy.best_for,
    };
    expect(validateProductClaims(merged)).toEqual({ ok: true });
    expect(assertProductFirstPerson(merged).ok).toBe(true);
    expect(validateProductPublish({
      name: base.name, primary_image: '/api/uploads/supplier-x.jpg', category_id: 'c1', brand_id: 'b1',
      short_description: merged.short_description, why_we_recommend: copy.why_we_recommend,
      seo_title: copy.seo_title, seo_description: copy.seo_description,
      global_active: 1, global_affiliate_url: 'https://rzekl.com/g/x/?f_id=1',
      buying_advice: copy.buying_advice, best_for: copy.best_for, pros: '[]', cons: '[]',
    }, null)).toEqual([]);
  });

  it('no generated string makes a claim', () => {
    const strings = [copy.why_we_recommend, copy.best_for, copy.buying_advice, copy.seo_description, ...copy.benefits];
    for (const s of strings) {
      expect([s, JUDGMENT_RE.test(s), EXPERIENTIAL_RE.test(s)]).toEqual([s, false, false]);
    }
  });
});

describe('nothing is invented when the supplier said nothing', () => {
  it('an empty description leaves the opinion fields empty', () => {
    const copy = deriveSupplierCopy({ ...base, description: '' });
    expect(copy.why_we_recommend).toBe('');
    expect(copy.best_for).toBe('');
    expect(copy.benefits).toEqual([]);
    expect(copy.specifications).toEqual({ Colour: 'Multicolor', Sizes: 'S, M, L, XL' });
  });

  it('a description with no sections still yields the facts it states', () => {
    const copy = deriveSupplierCopy({ ...base, description: 'A soft knit top in 90% polyester and 10% elastane.' });
    expect(copy.specifications.Material).toBe('90% polyester, 10% elastane');
    expect(copy.best_for).toBe('');
  });

  it('no Pro/Con prose is ever produced', () => {
    const copy = deriveSupplierCopy({ ...base, description: CAPS_STYLE }) as Record<string, unknown>;
    expect(copy.pros).toBeUndefined();
    expect(copy.cons).toBeUndefined();
  });
});

describe('a teaser carrying a superlative is repaired, not published', () => {
  it('drops the offending sentence and keeps the rest', () => {
    const text = 'A soft knit top with thumb holes. It provides the best of both worlds. Machine washable.';
    expect(cleanShortDescription(text)).toBe('A soft knit top with thumb holes. Machine washable.');
  });
  it('returns nothing rather than a half-claim', () => {
    expect(cleanShortDescription('The best top in the world.')).toBe('');
  });
});

/**
 * THE SENTENCE HOUSE STYLE (Ajio/vCommission feed, owner 2026-12-10).
 *
 * "just make it ready to publish." The feed states its facts in ONE sentence
 * with the merchant's category thrown in and two template clauses: 0 of 89 rows
 * got Best For, Benefits or Specifications, and 27 got no Why We Recommend at
 * all. The facts were there; nothing read them. These guards hold the two lines
 * that matter: the facts are found, and the scaffolding is not printed.
 */
describe('facts stated in a sentence, not in labelled sections', () => {
  const AJIO =
    'Yellow, Women Floral Print Straight Kurta & Palazzos Set Kurta Suit Sets ' +
    'perfect for Occasion occasion.  Suggested care is to Machine wash.';

  it('reads the colour, audience and care the sentence states', () => {
    expect(labelledColour(AJIO)).toBe('Yellow');
    expect(labelledAudience(AJIO)).toBe('women');
    expect(labelledCare(AJIO)).toBe('Machine wash');
  });

  it('quotes only an occasion a shopper recognises', () => {
    expect(labelledOccasion('… perfect for Casual occasion.')).toBe('casual');
    // "Universal" is a Google age bucket and "Occasion occasion" is the feed
    // colliding with its own template. Neither is repeated onto a page.
    expect(labelledOccasion('… perfect for Universal occasion.')).toBe('');
    expect(labelledOccasion('… perfect for Occasion occasion.')).toBe('');
  });

  it('removes the template but keeps the care fact', () => {
    const out = stripSupplierTemplate(AJIO);
    expect(out).not.toMatch(/perfect for/i);
    expect(out).not.toMatch(/suggested care is to/i);
    expect(out).toContain('Care: Machine wash');
    // Two facts never run together without a full stop between them.
    expect(out).toMatch(/\.\s+Care: Machine wash\.$/);
  });

  it('drops the supplier category echoed at the end, and nothing else', () => {
    const body = 'Blue, Men Cotton Regular Fit T-shirt Tshirts.';
    expect(stripCategoryEcho(body, 'Tshirts')).toBe('Blue, Men Cotton Regular Fit T-shirt.');
    // A label that is also part of the name must not be mangled mid-name.
    expect(stripCategoryEcho('FIORRA Women Straight Kurta & Palazzos Set.', 'Kurta Suit Sets')).toBe(
      'FIORRA Women Straight Kurta & Palazzos Set.',
    );
  });

  it('builds a Why We Recommend out of stated facts, never the title again', () => {
    const why = whyFromStatement({ occasion: 'casual', careText: 'Machine wash', description: AJIO });
    expect(why).toBe('Made for casual wear, easy to look after — machine wash.');
    expect(JUDGMENT_RE.test(why)).toBe(false);
    expect(EXPERIENTIAL_RE.test(why)).toBe(false);
  });

  it('composes a description from the row, only when the supplier gave none', () => {
    const { short, full } = describeProduct({
      name: 'Miss Claire Artist Pen Eyeliner - Black (Black)',
      colour: 'Black',
      sizes: 'OS',
      audience: 'women',
      occasion: 'casual',
      usage: 'Draw a fine line close to the lashes.',
    });
    expect(short).toBe('Miss Claire Artist Pen Eyeliner - Black (Black) in Black.');
    // "OS" is the feed's code for "no size to state", not a shopper's word.
    expect(full).not.toContain('OS');
    expect(full).toContain('Colour: Black');
    expect(full).toContain('How to use: Draw a fine line');
  });

  it('the sentence style passes the publish gate', () => {
    const copy = deriveSupplierCopy({
      name: 'FIORRA Women Floral Print Straight Kurta & Palazzos Set (Yellow)',
      slug: 'fiorra-kurta-set-yellow',
      description: AJIO,
      colour: 'Yellow',
      sizes: 'S',
      audience: 'female',
      care: 'Machine wash',
    });
    const blockers = validateProductPublish(
      {
        name: 'FIORRA Women Floral Print Straight Kurta & Palazzos Set (Yellow)',
        primary_image: '/api/uploads/supplier-abc.jpg',
        category_id: 'c1',
        brand_id: 'b1',
        short_description: copy.why_we_recommend,
        why_we_recommend: copy.why_we_recommend,
        seo_title: copy.seo_title,
        seo_description: copy.seo_description,
        global_active: 1,
        global_affiliate_url: 'https://track.vcommission.com/click?campaign_id=10364&pub_id=134252&url=x',
      },
      null,
    );
    expect(blockers).toEqual([]);
  });
});

/**
 * A SUPPLIER'S PRODUCT NAME IS NOT A CLAIM (Ajio, 2026-12-10).
 *
 * "… Multi Finish 9 Shade Eye Shadow Palette Ultimate Collection" could not be
 * published: the bare word "ultimate" was read as a superlative, and the remedy
 * on offer was a comparative test_method nobody can produce. Renaming the
 * product would be inventing, so the gate learns the distinction — the same
 * distinction "top" already taught it.
 */
describe('“Ultimate Collection” is a bin label, “the ultimate X” is a claim', () => {
  const row = (seoDescription: string) => ({
    name: 'Profusion Cosmetics Multi Finish 9 Shade Eye Shadow Palette Ultimate Collection (Multi)',
    short_description: 'A nine-shade palette.',
    seo_description: seoDescription,
    why_we_recommend: 'Nine pressed shades in one case.',
    global_active: 1,
    global_affiliate_url: 'https://track.vcommission.com/click?x=1',
    category_id: 'c1',
    brand_id: 'b1',
    primary_image: '/api/uploads/supplier-x.jpg',
    seo_title: 'Profusion 9 Shade Palette',
  });

  it('publishes a product whose NAME contains "Ultimate Collection"', () => {
    expect(validateProductPublish(row('A nine-shade palette for everyday looks.'), null)).toEqual([]);
  });

  it('still refuses a superlative the copy actually makes', () => {
    const blockers = validateProductPublish(row('The ultimate palette for every look.'), null);
    expect(blockers.join(' ')).toMatch(/superlative/i);
  });
});
