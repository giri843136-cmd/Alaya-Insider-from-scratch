/** @jest-environment jsdom */
import { trackAffiliateOutboundClick } from '@/lib/affiliate-analytics';
import { sendClickBeacon } from '@/lib/click-beacon';

describe('affiliate outbound GA4 event', () => {
  const payload = { product_id: 'product-123', destination_type: 'india' as const, store: 'in', source_page: '/product/example?secret=not-sent' };
  const gtag = jest.fn();
  beforeEach(() => {
    localStorage.clear(); gtag.mockReset();
    (window as any).gtag = gtag;
  });
  afterEach(() => { delete (window as any).gtag; });

  test.each([null, 'denied', 'unknown'])('does not track without granted consent (%s)', (choice) => {
    if (choice) localStorage.setItem('alaya.consent', choice);
    trackAffiliateOutboundClick(payload);
    expect(gtag).not.toHaveBeenCalled();
  });
  test('one actual click records one event without URLs or source page and retains the beacon', () => {
    localStorage.setItem('alaya.consent', 'granted');
    const beacon = jest.fn(() => true);
    expect(sendClickBeacon(payload, { beacon })).toBe('beacon');
    expect(beacon).toHaveBeenCalledTimes(1);
    expect(gtag).toHaveBeenCalledTimes(1);
    expect(gtag).toHaveBeenCalledWith('event', 'affiliate_outbound_click', { destination_type: 'india', store: 'in', item_id: 'product-123' });
  });
  test('outbound funnel key matches public product slug without replacing existing item ID',()=>{
    localStorage.setItem('alaya.consent','granted');
    trackAffiliateOutboundClick({...payload,source_page:'/product/example-product'});
    expect(gtag).toHaveBeenCalledWith('event','affiliate_outbound_click',{destination_type:'india',store:'in',item_id:'product-123',funnel_item_id:'example-product',items:[{item_id:'example-product'}]});
  });
  test('comparison CTA can provide a public slug without adding it to the click transport',()=>{
    localStorage.setItem('alaya.consent','granted');
    const beacon=jest.fn(()=>true);
    expect(sendClickBeacon({...payload,source_page:'/compare/shoes'},{beacon,analyticsProductSlug:'example-product'})).toBe('beacon');
    expect(gtag).toHaveBeenCalledWith('event','affiliate_outbound_click',{destination_type:'india',store:'in',item_id:'product-123',funnel_item_id:'example-product',items:[{item_id:'example-product'}]});
    expect(beacon).toHaveBeenCalledTimes(1);
  });
  test('omits a malformed identifier instead of sending possible personal data', () => {
    localStorage.setItem('alaya.consent', 'granted');
    trackAffiliateOutboundClick({ ...payload, product_id: 'person@example.com' });
    expect(gtag).toHaveBeenCalledWith('event', 'affiliate_outbound_click', { destination_type: 'india', store: 'in' });
  });
  test('missing or failing gtag cannot block a click', () => {
    localStorage.setItem('alaya.consent', 'granted');
    delete (window as any).gtag;
    expect(sendClickBeacon(payload, { beacon: () => true })).toBe('beacon');
    (window as any).gtag = () => { throw new Error('analytics blocked'); };
    expect(sendClickBeacon(payload, { beacon: () => true })).toBe('beacon');
  });
  test('denied consent takes effect immediately', () => {
    localStorage.setItem('alaya.consent', 'granted');
    trackAffiliateOutboundClick(payload);
    localStorage.setItem('alaya.consent', 'denied');
    trackAffiliateOutboundClick(payload);
    expect(gtag).toHaveBeenCalledTimes(1);
  });
});
