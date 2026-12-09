/**
 * GUARD — the affiliate network is not the shop (owner, 2026-12-04).
 *
 * He sent the live buy panel of a ChicMe dress:
 *
 *   Worldwide
 *   Shop at rzekl.com
 *   Check price at rzekl.com (opens in a new tab)
 *
 * "rzekl.com is [the network] — we are promoting ChicMe brand products, not
 * rzekl.com". And on the same page, which is not an Amazon product:
 *
 *   Listing images and availability are shown on Amazon
 *   As an Amazon Associate I earn from qualifying purchases.
 *   Direct Amazon listing · Price shown on Amazon
 *
 * So two rules are pinned here:
 *   1. a deeplink is named by where it LANDS (chicme.com → ChicMe), never by
 *      the hop that forwards the click (rzekl.com, ad.admitad.com …);
 *   2. Amazon's sentence and Amazon's claims appear only where an Amazon link
 *      is actually rendered — our own commission wording everywhere else.
 *
 * Amazon links keep behaving exactly as before: that is covered by
 * buy-panel-names-the-store.guard.test.ts and must not be disturbed here.
 */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import DestinationSelector from '@/components/public/DestinationSelector';
import { promotedTarget, resolveDestination, isAffiliateHopHost } from '@/lib/store-labels';

/** The exact deeplink from the owner's message. */
const CHICME_DEeplink =
  'https://rzekl.com/g/gf807z8tar55b15ccae6312b8f391a/?f_id=25178&ulp=https%3A%2F%2Fwww.chicme.com%2Fproducts%2Fwomens-sleeveless-midi-dress-gold-buckle-ruched-front-slit-bodycon-dress%3Futm_source%3Dadmitad%26utm_currency%3DEUR';

const chicmeProduct = (extra: Record<string, any> = {}) => ({
  id: 'p-midi',
  name: "Women's Sleeveless Midi Dress",
  brand_name: 'ChicMe',
  live_store: 'us',
  india_active: true,
  india_affiliate_url: CHICME_DEeplink,
  global_active: true,
  global_affiliate_url: CHICME_DEeplink,
  us_affiliate_url: '',
  ...extra,
});

const render = (extra: Record<string, any> = {}) =>
  renderToStaticMarkup(React.createElement(DestinationSelector, { product: chicmeProduct(extra) }));

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ');

describe('a deeplink is named by where it lands', () => {
  it('unwraps the Admitad hop out of ulp=', () => {
    expect(promotedTarget(CHICME_DEeplink)).toEqual({ host: 'chicme.com', hopHost: 'rzekl.com' });
  });

  it('knows the forwarding hosts for what they are', () => {
    expect(isAffiliateHopHost('rzekl.com')).toBe(true);
    expect(isAffiliateHopHost('ad.admitad.com')).toBe(true);
    expect(isAffiliateHopHost('chicme.com')).toBe(false);
  });

  it('names the brand the panel is promoting', () => {
    const d = resolveDestination(CHICME_DEeplink, 'global', null, 'ChicMe');
    expect(d.store).toBe('ChicMe');
    expect(d.program).toBe('brand');
    expect(d.isAmazon).toBe(false);
    expect(d.host).toBe('chicme.com');
    expect(d.viaHop).toBe(true);
  });

  it('still falls back to the destination host when there is no brand to name', () => {
    expect(resolveDestination(CHICME_DEeplink, 'global').store).toBe('chicme.com');
  });

  it('an admin Store name still wins over everything', () => {
    expect(resolveDestination(CHICME_DEeplink, 'global', 'ChicMe Official', 'ChicMe').store).toBe('ChicMe Official');
  });

  it('Amazon links are untouched by the new rule', () => {
    expect(resolveDestination('https://link.amazon/B064KJn45', 'india', null, 'ChicMe').store).toBe('amazon.in');
    expect(resolveDestination('https://www.amazon.co.uk/dp/B0TEST1234', 'global', null, 'ChicMe').program).toBe('amazon');
  });
});

describe('the live panel on a ChicMe product', () => {
  const copy = text(render());

  it('never prints the network as the shop', () => {
    expect(copy).not.toMatch(/Shop at rzekl/i);
    expect(copy).not.toMatch(/Check price at rzekl/i);
    expect(copy).not.toMatch(/rzekl\.com/);
  });

  it('names the brand instead', () => {
    expect(copy).toMatch(/Shop at ChicMe/);
    expect(copy).toMatch(/Check price at ChicMe/);
    expect(copy).toMatch(/Opens ChicMe in a new tab/);
  });

  it('does not send the shopper to Amazon in words', () => {
    expect(copy).not.toMatch(/Amazon/);
  });

  it('does not print the price sentence twice', () => {
    const hits = copy.match(/We don't publish prices here/g) || [];
    expect(hits).toHaveLength(1);
  });

  it('carries our commission disclosure, not Amazon programme wording', () => {
    expect(copy).toContain('We may earn a commission from qualifying purchases made through this link.');
    expect(copy).not.toContain('As an Amazon Associate');
  });

  it('an Amazon product still gets Amazon wording and Amazon sentence', () => {
    const amazon = text(
      render({ global_affiliate_url: 'https://www.amazon.com/dp/B0TEST1234', india_active: false }),
    );
    expect(amazon).toMatch(/Shop on amazon\.com/);
    expect(amazon).toContain('As an Amazon Associate I earn from qualifying purchases.');
  });

  it('the page copy that named Amazon on every product now follows the link', () => {
    const page = require('fs').readFileSync(
      require('path').join(process.cwd(), 'src/app/(public)/product/[slug]/page.tsx'),
      'utf8',
    );
    // Comments may quote the old copy (they explain the fix); the rendered
    // strings may not contain it.
    const rendered = page.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(rendered).not.toContain('shown on Amazon');
    expect(rendered).not.toContain('Direct Amazon listing');
    expect(rendered).not.toContain('Price shown on Amazon');
    expect(page).toContain('Check the retailer listing for product images, details and availability.');
    expect(rendered).not.toContain('Direct from');
  });

  it('the product page hands the panel the brand and the Store name fields', () => {
    // It used to pass only ids and URLs — so the panel could not name the brand
    // (it printed chicme.com) and the admin Store name field was ignored here.
    const page = require('fs').readFileSync(
      require('path').join(process.cwd(), 'src/app/(public)/product/[slug]/page.tsx'),
      'utf8',
    );
    expect(page).toMatch(/brand_name: product\.brand_name/);
    expect(page).toMatch(/global_store_label: product\.global_store_label/);
    expect(page).toMatch(/india_store_label: product\.india_store_label/);
  });

  it('cards no longer promise an Amazon price', () => {
    const fs = require('fs');
    const path = require('path');
    for (const f of ['src/components/public/ProductCard.tsx', 'src/components/public/ProductRail.tsx']) {
      const src = fs.readFileSync(path.join(process.cwd(), f), 'utf8');
      expect(src).not.toContain('See live price on Amazon');
    }
  });
});
