/**
 * PDP EDGE CASES — the products no human would design a page for.
 *
 * Part 3 of the 2026-11-26 audit. Eight pathological rows were inserted into a
 * scratch copy of the database (no image, no brand, no category, no affiliate
 * link, a 280-character title, quotes/HTML/unicode in the name, `javascript:`
 * destinations, and a row with every optional field empty) and served on a real
 * `next start`. All eight rendered 200 with no stack trace and no SQL leak.
 *
 * Two defects survived that sweep, and these guards pin the fixes:
 *   - the JavaScript-URL row still serialized `javascript:` into the page payload,
 *     relying on React's runtime block rather than refusing the value server-side;
 *   - a product with no photograph rendered an empty grey frame instead of the
 *     generated artwork every card already uses.
 */
import fs from 'fs';
import path from 'path';
import { safeOutboundUrl, withSafeAffiliateUrls } from '@/lib/outbound-url';

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');

describe('safeOutboundUrl', () => {
  it('keeps real http(s) destinations with their tracking parameters', () => {
    expect(safeOutboundUrl('https://www.amazon.in/dp/B0TEST1234?tag=alayainsider-21'))
      .toBe('https://www.amazon.in/dp/B0TEST1234?tag=alayainsider-21');
    expect(safeOutboundUrl('http://example.com/x')).toBe('http://example.com/x');
  });

  it('refuses executable and non-web schemes', () => {
    for (const bad of [
      'javascript:alert(1)',
      'JavaScript:alert(1)',
      '  javascript:alert(1)  ',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:msgbox(1)',
      'file:///etc/passwd',
    ]) {
      expect(safeOutboundUrl(bad)).toBe('');
    }
  });

  it('refuses anything that is not an absolute web URL', () => {
    const bad = ['', '   ', '//evil.example.com/x', '/relative/path', 'www.amazon.in/dp/x', 'not a url', null, undefined, 42];
    for (const value of bad) expect(safeOutboundUrl(value as unknown)).toBe('');
  });

  it('sanitizes every affiliate field on a row without touching the others', () => {
    const row = {
      name: 'Javascript Url Product',
      slug: 'edge-javascript-url',
      affiliate_url: 'javascript:alert(1)',
      india_affiliate_url: '',
      us_affiliate_url: 'https://www.amazon.com/dp/B0TEST1234?tag=alayainsider-20',
      global_affiliate_url: 'data:text/html,x',
    };
    const safe = withSafeAffiliateUrls(row);
    expect(safe.affiliate_url).toBe('');
    expect(safe.global_affiliate_url).toBe('');
    expect(safe.us_affiliate_url).toBe('https://www.amazon.com/dp/B0TEST1234?tag=alayainsider-20');
    expect(safe.name).toBe(row.name);
    expect(row.affiliate_url).toBe('javascript:alert(1)'); // input is not mutated
  });
});

describe('the product page applies the guard', () => {
  const page = read('src/app/(public)/product/[slug]/page.tsx');

  it('funnels the row through withSafeAffiliateUrls before rendering', () => {
    expect(page).toContain("from '@/lib/outbound-url'");
    expect(page).toContain('...withSafeAffiliateUrls(product)');
  });
});

describe('a product with no photograph still shows artwork', () => {
  const gallery = read('src/components/public/ProductGallery.tsx');
  const page = read('src/app/(public)/product/[slug]/page.tsx');

  it('the gallery falls back to the generated placeholder, not an empty frame', () => {
    expect(gallery).toContain("import ProductPlaceholder from './ProductPlaceholder'");
    expect(gallery).toContain('fallbackName');
    expect(gallery).not.toContain('M4 16l4.586-4.586a2 2 0 012.828 0L16 16');
  });

  it('the page hands the gallery the name, category and a stable seed', () => {
    expect(page).toContain('fallbackName={product.name}');
    expect(page).toContain('fallbackCategory={product.category_name ?? null}');
    expect(page).toContain('fallbackSeed={product.india_asin ?? product.slug}');
  });
});
