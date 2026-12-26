/**
 * GUARD — a schema.org image URL must never be relative.
 *
 * Found while completing the KENHAO listing (owner: "all what ever it requires
 * for my website"): with NEXT_PUBLIC_SITE_URL unset the Product JSON-LD emitted
 * `"image": "/api/uploads/…"` — a path with no host. Google cannot attribute
 * that to any site, so the image is silently dropped from rich results while
 * the page looks perfectly fine.
 *
 * The fix resolves the image against the app's canonical SITE_URL, the same
 * default sitemap.ts, canonicalMeta and ogMeta already rely on. The pinned
 * contract in product-schema.test.ts is preserved exactly:
 *   - `url` stays env-gated (a schema built without a configured origin omits
 *     it — the page's canonical tag carries it instead);
 *   - off-site image URLs are still DROPPED, never asserted;
 *   - no price/rating/offers appears for a row that has none.
 */
import { buildProductSchema } from '@/lib/product-schema';
import { SITE_URL } from '@/lib/structured-data';

const ROW = {
  name: 'KENHAO 67W 3-Port Car Charger (Dual USB-C & USB-A)',
  slug: 'kenhao-67w-3-port-car-charger-dual-usb-c-and-usb-a',
  short_description: 'A 67 W cigarette-lighter charger with two USB-C ports and one USB-A.',
  brand_name: 'KENHAO',
  primary_image: '/images/products/kenhao-67w-3-port-car-charger/kenhao-67w-car-charger-angle.jpg',
  current_price: null,
  currency: null,
} as any;

describe('Product JSON-LD image origin', () => {
  const real = process.env.NEXT_PUBLIC_SITE_URL;

  afterEach(() => {
    if (real === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
    else process.env.NEXT_PUBLIC_SITE_URL = real;
  });

  it('absolutises a local image even when no site origin is configured', () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    const schema = buildProductSchema(ROW);
    expect(schema.image).toBe(`${SITE_URL}/images/products/kenhao-67w-3-port-car-charger/kenhao-67w-car-charger-angle.jpg`);
    expect(String(schema.image).startsWith('http')).toBe(true);
  });

  it('uses the configured origin when there is one, without doubling the slash', () => {
    process.env.NEXT_PUBLIC_SITE_URL = 'https://staging.example.com/';
    const schema = buildProductSchema(ROW);
    expect(schema.image).toBe('https://staging.example.com/images/products/kenhao-67w-3-port-car-charger/kenhao-67w-car-charger-angle.jpg');
  });

  it('still refuses to assert an off-site image', () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    for (const offSite of [
      'https://m.media-amazon.com/images/I/71GBydtVdAL.jpg',
      'https://cdn.other.example/img.png',
      '//m.media-amazon.com/images/I/x.jpg',
    ]) {
      expect(buildProductSchema({ ...ROW, primary_image: offSite }).image).toBeUndefined();
    }
  });

  it('keeps the env-gated url contract intact', () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    expect(buildProductSchema(ROW).url).toBeUndefined();
    process.env.NEXT_PUBLIC_SITE_URL = 'https://alayainsider.com';
    expect(buildProductSchema(ROW).url).toBe(`https://alayainsider.com/product/${ROW.slug}`);
  });

  it('invents no commerce: no offers, no rating for a row without them', () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    const schema = buildProductSchema(ROW);
    const json = JSON.stringify(schema);
    expect(json).not.toMatch(/aggregateRating|"offers"/);
  });
});

it('only includes a supplier photo with explicit provenance and the listing ID', () => {
  const primary_image = 'https://img.tatacliq.com/images/i22/MP000000012345678_437Wx649H_2026.jpeg';
  const row = { primary_image, name: 'Shirt', slug: 'shirt-mp000000012345678', image_source: 'supplier-permissioned' };
  expect(buildProductSchema(row).image).toBe(primary_image);
  expect(buildProductSchema({...row, image_source: ''}).image).toBeUndefined();
  expect(buildProductSchema({...row, slug: 'shirt-mp000000012345679'}).image).toBeUndefined();
});
