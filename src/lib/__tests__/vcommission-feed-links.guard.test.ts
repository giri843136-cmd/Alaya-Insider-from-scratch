/**
 * GUARD — a feed that ships its own tracking link must never be converted to
 * raw merchant URLs.
 *
 * The incident (2026-12-10, Ajio/vCommission campaign 10364): the feed carries
 * BOTH `url` (the raw ajio.com product page) and `tracking_url` (the
 * track.vcommission.com click link that actually pays). The alias table listed
 * `url` first and never read `tracking_url` at all, so all 92 rows converted
 * cleanly and every one of them earned nothing. The converter's own report said
 * so — "links that earn nothing 92" — but the output was still written.
 *
 * Two separate defects are pinned here:
 *   1. the paying column was not read;
 *   2. `track.vcommission.com` was not a recognised affiliate redirect, so even
 *      when the right URL was used it would have been called "not proven".
 */
import { isDeeplink, parseFeed, convertFeed, hostOf } from '../admitad-feed';

const HEADER = [
  'preview_url', 'campaign_id', 'campaign_title', 'tracking_url', 'product_id',
  'availability', 'condition', 'description', 'image_url', 'url', 'name', 'price',
  'brand', 'product_type', 'sale_price', 'rating', 'rating_count',
].join(',');

const ROW = [
  'https://www.ajio.com/x/p/1_black',
  '10364',
  'Ajio.com Ecommerce CPS - India',
  'https://track.vcommission.com/click?campaign_id=10364&pub_id=134252&url=https%3A%2F%2Fwww.ajio.com%2Fx%2Fp%2F1_black',
  '1_black',
  'in stock',
  'new',
  'Black, Women Floral Print Fit & Flare Dress perfect for Casual occasion.',
  'https://assets.ajio.com/1.jpg',
  'https://www.ajio.com/x/p/1_black',
  'FIORRA Women Floral Print Fit & Flare Dress (Black)',
  '4499',
  'FIORRA',
  'Women > Western Wear > Dresses',
  '945',
  '3.3',
  '0',
].map((c) => (/[",]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',');

const FEED = `${HEADER}\r\n${ROW}\r\n`;

describe('vCommission tracking links', () => {
  it('recognises track.vcommission.com as a paying redirect', () => {
    expect(isDeeplink('https://track.vcommission.com/click?campaign_id=10364&url=x')).toBe(true);
    expect(isDeeplink('https://www.vcommission.com/some/short')).toBe(true);
    // A merchant page must still never count as a deeplink.
    expect(isDeeplink('https://www.ajio.com/x/p/1_black')).toBe(false);
  });

  it('reads tracking_url in preference to the raw merchant url', () => {
    const feed = parseFeed(FEED);
    const out = convertFeed(feed, { department: 'Fashion', category: 'Dresses' });
    expect(out.rows).toHaveLength(1);
    const url = out.rows[0].global_affiliate_url;
    expect(url).toContain('track.vcommission.com');
    // The raw page must not survive as the outbound link.
    expect(url).not.toBe('https://www.ajio.com/x/p/1_black');
    // And it must be reported as payable.
    expect(out.linkWarnings).toHaveLength(0);
  });

  it('alias order keeps tracking_url ahead of url', () => {
    // Reading the file is the point: order is the fix, and a future tidy-up
    // that sorts the list alphabetically would silently restore the bug.
    const src = require('fs').readFileSync(
      require('path').join(process.cwd(), 'src/lib/admitad-feed.ts'), 'utf8',
    );
    const urlLine = /url:\s*\[([\s\S]*?)\]/.exec(src)?.[1] ?? '';
    const idx = (name: string) => urlLine.indexOf(`'${name}'`);
    expect(idx('tracking_url')).toBeGreaterThanOrEqual(0);
    expect(idx('tracking_url')).toBeLessThan(idx('url'));
  });

  it('an untracked merchant page is still reported, not silently accepted', () => {
    // A feed with only a raw url and no tracking column must still warn.
    const noTracking = FEED.replace('tracking_url,', 'zzz_unused,').replace(/,https:\/\/track\.vcommission\.com[^,]*,/, ',https://www.ajio.com/x/p/1_black,');
    const feed = parseFeed(noTracking);
    const out = convertFeed(feed, { department: 'Fashion', category: 'Dresses' });
    if (out.rows.length > 0) {
      expect(out.linkWarnings.length).toBeGreaterThan(0);
    }
  });

  it('hostOf normalises the click host', () => {
    expect(hostOf('https://track.vcommission.com/click?x=1')).toBe('track.vcommission.com');
  });
});
