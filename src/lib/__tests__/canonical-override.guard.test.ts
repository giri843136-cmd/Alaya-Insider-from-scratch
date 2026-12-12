/**
 * GUARD — the admin's "Canonical URL" field must DO something, and a broken
 * value must never be emitted.
 *
 * Found while answering the owner's request for this product's canonical URL:
 * the editor saved `canonical_url` to the database, the API returned it, and
 * the product page ignored it entirely — every product self-canonicalised no
 * matter what the operator typed. A field that silently does nothing is worse
 * than no field: it looks like a decision was recorded.
 *
 * The rule pinned here: an operator-recorded canonical wins ONLY when it is a
 * usable absolute http(s) URL. Empty, relative, protocol-less and junk values
 * fall back to the page's own canonical, because a wrong canonical actively
 * tells Google to credit a page that does not exist.
 */
import { canonicalFor, canonicalMeta, usableCanonical, SITE_URL } from '@/lib/seo';

describe('canonical override', () => {
  const PATH = '/product/kenhao-67w-3-port-car-charger-dual-usb-c-and-usb-a';
  const OWN = `${SITE_URL}${PATH}`;

  it('accepts an absolute https URL', () => {
    expect(usableCanonical(OWN)).toBe(OWN);
  });

  it('accepts http, and trims a trailing slash', () => {
    expect(usableCanonical('http://example.com/a/')).toBe('http://example.com/a');
  });

  it('rejects everything that is not a usable absolute URL', () => {
    for (const junk of [
      '', '   ', null, undefined,
      '/product/whatever',            // relative
      'example.com/product',          // no protocol
      'javascript:alert(1)',
      'mailto:x@y.z',
      'https://',                     // no host
      'not a url at all',
    ]) {
      expect(usableCanonical(junk as any)).toBeNull();
    }
  });

  it('uses the override when it is valid', () => {
    const meta = canonicalMeta(PATH, 'https://alayainsider.com/product/kenhao-67w-3-port-car-charger');
    expect(meta.alternates.canonical).toBe('https://alayainsider.com/product/kenhao-67w-3-port-car-charger');
  });

  it('falls back to the self-canonical for an empty or broken value', () => {
    for (const value of ['', null, '/relative', 'nonsense']) {
      expect(canonicalMeta(PATH, value as any).alternates.canonical).toBe(canonicalFor(PATH));
    }
  });

  it('behaves exactly as before when no override is passed at all', () => {
    expect(canonicalMeta(PATH)).toEqual({ alternates: { canonical: canonicalFor(PATH) } });
  });

  it('the product page actually passes the stored column through', () => {
    const fs = require('fs');
    const path = require('path');
    const src = fs.readFileSync(
      path.resolve(__dirname, '../../app/(public)/product/[slug]/page.tsx'),
      'utf8',
    );
    expect(src).toMatch(/canonicalMeta\(`\/product\/\$\{slug\}`, \(p as any\)\.canonical_url\)/);
  });
});
