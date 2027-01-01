/**
 * AFFILIATE LINK HEALTH (owner, 2026-12-04).
 *
 * "Make sure the generated affiliate links operate correctly and target actions
 * for them will be counted in future reports."
 *
 * The owner pasted one of his own product pages into Admitad's Link Checker and
 * got "Error in URL": that tool only accepts AFFILIATE-NETWORK links, and a
 * product page on alayainsider.com is not one. Rather than explain it once and
 * wait for the next time, the same three questions are answered here, for one
 * pasted link or for the whole catalogue:
 *
 *   1. Is this actually an affiliate link? (network, program, destination)
 *   2. Will the click be ATTRIBUTED? An Admitad deeplink without a `subid`
 *      still credits the account, but the report cannot say which page or
 *      product earned it — so this is reported as a tracking gap, not a pass.
 *   3. Does it still work? Only approved direct retailer pages are requested, and every redirect
 *      is classified before it can generate an affiliate click.
 *
 * Nothing here writes. It reads a stored link, or a pasted one, and says what
 * it is, what it will record, and what it answered.
 */

import { ADMITAD_HOSTS, safeOutboundUrl, withAffiliateTracking } from './outbound-url';
import { isAffiliateHopHost, isAmazonShortHost, isMarketplaceHost } from './store-labels';
import { assertPublicRemoteUrl } from './remote-fetch-guard';

/** Link shorteners the owner listed; they are resolved, not guessed at. */
export const SHORTENERS: Record<string, string> = {
  'bit.ly': 'bit.ly',
  'goo.gl': 'goo.gl',
  'vk.cc': 'vk.cc',
  'eb.by': 'eb.by',
  'tinyurl.com': 'tinyurl.com',
  'is.gd': 'is.gd',
  'clck.ru': 'clck.ru',
  'tr.im': 'tr.im',
  'snipurl.com': 'snipurl.com',
  'u.to': 'u.to',
  'tiny.cc': 'tiny.cc',
};

export type LinkFacts = {
  url: string;
  kind: 'affiliate' | 'shortener' | 'own-site' | 'other' | 'invalid';
  network: 'admitad' | 'vcommission' | 'amazon' | 'chicme' | 'none';
  programId: string;
  destination: string;
  destinationOk: boolean;
  tracked: boolean;
  issues: string[];
};

export type LinkCheck = LinkFacts & {
  reachable: boolean;
  status?: number;
  finalUrl?: string;
  ms: number;
  hops: number;
};

function hostOf(url: URL): string {
  return url.hostname.toLowerCase().replace(/^www\./, '');
}

