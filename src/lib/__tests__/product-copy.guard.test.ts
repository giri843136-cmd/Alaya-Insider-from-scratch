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
    expect(copy.specifications).toEqual({
      Colour: 'Multicolor', Sizes: 'S, M, L, XL', Material: '90% polyester, 10% elastane',
      Fabric: 'Soft Stretch Knit', Fit: 'Curve-Hugging', Design: 'Thumb Hole Cuffs',
      Care: 'Machine wash, do not dry clean',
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
