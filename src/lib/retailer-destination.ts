import {usOnlyVisible} from './global-market-scope';
import { safeOutboundUrl, withAffiliateTracking } from './outbound-url';
import { promotedTarget } from './store-labels';

export function clickMarket(href: string, indiaFallback: boolean) {
  const { host } = promotedTarget(href);
  const india = ['ajio.com', 'tatacliq.com', 'amazon.in'].includes(host)
    || (host !== 'amazon.com' && indiaFallback);
  return india ? { store: 'in', destination_type: 'india' } as const
    : { store: 'us', destination_type: 'global' } as const;
}

// The enriched regional URL may add a missing Associates tag. Only use that
// enhancement when the underlying marketplace and complete URL still match.
export function regionalLink(stored: unknown, enriched: unknown) {
  const raw = safeOutboundUrl(stored);
  const tagged = safeOutboundUrl(enriched);
  if (!raw || !tagged || raw === tagged) return raw || tagged;
  const a = new URL(raw);
  const b = new URL(tagged);
  if (!/^(www\.)?amazon\.(in|com)$/.test(a.hostname) || a.searchParams.get('tag') || !b.searchParams.get('tag')) return raw;
  a.hostname = a.hostname.replace(/^www\./, '');
  b.hostname = b.hostname.replace(/^www\./, '');
  a.searchParams.delete('tag');
  b.searchParams.delete('tag');
  return a.href === b.href ? tagged : raw;
}

export function comparisonDestination(p: Record<string, unknown>) {
  const restricted=p.global_market_scope==='us_only';
  if(restricted){const href=usOnlyVisible(p.global_market_scope,typeof p.visitor_country==='string'?p.visitor_country:null)&&p.global_active?safeOutboundUrl(p.global_affiliate_url):'';
    return {href:href?withAffiliateTracking(href,String(p.slug||'')):'',store:'us',destination_type:'global'} as const;}
  const usFirst = p.live_store === 'us';
  const inUrl = p.india_active ? regionalLink(p.india_affiliate_url, p.amazon_in_url) : '';
  const usUrl = p.global_active ? regionalLink(p.us_affiliate_url, p.amazon_us_url) || safeOutboundUrl(p.global_affiliate_url) : '';
  const chosen = usFirst ? usUrl || inUrl : inUrl || usUrl;
  const href = chosen ? withAffiliateTracking(chosen, String(p.slug || '')) : '';
  return { href, ...clickMarket(href, Boolean(inUrl && chosen === inUrl)) };
}
