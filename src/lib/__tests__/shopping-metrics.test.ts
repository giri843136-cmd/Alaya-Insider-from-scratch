import {itemMetrics,searchMetrics,shoppingSurface,recordShoppingEvent} from '../shopping-metrics';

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
    expect(itemMetrics('item-123','/search')).toEqual({item_list_id:'search',items:[{item_id:'item-123'}]});
    expect(itemMetrics('me@example.com','/search')).toBeNull();
    expect(shoppingSurface('/product/item')).toBe('product');
    expect(shoppingSurface('/unknown-person')).toBe('other');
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
});
