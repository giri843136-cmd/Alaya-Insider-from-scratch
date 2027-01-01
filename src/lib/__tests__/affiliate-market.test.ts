import {clickMarket} from '../retailer-destination';
import {withAffiliateTracking} from '../outbound-url';
import {checkAffiliateUrl,inspectAffiliateUrl} from '../affiliate-health';

test('recover a missing tag without switching marketplace or ASIN', () => {
  for (const [market,tag] of [['com','alayainsider-20'],['in','alayainsider-21']]) {
    const raw = 'https://www.amazon.' + market + '/dp/B07SN9RS13?ref=abc';
    const fixed = withAffiliateTracking(raw,'test');
    expect(fixed).toBe(raw + '&tag=' + tag);
    expect(withAffiliateTracking(fixed,'test')).toBe(fixed);
    expect(withAffiliateTracking(raw+'&tag=custom','test')).toBe(raw+'&tag=custom');
  }
});
test('leave short URLs, other hosts and non-product links unchanged', async () => {
  const short = 'https://link.amazon/Example';
  for (const url of [short,'https://notamazon.com/dp/B07SN9RS13','https://www.amazon.com/','https://amazon.in/dp/short']) {
    expect(withAffiliateTracking(url,'test')).toBe(url);
  }
  const fetchImpl = jest.fn();
  expect(inspectAffiliateUrl(short)).toMatchObject({kind:'shortener',network:'amazon',tracked:false});
  await checkAffiliateUrl(short,{fetchImpl});
  expect(fetchImpl).not.toHaveBeenCalled();
});
test('record Indian destinations even in global catalogue slots', () => {
  for (const id of ['10364','10240']) {
    const href='https://track.vcommission.com/click?campaign_id='+id+'&pub_id=134252&url='+encodeURIComponent(id==='10364'?'https://www.ajio.com/p/1':'https://www.tatacliq.com/p-mp01');
    expect(clickMarket(href,false)).toEqual({destination_type:'india',store:'in'});
    expect(withAffiliateTracking(href,'slug')).toBe(href);
  }
  expect(clickMarket('https://amazon.com/dp/B07SN9RS13',true)).toEqual({destination_type:'global',store:'us'});
  expect(clickMarket('https://link.amazon/example',true).store).toBe('in');
  expect(clickMarket('https://rzekl.com/g/id',false).store).toBe('us');
});

jest.mock('@/lib/auth', () => ({getAuthUser: async () => ({permissions:{products:true}})}));
jest.mock('@/lib/init', () => ({ensureDbReady: jest.fn()}));
jest.mock('@/lib/db', () => ({getDb: jest.fn()}));

test('published scan advances by slug, skips disabled slots and counts products with no enabled stored destination separately', async () => {
  const {POST} = await import('@/app/api/admin/products/link-health/route');
  const {getDb} = await import('@/lib/db');
  const all = jest.fn().mockReturnValueOnce(Array.from({length:1000},(_,i) => ({
    slug:'p'+String(i).padStart(4,'0'), india_active:1, india_affiliate_url:'https://amazon.in/dp/B07SN9RS13?tag=abc',
    global_active:0,global_affiliate_url:'disabled'
  }))).mockReturnValueOnce([{slug:'z',global_active:0,global_affiliate_url:'disabled'}]);
  (getDb as jest.Mock).mockReturnValue({prepare: () => ({all})});
  const scan = async (after:string) => (await POST({json:async()=>({published:true,after})} as never)).json();
  const first=await scan('');
  expect(first).toMatchObject({next:'p0999',summary:{products:1000,ok:1000,review:0},results:[]});
  expect(await scan(first.next)).toMatchObject({next:null,summary:{products:1,checked:0,review:0,withoutDestination:1}});
  expect(all).toHaveBeenLastCalledWith('p0999');
});

test('product panel receives a public slug for Admitad item attribution', () => {
  const page = require('fs').readFileSync('src/app/(public)/product/[slug]/page.tsx','utf8');
  expect(page.split('<ProductCTA product={{')[1].split('}} compact')[0]).toContain('slug: product.slug');
  const raw = 'https://rzekl.com/g/id?subid=alayainsider&ulp=https%3A%2F%2Fwww.chicme.com%2Fproducts%2Fabc';
  const q = new URL(withAffiliateTracking(raw,'abc')).searchParams;
  expect(q.get('subid1')).toBe('abc');
  expect(q.get('ulp')).toBe('https://www.chicme.com/products/abc');
});
