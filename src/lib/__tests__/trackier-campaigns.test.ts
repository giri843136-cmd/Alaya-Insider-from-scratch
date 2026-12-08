import { readTrackierCampaigns } from '@/lib/trackier-campaigns';

const key = 'test-private-key-123';
const ok = (data: unknown) => new Response(JSON.stringify(data), {status: 200, headers: {'content-type': 'application/json'}});
it('calls the fixed HTTPS campaign endpoint with header authentication, no key in URL and no redirects', async () => {
  const fetcher = jest.fn().mockResolvedValue(ok({data: {campaigns: [{_id:'c1', title:'Fashion campaign', status:'active', product_url:'https://example.test/a', apiKey:key}]}}));
  const result = await readTrackierCampaigns(key, fetcher);
  expect(fetcher).toHaveBeenCalledTimes(1);
  const [url, options] = fetcher.mock.calls[0];
  expect(url).toBe('https://api.trackier.com/v2/publisher/campaigns');
  expect(options.headers['X-Api-Key']).toBe(key);
  expect(options.redirect).toBe('error'); expect(options.cache).toBe('no-store');
  expect(result).toEqual({ok:true,campaigns:[{id:'c1',title:'Fashion campaign',status:'active'}],truncated:false});
  expect(JSON.stringify(result)).not.toContain(key);
});
it('fails closed on unknown format and refuses to treat campaigns as products', async () => {
  const result = await readTrackierCampaigns(key, jest.fn().mockResolvedValue(ok({data:{products:[{name:'Item'}]}})));
  expect(result).toMatchObject({ok:false,code:'unknown_response'});
});
it('handles missing credentials and never echoes remote errors or key', async () => {
  const mock = jest.fn();
  expect(await readTrackierCampaigns('', mock)).toMatchObject({ok:false,code:'not_configured'});
  expect(mock).not.toHaveBeenCalled();
  const denied = await readTrackierCampaigns(key, jest.fn().mockResolvedValue(new Response(key,{status:403})));
  expect(denied).toMatchObject({ok:false,code:'upstream_rejected'});
  expect(JSON.stringify(denied)).not.toContain(key);
  const failed = await readTrackierCampaigns(key, jest.fn().mockRejectedValue(new Error(key)));
  expect(JSON.stringify(failed)).not.toContain(key);
});
it('caps response bytes and does not return reflected credentials in campaign fields', async () => {
  const large = await readTrackierCampaigns(key, jest.fn().mockResolvedValue(new Response('x'.repeat(1024*1024+1))));
  expect(large).toMatchObject({ok:false,code:'response_too_large'});
  const unsafe = await readTrackierCampaigns(key, jest.fn().mockResolvedValue(ok({campaigns:[{id:'1',title:key}]})));
  expect(unsafe).toMatchObject({ok:false,code:'unknown_response'});
});
it('limits returned campaigns without presenting results as a full account export', async () => {
  const rows = Array.from({length: 101}, (_, i) => ({id:String(i),name:`Campaign ${i}`}));
  const result = await readTrackierCampaigns(key, jest.fn().mockResolvedValue(ok({data:rows})));
  expect(result.ok && result.campaigns).toHaveLength(100);
  expect(result.ok && result.truncated).toBe(true);
});
