/**
 * GUARD — affiliate links must work AND be counted (owner, 2026-12-04).
 *
 * "Make sure the generated affiliate links operate correctly and target actions
 * for them will be counted in future reports."
 *
 * The mistake this exists to prevent, exactly as it happened: the owner pasted
 * one of his own product pages into Admitad's Link Checker and got "Error in
 * URL". A product page is not an affiliate link; a checker should say so in
 * words, and the site should never send a click to a link whose earnings cannot
 * be attributed.
 */
import fs from 'fs';
import path from 'path';
import { inspectAffiliateUrl, checkAffiliateUrl, withAffiliateTracking } from '@/lib/affiliate-health';

const ADMITAD =
  'https://rzekl.com/g/gf807z8tar55b15ccae6312b8f391a/?f_id=25178&ulp=' +
  encodeURIComponent('https://www.chicme.com/products/womens-one-shoulder-sequin-jumpsuit?utm_source=admitad');

const OWN_PAGE =
  'https://alayainsider.com/product/women-s-one-shoulder-sequin-jumpsuit-elegant-long-sleeve-wide-leg-evening-jumpsuit-with-detachable-clear-straps';

describe('what a link actually is', () => {
  it('names the owner\u2019s own product page instead of "Error in URL"', () => {
    const facts = inspectAffiliateUrl(OWN_PAGE);
    expect(facts.kind).toBe('own-site');
    expect(facts.issues[0]).toMatch(/your own product page, not an affiliate link/i);
  });

  it('reads an Admitad deeplink: program, destination, and whether clicks are attributable', () => {
    const facts = inspectAffiliateUrl(ADMITAD);
    expect(facts).toMatchObject({ kind: 'affiliate', network: 'admitad', programId: '25178', destinationOk: true });
    expect(facts.tracked).toBe(false); // no subid yet
    expect(facts.issues.join(' ')).toMatch(/no subid/i);
  });

  it('passes a link that carries its subid', () => {
    const facts = inspectAffiliateUrl(`${ADMITAD}&subid=alayainsider&subid1=satin-dress`);
    expect(facts.tracked).toBe(true);
    expect(facts.issues).toEqual([]);
  });

  it('flags a supplier page link: it pays nothing', () => {
    const facts = inspectAffiliateUrl('https://www.chicme.com/products/womens-satin-dress');
    expect(facts.kind).toBe('other');
    expect(facts.issues.join(' ')).toMatch(/not an affiliate link/i);
  });

  it('recognises the shorteners the owner listed', () => {
    for (const short of ['https://bit.ly/abc', 'https://tinyurl.com/abc', 'https://vk.cc/abc', 'https://is.gd/abc']) {
      expect(inspectAffiliateUrl(short).kind).toBe('shortener');
    }
  });

  it('says a nonsense string is not a URL', () => {
    expect(inspectAffiliateUrl('not a link').kind).toBe('invalid');
  });
});

describe('the click that must be counted', () => {
  it('adds subid and subid1 without touching the destination', () => {
    const tracked = withAffiliateTracking(ADMITAD, 'satin-slip-dress');
    const url = new URL(tracked);
    expect(url.searchParams.get('subid')).toBe('alayainsider');
    expect(url.searchParams.get('subid1')).toBe('satin-slip-dress');
    expect(url.searchParams.get('ulp')).toBe(new URL(ADMITAD).searchParams.get('ulp'));
    expect(url.searchParams.get('f_id')).toBe('25178');
  });

  it('never overwrites a subid the network already set, and never re-adds one', () => {
    const once = withAffiliateTracking(ADMITAD, 'a');
    expect(withAffiliateTracking(once, 'b')).toBe(once);
    const own = `${ADMITAD}&subid=partner-x`;
    expect(new URL(withAffiliateTracking(own, 'a')).searchParams.get('subid')).toBe('partner-x');
  });

  it('leaves links it does not own alone', () => {
    const amazon = 'https://www.amazon.in/dp/B0ABCDE?tag=alaya-21';
    expect(withAffiliateTracking(amazon, 'x')).toBe(amazon);
  });

  it('is applied at the redirect boundary, not to stored rows', () => {
    const route = fs.readFileSync(path.join(process.cwd(), 'src/app/go/[slug]/route.ts'), 'utf8');
    expect(route).toContain('withAffiliateTracking(redirectUrl, product.slug)');
    // The stored link is what the feed sent; the subid is added as it leaves.
    expect(route).not.toMatch(/UPDATE products SET global_affiliate_url/);
  });
});

