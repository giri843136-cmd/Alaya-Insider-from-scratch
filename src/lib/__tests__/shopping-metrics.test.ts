import fs from 'node:fs';
import {publicProduct} from '../public-product';
import {itemMetrics,searchMetrics,shoppingSurface,recordListAction,recordNewsletterRequest,recordShoppingEvent,publicFunnelId,funnelIdFromProductPath} from '../shopping-metrics';

describe('privacy-safe shopping funnel',()=>{
  const saved=Object.getOwnPropertyDescriptor(globalThis,'window');
  afterEach(()=>{if(saved)Object.defineProperty(globalThis,'window',saved);else Reflect.deleteProperty(globalThis,'window');});
  test('result counts include zero and never transmit query words',()=>{
    expect(searchMetrics({count:'0',photos:'0',scoped:'1',fuzzy:'0'})).toEqual({result_count:0,photo_result_count:0,department_scoped:true,close_matches:false,has_products:false});
    expect(searchMetrics({count:'24',photos:'17',scoped:'0',fuzzy:'1'})).toEqual({result_count:24,photo_result_count:17,department_scoped:false,close_matches:true,has_products:true});
    for(const count of ['email@example.com','-1','Infinity','99.2','9999999',null])expect(searchMetrics({count,photos:'0',scoped:'0',fuzzy:'0'})).toBeNull();
    expect(searchMetrics({count:'3',photos:'4',scoped:'0',fuzzy:'0'})).toBeNull();
  });
  test('selection includes product ID and surface, not title, destination or raw query',()=>{
    expect(itemMetrics('item-123','/search')).toEqual({item_list_id:'search',funnel_item_id:'item-123',items:[{item_id:'item-123'}]});
    expect(itemMetrics('me@example.com','/search')).toBeNull();
    expect(shoppingSurface('/product/item')).toBe('product');
    expect(shoppingSurface('/unknown-person')).toBe('other');
  });
  test('public cards use the public listing slug, not absent internal IDs',()=>{
    const projected=publicProduct({id:'private-id',slug:'public-dress',name:'Dress'});
    expect(projected.id).toBeUndefined();
    expect(itemMetrics(projected.slug,'/search')?.funnel_item_id).toBe('public-dress');
    for(const file of ['src/components/public/ProductCard.tsx','src/components/public/ProductRail.tsx'])
      expect(fs.readFileSync(file,'utf8')).toContain('data-product-selection={p.slug}');
  });
  test('long public slug uses a stable and bounded shared key, never a query',()=>{
    const slug='sony-'+'extra-long-product-name-'.repeat(7)+'model-123';
    const key=publicFunnelId(slug);
    expect(key).toHaveLength(77);
    expect(funnelIdFromProductPath('/product/'+slug)).toBe(key);
    expect(itemMetrics(slug,'/search')?.funnel_item_id).toBe(key);
    expect(publicFunnelId(slug+'4')).not.toBe(key);
    expect(funnelIdFromProductPath('/product/'+slug+'?email=x@y.example')).toBeNull();
  });
  test('does not report before consent or gtag readiness and strips search parameters from event location',()=>{
    const gtag=jest.fn();
    const browser={location:{origin:'https://alayainsider.com',pathname:'/search',search:'?q=secret@example.com'},localStorage:{getItem:jest.fn(()=> 'denied')},gtag};
    Object.defineProperty(globalThis,'window',{configurable:true,value:browser});
    expect(recordShoppingEvent('shopping_search_results',{result_count:0})).toBe(false);
    browser.localStorage.getItem.mockReturnValue('granted');
    const metrics={result_count:24};
    expect(recordShoppingEvent('shopping_search_results',metrics)).toBe(true);
    expect(gtag).toHaveBeenCalledWith('event','shopping_search_results',{result_count:24,page_location:'https://alayainsider.com/search',page_type:'search'});
    browser.location.pathname='/admin/analytics';
    expect(recordShoppingEvent('shopping_search_results',metrics)).toBe(false);
    expect(gtag).toHaveBeenCalledTimes(1);
  });
  test('saves, comparisons and newsletter requests need consent and carry no personal data',()=>{
    const gtag=jest.fn();
    const browser={location:{origin:'https://alayainsider.com',pathname:'/brand/titan'},localStorage:{getItem:jest.fn(()=> 'denied')},gtag};
    Object.defineProperty(globalThis,'window',{configurable:true,value:browser});
    expect(recordListAction('add_to_wishlist','blue-watch')).toBe(false);
    browser.localStorage.getItem.mockReturnValue('granted');
    expect(recordListAction('add_to_wishlist','me@example.com')).toBe(false);
    expect(gtag).not.toHaveBeenCalled();
    recordListAction('add_to_compare','blue-watch');
    expect(gtag).toHaveBeenLastCalledWith('event','add_to_compare',{item_list_id:'brand',funnel_item_id:'blue-watch',items:[{item_id:'blue-watch'}],page_location:'https://alayainsider.com/brand/titan',page_type:'brand'});
    recordNewsletterRequest('me@example.com');
    expect(gtag).toHaveBeenLastCalledWith('event','newsletter_request',expect.objectContaining({form:'other'}));
    expect(JSON.stringify(gtag.mock.calls)).not.toContain('me@');
  });
});
