/**
 * GUARD — the buy panel names the SHOP, not the link (owner, 2026-11-30).
 *
 * He sent the live panel:
 *
 *   RETAILER
 *   Shop at link.amazon
 *   Check price at link.amazon (opens in a new tab)
 *
 * "Retailer" is a word no shopper uses, and "link.amazon" is the shape of a
 * shortened URL, not a shop — the visitor was being sent to an Amazon storefront
 * that the panel never named. His ruling: delete "Retailer", and call it
 * amazon.com worldwide / amazon.in for India, with an admin field to overrule
 * the wording when the link really goes somewhere else.
 *
 * The label now follows a stated order (src/lib/store-labels.ts): admin override
 * → the marketplace the URL names → the storefront this column serves (India
 * column = amazon.in, global column = amazon.com) → a retailer's own host.
 *
 * Rendered, not read off the source: the point is what a shopper sees.
 */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import DestinationSelector from '@/components/public/DestinationSelector';
import { resolveStore, storeRegionLabel } from '@/lib/store-labels';

const SHORT_IN = 'https://link.amazon/B064KJn45';
const SHORT_GLOBAL = 'https://link.amazon/B09qrAhNf';

/** The owner's published pyjama-shaped row, with the two short links he has. */
const product = (extra: Record<string, any> = {}) => ({
  id: 'p-ekouaer',
  name: 'Ekouaer Pyjama Set',
  live_store: 'in',
  india_active: true,
  india_affiliate_url: SHORT_IN,
  global_active: true,
  global_affiliate_url: SHORT_GLOBAL,
  us_affiliate_url: '',
  ...extra,
});

const render = (extra: Record<string, any> = {}) =>
  renderToStaticMarkup(React.createElement(DestinationSelector, { product: product(extra) }));

/**
 * Visible text only: strip tags and decode the entities React emits, so the
 * assertions are about the copy a shopper reads, not about escaping.
 */
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ');

describe('the panel never calls an Amazon shop "Retailer" or by its short link', () => {
  it('does not print "Retailer" anywhere', () => {
    expect(text(render())).not.toMatch(/Retailer/i);
  });

  it('does not print the short-link host as the shop name', () => {
    const copy = text(render());
    expect(copy).not.toMatch(/Shop (on|at) link\.amazon/i);
    expect(copy).not.toMatch(/Check price (on|at) link\.amazon/i);
  });

  it('names the India card amazon.in and the global card amazon.com', () => {
    const copy = text(render());
    expect(copy).toMatch(/Shop on amazon\.in/);
    expect(copy).toMatch(/Check price on amazon\.in/);
    expect(copy).toMatch(/Shop on amazon\.com/);
    expect(copy).toMatch(/Check price on amazon\.com/);
  });

  it('says out loud that a shortened link opens that store, so the shopper is not surprised', () => {
    expect(text(render())).toMatch(/Opens Amazon's shortened link/i);
  });

  it('keeps the honest price note and the affiliate disclosure beside every CTA', () => {
    const copy = text(render());
    expect(copy).toContain("We don't publish prices here");
    expect(copy).toContain('As an Amazon Associate I earn from qualifying purchases.');
  });
});

describe('an admin Store name overrules the wording', () => {
  it('shows the typed name verbatim on its own card', () => {
    const copy = text(render({ india_store_label: 'Amazon.in (India)' }));
    expect(copy).toMatch(/Shop on Amazon\.in \(India\)/);
    expect(copy).toMatch(/Check price on Amazon\.in \(India\)/);
  });

  it('global and India are independent fields', () => {
    const copy = text(render({ global_store_label: 'Amazon US', india_store_label: '' }));
    expect(copy).toMatch(/Shop on Amazon US/);
    expect(copy).toMatch(/Shop on amazon\.in/);
  });

  it('an empty field still derives the name — nothing regresses to a blank button', () => {
    const copy = text(render({ global_store_label: '', india_store_label: '' }));
    expect(copy).toMatch(/amazon\.in/);
    expect(copy).toMatch(/amazon\.com/);
    expect(copy).not.toMatch(/Check price on\s*\(/);
  });
});

describe('a real destination keeps its own name', () => {
  it('a named marketplace is named by its host, not flattened to .com', () => {
    const copy = text(render({ global_affiliate_url: 'https://www.amazon.co.uk/dp/B0TEST1234' }));
    expect(copy).toMatch(/Shop on amazon\.co\.uk/);
    expect(copy).toMatch(/International/);
  });

  it('a genuine non-Amazon retailer reads as that retailer, under Where to buy', () => {
    const copy = text(
      render({
        india_active: false,
        global_affiliate_url: 'https://www.instagram.com/shop/example',
        global_active: true,
      }),
    );
    expect(copy).toMatch(/Where to buy/);
    expect(copy).toMatch(/Shop at instagram\.com/);
    expect(copy).not.toMatch(/Retailer/i);
  });
});

describe('resolveStore / storeRegionLabel — the rule itself', () => {
  it('short links resolve to the storefront of their column', () => {
    expect(resolveStore('link.amazon', 'india').store).toBe('amazon.in');
    expect(resolveStore('link.amazon', 'global').store).toBe('amazon.com');
    expect(resolveStore('amzn.to', 'global').isAmazon).toBe(true);
  });

  it('the override wins, and is still treated as an Amazon shop when the link is one', () => {
    const identity = resolveStore('link.amazon', 'global', '  amazon.com  ');
    expect(identity).toEqual({ store: 'amazon.com', isAmazon: true, viaShortLink: true });
  });

  it('an ordinary retailer is not forced into Amazon wording', () => {
    const identity = resolveStore('shop.example', 'global');
    expect(identity.isAmazon).toBe(false);
    expect(identity.store).toBe('shop.example');
  });

  it('the region line is a place a shopper recognises, never "Retailer"', () => {
    for (const slot of ['india', 'global'] as const) {
      for (const host of ['link.amazon', 'amazon.in', 'amazon.com', 'amazon.co.uk', 'shop.example']) {
        expect(storeRegionLabel(resolveStore(host, slot), slot)).not.toMatch(/Retailer/i);
      }
    }
    expect(storeRegionLabel(resolveStore('link.amazon', 'india'), 'india')).toBe('India');
    expect(storeRegionLabel(resolveStore('link.amazon', 'global'), 'global')).toBe('Worldwide');
    expect(storeRegionLabel(resolveStore('amazon.com', 'global'), 'global')).toBe('United States');
  });
});
