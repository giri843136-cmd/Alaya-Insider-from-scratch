import { productDetailParagraphs } from '../product-details';
import { distinctDetails, fitsDepartment, listingNotes, shopperText } from '../shopper-copy';

test('retains product measurements while dropping unverified price and rating snapshots',()=>{
 expect(shopperText('Soft cotton. Rs 719 against a Rs 2,999 M.R.P. - 76% off - 4.2 stars from 2,020 ratings. Sizes S-5XL.')).toBe('Soft cotton. Sizes S-5XL.');
 expect(shopperText('Up to 48 hours. Driver size 12.5 mm.')).toBe('Up to 48 hours. Driver size 12.5 mm.');
 expect(shopperText('Has a supplier photograph on its product page')).toBe('');
 expect(shopperText('The feed gives no colour for this product')).toBe('');
});

test('supplier-only audio rows have no fabricated review or apparel advice',()=>{
 const row={name:'Wireless � Earbuds',subcategory_name:'Headphones & Earbuds',why_we_recommend:'Listed by brand at ₹1,599 through the campaign link.',buying_advice:'Check the size chart first.',short_description:'Audio.',full_description:'Audio.'};
 const notes=listingNotes(row);
 expect(notes.name).toBe('Wireless Earbuds');
 expect(notes.buying_advice).toMatch(/compatibility/);
 expect(notes.why_we_recommend).toBe('');
 expect(notes.full_description).toBe('');
 expect(row.name).toBe('Wireless � Earbuds');
 expect(listingNotes({...row,subcategory_name:'Dresses & One-Pieces'}).buying_advice).toMatch(/size chart/);
});

test('retains hand-written notes and corrects broken punctuation conservatively',()=>{
 const notes=listingNotes({name:'Dress',why_we_recommend:'It folds flat.',short_description:'Dress.it¿s green¿with pleats .',buying_advice:'Check the lining.'});
 expect(notes.why_we_recommend).toBe('It folds flat.');
 expect(notes.short_description).toBe('Dress. it’s green, with pleats.');
 expect(notes.buying_advice).toBe('Check the lining.');
});

test('only discards a fully duplicated rendered description, including multiple HTML paragraphs', () => {
  const summary = 'Linen & cotton. Wash cold.';
  const formatted = productDetailParagraphs('<p>Linen &amp; cotton.</p><p>Wash cold.</p>');
  expect(distinctDetails(summary, formatted)).toEqual([]);
  const longer = [...formatted, 'Dry flat.'];
  expect(distinctDetails(summary, longer)).toEqual(longer);
  expect(listingNotes({name:'RMA2415-A In Ear Bubs'}).name).toBe('RMA2415-A In-Ear Buds');
});

test('homepage skips obvious mismatches without hiding valid games or sports products', () => {
  expect(fitsDepartment('toys-games', 'Wood decorative box', 'Games & Puzzles')).toBe(false);
  expect(fitsDepartment('toys-games', 'Wooden Chess Set', 'Games & Puzzles')).toBe(true);
  expect(fitsDepartment('sports-fitness-outdoors', 'Football Shoes', 'Racket & Court Sports')).toBe(false);
  expect(fitsDepartment('sports-fitness-outdoors', 'Football Shoes', 'Team Sports')).toBe(true);
});

test('long product copy preserves paragraphs, filters stale claims and keeps the last sentence',()=>{
  const copy='The long panel has a stitched border. '.repeat(6).trim();
  const detail=copy+'\n\nTurn inside out to wash. Model reference (AB1234567)';
  expect(shopperText(detail)).toBe(detail);
  expect(shopperText(copy+' Rs 719 today. Turn inside out to wash.')).toBe(copy+' Turn inside out to wash.');
});

test('generated product metadata uses the clean product label, not a raw supplier barcode', () => {
  const row = { name: 'Red Tape Slate Blue T-Shirt (8909102398164)', seo_title: 'Red Tape Slate Blue T-Shirt (8909102398164) | Alaya Insider' };
  expect(listingNotes(row).seo_title).toBe('Red Tape Slate Blue T-Shirt | Alaya Insider');
  expect(listingNotes({...row, seo_title: 'Red Tape: Fit and Fabric Guide | Alaya Insider'}).seo_title).toBe('Red Tape: Fit and Fabric Guide | Alaya Insider');
  expect(row.name).toContain('8909102398164');
});
