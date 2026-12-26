/**
 * AMAZON DESTINATIONS — Part 4 of the 2026-11-26 audit.
 *
 * The brief is specific: keep the Amazon.in AND Amazon.com destinations and
 * their affiliate parameters, never fabricate an Amazon URL, never render a buy
 * button whose destination is invalid, and make the external destination clear.
 *
 * Two rows were inserted into a scratch copy of the database to test the edges
 * (`?brand=` style data entry mistakes happen; these simulate them):
 *   - `edge-thirdparty-link` — the India column holds https://shop.example.com/…
 *   - `edge-swapped-market`  — the India column holds an amazon.com URL
 * On the running build BOTH were rewritten to an amazon.in host and stamped with
 * our affiliate tag, so the first was shown as "Check price on Amazon.in" for a
 * listing we never verified exists. That is the fabrication the brief forbids.
 */
import { storeAffiliateUrl, isAmazonHost, productUsUrl, productIndiaUrl } from '@/lib/amazon-price';
import { safeOutboundUrl } from '@/lib/outbound-url';

const INDIA = 'https://www.amazon.in/dp/B0ABCDEFGH?tag=alayainsider-21';
const US = 'https://www.amazon.com/dp/B0ABCDEFGH?tag=alayainsider-20';

describe('storeAffiliateUrl keeps what the owner stored', () => {
  it('leaves a valid Amazon.in destination and its tag untouched', () => {
    expect(storeAffiliateUrl({ india_affiliate_url: INDIA }, 'in')).toBe(INDIA);
  });

  it('leaves a valid Amazon.com destination and its tag untouched', () => {
    expect(storeAffiliateUrl({ us_affiliate_url: US }, 'us')).toBe(US);
  });

  it('does NOT rewrite a third-party destination into an Amazon URL', () => {
    const thirdParty = 'https://shop.example.com/p/42?ref=alaya';
    const out = storeAffiliateUrl({ india_affiliate_url: thirdParty }, 'in');
    expect(out).toBe(thirdParty);
    expect(out).not.toContain('amazon');
    expect(out).not.toContain('tag=alayainsider');
  });

  it('does not claim a marketplace for a non-Amazon host in either store', () => {
    const row = { india_affiliate_url: 'https://shop.example.com/p/42', us_affiliate_url: 'https://shop.example.com/p/42' };
    expect(productIndiaUrl(row)).not.toContain('amazon.in');
    expect(productUsUrl(row)).not.toContain('amazon.com');
  });

  it('keeps an existing tag instead of clobbering it', () => {
    const ownTag = 'https://www.amazon.in/dp/B0ABCDEFGH?tag=someone-else-21';
    expect(storeAffiliateUrl({ india_affiliate_url: ownTag }, 'in')).toContain('tag=someone-else-21');
  });

  it('fills in the partner tag when the stored link has none', () => {
    const untagged = 'https://www.amazon.in/dp/B0ABCDEFGH';
    expect(storeAffiliateUrl({ india_affiliate_url: untagged }, 'in')).toContain('tag=alayainsider-21');
  });

  it('preserves other tracking parameters exactly', () => {
    const withParams = 'https://www.amazon.in/dp/B0ABCDEFGH?tag=alayainsider-21&th=1&psc=1&linkCode=ogi';
    const out = storeAffiliateUrl({ india_affiliate_url: withParams }, 'in');
    const params = new URL(out).searchParams;
    expect(params.get('th')).toBe('1');
    expect(params.get('psc')).toBe('1');
    expect(params.get('linkCode')).toBe('ogi');
    expect(params.get('tag')).toBe('alayainsider-21');
  });

  it('returns nothing for a non-http stored value rather than a broken href', () => {
    expect(storeAffiliateUrl({ india_affiliate_url: 'javascript:alert(1)' }, 'in')).toBe('');
    expect(storeAffiliateUrl({ india_affiliate_url: '' }, 'in')).toBe('');
  });
});

describe('isAmazonHost', () => {
  it('recognises marketplaces', () => {
    for (const host of ['www.amazon.in', 'amazon.com', 'amazon.co.uk', 'www.amazon.de', 'amazon.com.au']) {
      expect(isAmazonHost(host)).toBe(true);
    }
  });

  it('rejects short links and everything else', () => {
    for (const host of ['amzn.to', 'shop.example.com', 'amazon.evil.com', 'notamazon.in', '', 'amazon']) {
      expect(isAmazonHost(host)).toBe(false);
    }
  });
});

describe('no buy button points at nothing', () => {
  it('every destination the panel would render is an absolute http(s) URL', () => {
    const rows = [
      { india_affiliate_url: INDIA, us_affiliate_url: US },
      { india_affiliate_url: 'https://shop.example.com/p/42', us_affiliate_url: '' },
      { india_affiliate_url: '', us_affiliate_url: '' },
      { india_affiliate_url: 'javascript:alert(1)', us_affiliate_url: 'data:text/html,x' },
    ];
    for (const row of rows) {
      for (const url of [productIndiaUrl(row), productUsUrl(row)]) {
        if (url === '') continue; // "no destination" is rendered as such
        expect(safeOutboundUrl(url)).toBe(url);
      }
    }
  });
});

describe('the comparison CTA is guarded too', () => {
  const fs = require('fs');
  const path = require('path');
  const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');

  it('derives its href through the outbound guard', () => {
    const page = read('src/app/(public)/compare/[slug]/page.tsx');
    expect(page).toContain('shop: comparisonDestination(p)');
    expect(page).toContain('href={p.shop.href}');
    expect(read('src/lib/retailer-destination.ts')).toContain('const raw = safeOutboundUrl(stored)');
  });

  it('renders a disabled note instead of an anchor when there is no destination', () => {
    const cta = read('src/components/public/CtaLink.tsx');
    expect(cta).toContain('const destination = safeOutboundUrl(href)');
    expect(cta).toContain('Shopping link unavailable');
  });
});

describe('the destination label is read from the URL, not assumed', () => {
  const fs = require('fs');
  const path = require('path');
  const src = fs.readFileSync(
    path.join(process.cwd(), 'src/components/public/DestinationSelector.tsx'),
    'utf8',
  );

  it('names the real provider and does not hardcode Amazon copy per column', () => {
    expect(src).toContain('Shop at ${d.provider}');
    expect(src).toContain('Check price at ${d.provider}');
    // The old code hardcoded 'Shop on Amazon.in' for whatever the href was.
    expect(src).not.toContain('Shop on Amazon.in<');
  });

  it('honours both admin switches', () => {
    expect(src).toContain('p.india_active');
    expect(src).toContain('p.global_active');
  });

  it('tells the visitor the link opens a new tab', () => {
    expect(src).toContain('opens in a new tab');
  });
});
