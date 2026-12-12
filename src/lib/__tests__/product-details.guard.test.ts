/**
 * PRODUCT DETAILS — the long description the feed already carries.
 *
 * Owner report (2026-12-03): "most of the product information is missing".
 * It was, and it was our doing: every importer wrote the supplier's copy into
 * short_description only, truncated at 300 characters, while full_description
 * — the same copy, whole — was left empty AND had no renderer on the product
 * page. A shopper saw a teaser; the panel showed an empty textarea.
 *
 * These guards hold the three joints that have to stay aligned: the converter
 * fills the column, the page renders it through the claim gate, and the split
 * into paragraphs never changes a word.
 */
import fs from 'fs';
import path from 'path';
import { productDetailParagraphs } from '@/lib/product-details';
import { safeProductDescription } from '@/lib/seo';
import { SITE_COLUMNS, SITE_COLUMNS_WITH_IMAGES, convertFeed, parseFeed } from '@/lib/admitad-feed';

const ROOT = path.join(__dirname, '..', '..', '..');
const pageSrc = fs.readFileSync(path.join(ROOT, 'src/app/(public)/product/[slug]/page.tsx'), 'utf8');

describe('the converter carries the whole description, not the teaser', () => {
  const FEED = [
    'name;vendor;price;currency;picture;url;description;param',
    '"Cotton Wrap Dress";ChicMe;29.90;EUR;https://cdn.shopify.com/s/files/1/x.jpg?v=1;' +
      'https://www.chicme.com/p/d;"FABRIC - Soft stretch knit: Crafted with 90% polyester for bounce. ' +
      'SILHOUETTE - Cinched waist: Designed to flatter. DESIGN - Lace trim: Delicate detailing across the ' +
      'neckline. STYLING - Day to night: Pair with trainers or heels for an easy transition from work to ' +
      'dinner without changing your whole outfit, and a breathable weave that keeps its shape through a long day.";' +
      'Color=Black;Size=S,M',
  ].join('\n');
  const out = convertFeed(parseFeed(FEED), {
    department: 'Fashion & Apparel', category: "Women's Wardrobe", subcategory: 'Dresses',
    brand: 'ChicMe', supplierImages: true,
  });

  it('writes full_description into the row', () => {
    const row = out.rows[0];
    expect(row.full_description).toContain('STYLING - Day to night');
    expect(row.full_description.length).toBeGreaterThan(String(row.short_description).length);
    expect(row.image_alt).toBe('Cotton Wrap Dress');
  });

  it('publishes both columns in both header shapes', () => {
    for (const cols of [SITE_COLUMNS, SITE_COLUMNS_WITH_IMAGES]) {
      expect(cols).toContain('full_description');
      expect(cols).toContain('image_alt');
    }
  });
});

describe('the product page renders it, through the same gate as every other description', () => {
  it('reads fullDescription, not full_description raw', () => {
    expect(pageSrc).toContain('safeDescription.fullDescription');
    expect(pageSrc).toContain('productDetailParagraphs');
    expect(pageSrc).toContain('Product details');
  });

  it('the gate returns the long copy and can empty it', () => {
    const row = { short_description: 'A dress.', full_description: 'FABRIC - Knit. SILHOUETTE - Waist.' };
    expect(safeProductDescription(row as any).fullDescription).toBe('FABRIC - Knit. SILHOUETTE - Waist.');
    // An emptied field emits nothing — the unspecified state, never a blank block.
    expect(safeProductDescription({ short_description: 'A dress.' } as any).fullDescription).toBe('');
  });
});

describe('paragraph splitting changes no words', () => {
  const text = 'FABRIC - Soft Stretch Knit: Crafted with 90% polyester and 10% elastane for stretch. ' +
    'SILHOUETTE - Cinched Waist: Designed in a cinch-waisted silhouette that flows into an A-line skirt. ' +
    'DESIGN - Lace Trim: Features an asymmetric cowl neckline with delicate lace trim. ' +
    'STYLING - Day to night: Pair with trainers for daytime and heels after dark.';

  it('starts a paragraph at each section label', () => {
    const paragraphs = productDetailParagraphs(text);
    expect(paragraphs.length).toBeGreaterThanOrEqual(3);
    expect(paragraphs[0].startsWith('FABRIC')).toBe(true);
    expect(paragraphs.some((p) => p.startsWith('SILHOUETTE'))).toBe(true);
    expect(paragraphs.some((p) => p.startsWith('DESIGN'))).toBe(true);
  });

  it('is lossless', () => {
    const flatten = (s: string) => s.replace(/\s+/g, ' ').trim();
    expect(flatten(productDetailParagraphs(text).join(' '))).toBe(flatten(text));
  });

  it('renders legacy HTML as safe readable text without literal tags', () => {
    const paragraphs = productDetailParagraphs('<p>One &amp; two.</p><script>alert(1)</script><p>Three.</p>');
    expect(paragraphs).toEqual(['One & two.', 'Three.']);
    expect(paragraphs.join(' ')).not.toContain('alert');
  });

  it('never invents a paragraph out of nothing', () => {
    expect(productDetailParagraphs('')).toEqual([]);
    expect(productDetailParagraphs(null)).toEqual([]);
    expect(productDetailParagraphs('One sentence only.')).toEqual(['One sentence only.']);
  });
});