/** What this link is, and whether its click will be attributable. Read-only. */
export function inspectAffiliateUrl(raw: string): LinkFacts {
  const base: LinkFacts = {
    url: String(raw || '').trim(),
    kind: 'invalid',
    network: 'none',
    programId: '',
    destination: '',
    destinationOk: false,
    tracked: false,
    issues: [],
  };
  if (!base.url) return { ...base, issues: ['no link given'] };

  let url: URL;
  try {
    url = new URL(base.url);
  } catch {
    return { ...base, issues: ['that is not a URL — it needs the whole thing, starting with https://'] };
  }
  if (url.hostname === 'api.vcommission.com' || Array.from(url.searchParams.keys()).some(k => /^api_?key$/i.test(k))) {
    return { ...base, url: '', issues: ['Use a product tracking URL. Publisher API URLs are private.'] };
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return { ...base, issues: ['the link is not http(s)'] };
  }
  if (url.username || url.password) return { ...base, url: '', issues: ['Credentials in product URLs are not permitted.'] };
  if (url.protocol === 'http:') base.issues.push('the link is http, not https');

  const host = hostOf(url);

  // The mistake that started this: our own product page pasted into a checker
  // that only understands affiliate-network links.
  if (host === 'alayainsider.com' || host.endsWith('.alayainsider.com')) {
    return {
      ...base,
      kind: 'own-site',
      issues: [
        ...base.issues,
        'this is your own product page, not an affiliate link — a checker (or a click) cannot earn from it. Use the link the Buy button points at.',
      ],
    };
  }

  if (isAmazonShortHost(host)) {
    return { ...base, kind: 'shortener', network: 'amazon',
      issues: ['Amazon short link. The marketplace and tag require verification in Associates.'] };
  }

  if (Object.hasOwn(SHORTENERS, host)) {
    return {
      ...base,
      kind: 'shortener',
      issues: [...base.issues, `shortened by ${SHORTENERS[host]} — the destination is only known after following it`],
    };
  }

  if (url.hostname === 'track.vcommission.com') {
    const single = (key: string) => {
      const values = url.searchParams.getAll(key);
      return values.length === 1 ? values[0] : '';
    };
    const programId = single('campaign_id');
    const publisher = single('pub_id');
    const destination = safeOutboundUrl(single('url'));
    const target = destination ? new URL(destination) : null;
    const expected = programId === '10364' ? 'ajio.com' : programId === '10240' ? 'tatacliq.com' : '';
    const validClick = url.protocol === 'https:' && url.pathname === '/click' &&
      !url.port && !url.username && !url.password;
    const tracked = validClick && /^[1-9]\d*$/.test(programId) && publisher === '134252';
    const destinationOk = !!target && target.protocol === 'https:' && !target.port &&
      !!expected && hostOf(target) === expected &&
      (programId === '10364' ? /\/p\/[^/]+\/?$/i : /\/p-mp\d+\/?$/i).test(target.pathname);
    return {
      ...base, kind: 'affiliate', network: 'vcommission', programId, destination, tracked, destinationOk,
      issues: [
        ...base.issues,
        ...(!validClick ? ['Expected an HTTPS vCommission /click link.'] : []),
        ...(!expected ? ['Campaign is missing or outside the configured Ajio and Tata CLiQ campaigns.'] : []),
        ...(publisher !== '134252' ? ['Missing or mismatched publisher ID.'] : []),
        ...(!destinationOk ? ['Check the encoded product URL against the campaign retailer and product path.'] : []),
      ],
    };
  }

  if (ADMITAD_HOSTS.has(host)) {
    const destinations = url.searchParams.getAll('ulp');
    const ulp = destinations.length === 1 ? destinations[0] : '';
    const programId = url.searchParams.get('f_id') || url.searchParams.get('campaign_id') || '';
    let destinationOk = false;
    let destinationHost = '';
    if (ulp) {
      try {
        const target = new URL(ulp);
        destinationHost = hostOf(target);
        destinationOk = target.protocol === 'https:' && Boolean(safeOutboundUrl(ulp)) &&
          !target.port && !isAffiliateHopHost(destinationHost) && destinationHost !== 'track.vcommission.com' &&
          destinationHost !== 'alayainsider.com' && !destinationHost.endsWith('.alayainsider.com') &&
          !Object.hasOwn(SHORTENERS, destinationHost) && !isAmazonShortHost(destinationHost);
      } catch {
        destinationOk = false;
      }
    }
    const tracked = Boolean(url.searchParams.get('subid') || url.searchParams.get('subid1'));
    return {
      ...base,
      kind: 'affiliate',
      network: 'admitad',
      programId,
      destination: ulp,
      destinationOk,
      tracked,
      issues: [
        ...base.issues,
        ...(programId ? [] : ['no program id (f_id) — the click would not be credited to a campaign']),
        ...(ulp ? [] : ['no destination (ulp) — the click has nowhere to land']),
        ...(ulp && !destinationOk ? ['the destination is not a valid https product page'] : []),
        ...(tracked
          ? []
          : ['no subid — the click is credited to the account but your reports cannot say which product earned it']),
      ],
    };
  }

  if (isMarketplaceHost(host)) {
    const tags = url.searchParams.getAll('tag');
    const tag = tags.length === 1 ? tags[0].trim() : '';
    const productPath = url.protocol === 'https:' && !url.port &&
      /\/(?:dp|gp\/product|gp\/aw\/d)\/[a-z0-9]{10}(?:\/|$)/i.test(url.pathname);
    return {
      ...base,
      kind: 'affiliate',
      network: 'amazon',
      programId: tag,
      destination: url.toString(),
      destinationOk: productPath,
      tracked: Boolean(tag),
      issues: [...base.issues,
        ...(!productPath ? ['Expected an HTTPS Amazon product URL with a complete ASIN, not a storefront or search.'] : []),
        ...(tag ? [] : ['Missing or ambiguous tag. Check the final button URL for its Amazon Associates tag.'])],
    };
  }

  if (host.endsWith('chicme.com')) {
    return {
      ...base,
      kind: 'other',
      network: 'chicme',
      destination: url.toString(),
      destinationOk: true,
      issues: [...base.issues, 'this is the supplier page itself, not an affiliate link — a click here pays nothing'],
    };
  }

  return {
    ...base,
    kind: 'other',
    issues: [...base.issues, `the host ${host} is not a known affiliate network, shortener or supplier`],
  };
}

/** Only these currently supported retailer product paths can be probed without
 * entering an affiliate publisher redirect. New networks are format-only until
 * their merchant product destinations have been explicitly supported here. */
function plainMerchantUrl(raw: string): string {
  const safe = safeOutboundUrl(raw);
  if (!safe) return '';
  const url = new URL(safe);
  const host = hostOf(url);
  if (url.protocol !== 'https:' || url.port) return '';
  const allowed = host === 'ajio.com' ? /\/p\/[^/]+\/?$/i.test(url.pathname)
    : host === 'tatacliq.com' ? /\/p-mp\d+\/?$/i.test(url.pathname)
    : host === 'chicme.com' ? /\/products\/[^/]+\/?$/i.test(url.pathname) : false;
  if (!allowed) return '';
  // These retailers identify the PDP in its path. Keep only explicit variant
  // keys; discard tracking, opaque redirect and other unknown query values.
  for (const key of Array.from(url.searchParams.keys())) {
    if (!/^(colour|color|size|variant|sku|pid)$/i.test(key)) url.searchParams.delete(key);
  }
  url.hash = '';
  return url.toString();
}

