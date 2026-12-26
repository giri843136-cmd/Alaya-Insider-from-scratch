/**
 * Optional GA4 event for a real affiliate click. The site's existing consent
 * choice remains authoritative; no GA event is queued before consent or when
 * gtag is unavailable. Do not send destination URLs, search terms or PII.
 */
import {funnelIdFromProductPath,publicFunnelId} from './shopping-metrics';

export function trackAffiliateOutboundClick(payload: {
  product_id: string | null;
  destination_type: 'india' | 'global';
  store: string;
  source_page?: string;
  product_slug?: string;
}): void {
  if (typeof window === 'undefined') return;
  try {
    if (window.localStorage.getItem('alaya.consent') !== 'granted') return;
    const gtag = (window as Window & { gtag?: (...args: unknown[]) => void }).gtag;
    if (typeof gtag !== 'function') return;
    const funnel=publicFunnelId(payload.product_slug)||funnelIdFromProductPath(payload.source_page);
    gtag('event', 'affiliate_outbound_click', {
      destination_type: payload.destination_type,
      store: payload.store === 'us' ? 'us' : 'in',
      ...(payload.product_id && /^[a-z0-9_-]{1,80}$/i.test(payload.product_id) ? { item_id: payload.product_id } : {}),
      ...(funnel?{funnel_item_id:funnel,items:[{item_id:funnel}]}:{}),
    });
  } catch {
    // Analytics must never interrupt the existing click transport or navigation.
  }
}