describe('following a link to its answer', () => {
  const ok = () => new Response('<html>ok</html>', { status: 200, headers: { 'content-type': 'text/html' } });

  it('resolves a shortener to a plain merchant without calling the Admitad redirect', async () => {
    const calls: string[] = [];
    const check = await checkAffiliateUrl('https://bit.ly/abc', {
      fetchImpl: async (url: string) => {
        calls.push(url);
        if (url.startsWith('https://bit.ly/abc')) {
          return new Response('', { status: 302, headers: { location: ADMITAD } });
        }
        if (url.includes('rzekl.com')) throw new Error('Never send a publisher click');
        return ok();
      },
    });
    expect(calls).toEqual(['https://bit.ly/abc', 'https://www.chicme.com/products/womens-one-shoulder-sequin-jumpsuit']);
    expect(check.reachable).toBe(true);
    expect(check.hops).toBe(2);
    expect(check.finalUrl).toBe('https://www.chicme.com/products/womens-one-shoulder-sequin-jumpsuit');
    expect(check.network).toBe('admitad');
  });

  it('probes only the decoded merchant for a direct Admitad link', async () => {
    const calls: string[] = [];
    const check = await checkAffiliateUrl(ADMITAD, { fetchImpl: async (u) => { calls.push(u); return ok(); } });
    expect(calls).toEqual(['https://www.chicme.com/products/womens-one-shoulder-sequin-jumpsuit']);
    expect(check.reachable).toBe(true);
  });

  it('never probes ALAYA redirect, Amazon, unknown network or a nested tracking destination', async () => {
    const fetchImpl = jest.fn(async () => ok());
    const nested = ADMITAD.replace(/ulp=.*/, 'ulp=' + encodeURIComponent('https://alayainsider.com/go/item'));
    for (const raw of ['https://alayainsider.com/go/item', 'https://www.amazon.in/dp/B012345678?tag=test',
      'https://www.awin1.com/cread.php?awinmid=1', nested]) {
      expect((await checkAffiliateUrl(raw, {fetchImpl})).reachable).toBe(false);
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('stops a merchant redirect before tracking, own-site, or a different merchant', async () => {
    for (const dest of [ADMITAD, 'https://alayainsider.com/go/item', 'https://www.ajio.com/shoe/p/1']) {
      const fetchImpl = jest.fn(async () => new Response('', {status:302, headers:{location:dest}}));
      expect((await checkAffiliateUrl(ADMITAD, {fetchImpl})).reachable).toBe(false);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    }
  });

  it('flags search/storefront Amazon links and duplicate Associates tags', () => {
    expect(inspectAffiliateUrl('https://www.amazon.in/s?k=shirt&tag=foo').destinationOk).toBe(false);
    expect(inspectAffiliateUrl('https://www.amazon.in/dp/B012345678?tag=foo&tag=bar').tracked).toBe(false);
    expect(inspectAffiliateUrl('https://www.amazon.in/dp/B012345678?tag=foo')).toMatchObject({destinationOk:true, tracked:true});
  });

  it('reports the destination\u2019s own refusal', async () => {
    const check = await checkAffiliateUrl(ADMITAD, {
      fetchImpl: async () => new Response('gone', { status: 404 }),
    });
    expect(check.reachable).toBe(false);
    expect(check.status).toBe(404);
    expect(check.issues).toContain('the destination answered HTTP 404');
  });

  it('reports silence as silence', async () => {
    const check = await checkAffiliateUrl(ADMITAD, {
      fetchImpl: async () => {
        const error: any = new Error('timed out');
        error.name = 'TimeoutError';
        throw error;
      },
    });
    expect(check.reachable).toBe(false);
    expect(check.issues.join(' ')).toMatch(/no answer in 8 s/);
  });

  it('stops a redirect loop instead of chasing it', async () => {
    const check = await checkAffiliateUrl('https://bit.ly/loop', {
      fetchImpl: async (url: string) =>
        new Response('', { status: 302, headers: { location: url.includes('loop') ? 'https://bit.ly/loop2' : 'https://bit.ly/loop' } }),
    });
    expect(check.reachable).toBe(false);
    expect(check.issues.join(' ')).toMatch(/redirected more than four times/i);
  });
});

describe('the checker is gated and read-only', () => {
  const ROOT = path.join(process.cwd());
  const route = fs.readFileSync(path.join(ROOT, 'src/app/api/admin/products/link-health/route.ts'), 'utf8');
  const panel = fs.readFileSync(path.join(ROOT, 'src/components/admin/LinkHealthPanel.tsx'), 'utf8');
  const page = fs.readFileSync(path.join(ROOT, 'src/app/admin/products/page.tsx'), 'utf8');

  it('is double-gated like every /api/admin route', () => {
    expect(route).toContain('getAuthUser');
    expect(route).toContain("{ error: 'Unauthorized' }, { status: 401 }");
  });

  it('never rewrites a stored link', () => {
    expect(route).not.toMatch(/UPDATE products|INSERT INTO|DELETE FROM/);
  });

  it('is on Admin → Products and offers both checks', () => {
    expect(page).toContain('<LinkHealthPanel />');
    expect(panel).toContain('Check link');
    expect(panel).toContain('Check catalogue');
  });
});
