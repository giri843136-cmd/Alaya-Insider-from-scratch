import { checkAffiliateUrl, inspectAffiliateUrl } from '../affiliate-health';
import { mapCampaign } from '../vcommission';

const target = 'https://www.ajio.com/dress/p/123_black';
const link = (dest = target, id = '10364') =>
  'https://track.vcommission.com/click?pub_id=134252&campaign_id=' + id + '&url=' + encodeURIComponent(dest);

test('reads publisher API fields without treating merchant preview URLs as tracking URLs', () => {
  expect(mapCampaign({title: 'Ajio', tracking_link: link(), preview_url: target}))
    .toMatchObject({name: 'Ajio', trackingUrl: link(), status: null});
  expect(mapCampaign({preview_url: target}).trackingUrl).toBeNull();
});
test('recognises both catalogue campaigns and validates publisher and merchant', () => {
  for (const raw of [link(), link('https://www.tatacliq.com/shoes/p-mp0000123','10240')]) {
    expect(inspectAffiliateUrl(raw)).toMatchObject({network:'vcommission', destinationOk:true, tracked:true, issues:[]});
  }
  for (const raw of [link(target,'10240'),link('https://www.ajio.com/'),link('https://ajio.com.example.org/p/123'),
    link()+'&url=x',link()+'&pub_id=1',link().replace('134252','3'),link().replace('/click','/wrong')]) {
    expect(inspectAffiliateUrl(raw).issues.length).toBeGreaterThan(0);
  }
  expect(inspectAffiliateUrl(link().replace('.com/', '.com.example.org/')).tracked).toBe(false);
});
test('checks merchant only, without sending a publisher click', async () => {
  const fetchImpl = jest.fn(async () => new Response('', {status:403}));
  expect((await checkAffiliateUrl(link(), {fetchImpl})).status).toBe(403);
  expect(fetchImpl).toHaveBeenCalledWith(target,expect.anything());
  await checkAffiliateUrl(link('https://127.0.0.1/'),{fetchImpl});
  expect(fetchImpl).toHaveBeenCalledTimes(1);
});

test('publisher API URLs are never echoed or fetched', async () => {
  const fetchImpl = jest.fn();
  const result = await checkAffiliateUrl('https://api.vcommission.com/v2/publisher/campaigns?apiKey=example',{fetchImpl});
  expect(JSON.stringify(result)).not.toContain('example');
  expect(fetchImpl).not.toHaveBeenCalled();
});

jest.mock('@/lib/auth', () => ({getAuthUser: async () => ({permissions:{products:true}})}));
jest.mock('@/lib/init', () => ({ensureDbReady: jest.fn()}));
jest.mock('@/lib/db', () => ({getDb: jest.fn()}));

test('catalogue counts India-only, US and legacy destinations once per product without fetching', async () => {
  const {POST} = await import('@/app/api/admin/products/link-health/route');
  const {getDb} = await import('@/lib/db');
  (getDb as jest.Mock).mockReturnValue({prepare: () => ({all: () => [
    {slug:'in',india_affiliate_url:link()},
    {slug:'us',us_affiliate_url:'https://amazon.com/dp/B012345678?tag=us',global_affiliate_url:'https://amazon.com/dp/B012345678?tag=us'},
    {slug:'old',affiliate_url:link().replace('134252','3')},
  ]})});
  const fetchSpy = jest.spyOn(globalThis,'fetch').mockRejectedValue(new Error('Unexpected network request'));
  try {
    const result = await POST({json:async () => ({catalogue:40})} as never);
    expect((await result.json()).summary).toEqual({products:3,checked:3,ok:2,review:0,untracked:1,withoutDestination:0});
    expect(fetchSpy).not.toHaveBeenCalled();
  } finally { fetchSpy.mockRestore(); }
});


test('published scan checks every distinct enabled alternate, legacy and additional URL without fetching', async () => {
  const {POST} = await import('@/app/api/admin/products/link-health/route');
  const {getDb} = await import('@/lib/db');
  const amazon = 'https://amazon.com/dp/B012345678?tag=us';
  (getDb as jest.Mock).mockReturnValue({prepare: () => ({all: () => [
    {slug:'several', name:'Several', india_active:1, global_active:1, india_affiliate_url:link(),
      us_affiliate_url:amazon, global_affiliate_url:amazon, affiliate_url:'https://alayainsider.com/go/item',
      additional_retailers:JSON.stringify([{url:link()}, {url:'https://www.amazon.com/s?k=no&tag=us'}, {url:'https://ignored.test/',active:false}])},
    {slug:'extra-only', name:'Extra only', india_active:0, global_active:0, india_affiliate_url:'https://ignored.test/',
      additional_retailers:JSON.stringify([{affiliate_url:link()}])},
    {slug:'no-link', name:'No link', india_active:0, global_active:0, affiliate_url:amazon, additional_retailers:'[]'},
  ]})});
  const fetchSpy = jest.spyOn(globalThis,'fetch').mockRejectedValue(new Error('Unexpected network request'));
  try {
    const result = await POST({json:async () => ({published:true})} as never);
    const {summary,results} = await result.json();
    expect(summary).toEqual({products:3, checked:5, ok:3, review:2, untracked:0, withoutDestination:1});
    expect(results.map((r: {field:string}) => r.field)).toEqual(['affiliate_url','additional_retailers[1]','destinations']);
    expect(fetchSpy).not.toHaveBeenCalled();
  } finally { fetchSpy.mockRestore(); }
});
