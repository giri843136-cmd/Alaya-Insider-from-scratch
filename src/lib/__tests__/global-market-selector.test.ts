import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import DestinationSelector from '@/components/public/DestinationSelector';
const row={id:'fixture',slug:'fixture',global_market_scope:'us_only',global_active:1,india_active:1,
  global_affiliate_url:'https://affiliate.example.com/us',india_affiliate_url:'https://example.com/wrong',global_store_label:'Example Merchant',live_store:'in'};
test.each(['IN','DE'])('US-only merchant has no CTA for known %s visitor',country=>{
 const html=renderToStaticMarkup(React.createElement(DestinationSelector,{product:{...row,visitor_country:country}}));
 expect(html).toContain('United States shoppers only');expect(html).not.toContain('https://affiliate.example.com/us');expect(html).not.toContain('https://example.com/wrong');
});
test.each(['US',null])('eligible or unknown visitor sees the explicit US-only label, no India or worldwide offer (%s)',country=>{
 const html=renderToStaticMarkup(React.createElement(DestinationSelector,{product:{...row,visitor_country:country}}));
 expect(html).toContain('United States');expect(html).toContain('https://affiliate.example.com/us');expect(html).not.toContain('Worldwide');expect(html).not.toContain('https://example.com/wrong');
});