/**
 * Diagnose link format and, only for supported retailers, merchant response.
 * Never fetch the tracking URL itself, even on a pasted single-link check or
 * after a shortener redirects. Amazon is always format-only. The merchant's
 * answer cannot establish that a campaign is live or a click earns commission.
 */
export async function checkAffiliateUrl(
  raw: string,
  deps: { fetchImpl?: (url: string, init?: any) => Promise<Response>; timeoutMs?: number } = {},
): Promise<LinkCheck> {
  const started = Date.now();
  const fetchImpl = deps.fetchImpl ?? ((u, init) => fetch(u, init));
  const timeoutMs = deps.timeoutMs ?? 8000;
  let facts = inspectAffiliateUrl(raw);
  let current = facts.url;
  let hops = 0;
  let merchantHost = '';
  const result = (reachable: boolean, extra: Partial<LinkCheck> = {}, issue?: string): LinkCheck => ({
    ...facts, reachable, ms: Date.now() - started, hops, ...extra,
    issues: [...facts.issues, ...(issue ? [issue] : [])],
  });
  const isMockedFetch = Boolean(deps.fetchImpl);

  for (let hop = 0; hop < 4; hop += 1) {
    const candidate = inspectAffiliateUrl(current);
    if (candidate.kind === 'invalid' || candidate.kind === 'own-site' || candidate.network === 'amazon') {
      if (!merchantHost) facts = candidate;
      return result(false, {}, 'Format only. Stopped before requesting this destination.');
    }
    // Keep the original network identity unless resolving an opaque shortener.
    if (!merchantHost && facts.kind === 'shortener' && candidate.kind !== 'shortener') facts = candidate;
    if (candidate.kind === 'affiliate') {
      if (merchantHost) return result(false, {}, 'Stopped before following a merchant redirect through an affiliate network.');
      facts = candidate;
      if (!candidate.destinationOk || (candidate.network === 'vcommission' && !candidate.tracked)) return result(false);
      current = plainMerchantUrl(candidate.destination);
      if (!current) return result(false, {}, 'Format only. The decoded retailer is not a supported direct product destination.');
    } else if (candidate.kind === 'shortener') {
      const short = new URL(current);
      if (short.protocol !== 'https:' || short.port) return result(false, {}, 'Format only. Only standard HTTPS shortener URLs may be resolved.');
      if (merchantHost) return result(false, {}, 'Stopped before following a merchant redirect through a shortener.');
    } else {
      current = plainMerchantUrl(current);
      if (!current) return result(false, {}, 'Format only. This URL is not a supported direct retailer product page.');
    }
    if (candidate.kind !== 'shortener') {
      const host = hostOf(new URL(current));
      if (merchantHost && merchantHost !== host) return result(false, {}, 'Stopped at a redirect to a different retailer; verify the final product manually.');
      merchantHost = host;
    }

    let response: Response;
    try {
      await assertPublicRemoteUrl(current, { skipDns: isMockedFetch });
      hops += 1;
      response = await fetchImpl(current, {
        redirect: 'manual',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-GB,en;q=0.9',
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error: any) {
      const msg = String(error?.message ?? error);
      return result(false, {}, error?.name === 'TimeoutError' || error?.name === 'AbortError'
        ? `no answer in ${Math.round(timeoutMs / 1000)} s`
        : msg.startsWith('Refused ') ? msg : `the request failed (${msg.slice(0, 80)})`);
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) return result(false, { status: response.status }, `answered ${response.status} with no destination`);
      try { current = new URL(location, current).toString(); }
      catch { return result(false, { status: response.status }, 'Invalid redirect destination.'); }
      // Classification and the allow-list run before the next remote request.
      continue;
    }
    // An opaque short URL's 200 does not prove a merchant was reached.
    if (!merchantHost) return result(false, { status: response.status }, 'No supported merchant destination could be verified.');
    return result(response.ok, { status: response.status, finalUrl: current },
      response.ok ? undefined : `the destination answered HTTP ${response.status}`);
  }
  return result(false, {}, 'it redirected more than four times');
}

/**
 * THE CLICK THAT MUST BE COUNTED.
 *
 * Admitad credits an account from the deeplink alone, but a report can only say
 * WHICH product earned a click if the link carries a `subid`. Added at the
 * redirect boundary, never stored: the catalogue keeps the link the feed sent,
 * and only links on a known affiliate host are touched at all.
 */
export { withAffiliateTracking };
