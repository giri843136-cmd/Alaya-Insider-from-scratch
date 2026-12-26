import {clickMarket, comparisonDestination, regionalLink} from '../retailer-destination';
const us = 'https://www.amazon.com/dp/B012345678?tag=example-20';
const india = 'https://www.amazon.in/dp/B098765432?tag=example-21';
test.each(['www.ajio.com','www.tatacliq.com'])('India attribution for %s in the global feed', host => {
  const href = 'https://track.vcommission.com/click?url=' + encodeURIComponent('https://' + host + '/p/a');
  expect(comparisonDestination({global_active:1,global_affiliate_url:href,live_store:'us'}))
    .toEqual({href,store:'in',destination_type:'india'});
  expect(clickMarket(href,false).store).toBe('in');
});
test('disabled markets cannot return via the generic Amazon URL', () => {
  const p = {amazon_url:india, amazon_in_url:india, india_active:0, global_active:0, amazon_us_url:us};
  expect(comparisonDestination(p).href).toBe('');
  expect(comparisonDestination({...p,global_active:1})).toEqual({href:us,store:'us',destination_type:'global'});
  expect(comparisonDestination({...p,india_active:1,live_store:'us'}).href).toBe(india);
});
test('only fill tags for the same product and marketplace and skip unsafe links', () => {
  const bare = india.split('?')[0];
  expect(regionalLink(bare,india)).toBe(india);
  expect(regionalLink(bare,us)).toBe(bare);
  expect(regionalLink(bare,india.replace('B09','B10'))).toBe(bare);
  expect(regionalLink('javascript:void(0)',india)).toBe(india);
  expect(regionalLink('http://localhost/private','')).toBe('');
  expect(regionalLink(india,india.replace('example','different'))).toBe(india);
});
test('comparison clicks receive the same Admitad subid as the product page', () => {
  const result = comparisonDestination({global_active:1, global_affiliate_url:'https://rzekl.com/g/example',slug:'linen'});
  expect(new URL(result.href).searchParams.get('subid1')).toBe('linen');
});
