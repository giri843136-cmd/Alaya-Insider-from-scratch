import { listingNotes,shopperText } from '../shopper-copy';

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
