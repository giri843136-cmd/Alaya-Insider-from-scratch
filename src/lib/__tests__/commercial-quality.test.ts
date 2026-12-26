import {recentDrops} from '../recent-drops';
import {collapseSynonymousWords} from '../search-synonyms';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import {priorityAudit} from '../priority-audit';
import {reconcile} from '../commission-match';
import {productTypeMatchesName} from '../product-search-relevance';
import {rankByFuzzy} from '../fuzzy-match';
import {parseBudget} from '../search-budget';
import {buildSuggestions} from '../search-suggest';
import {guideSets} from '../shopping-guides';
jest.mock('@/lib/init',()=>({ensureDbReady:()=>{}}));
jest.mock('uuid',()=>({v4:()=>String(Math.random())}));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'quality-'));
process.env.DATABASE_PATH=path.join(dir,'fixture.db');
process.env.AUTH_SECRET='local-only-fixture-123456789000000000';
process.env.ADMIN_SEED_PASSWORD='local-only-12345678900';

test('priority queue caps at 500, redacts links, filters unpublished products and detects incorrect photos',()=>{
  require('../schema').initializeDatabase();
  const db=require('../db').default();
  const add=db.prepare(`INSERT INTO products(id,slug,name,category_id,status,click_count,primary_image,global_affiliate_url,global_store_label)
    VALUES (?,?,?,(SELECT id FROM categories WHERE slug='fashion'),?,?,?,'https://example.org/private-affiliate','Tata CLiQ')`);
  for(let i=0;i<503;i++)add.run(String(i),'linen-shirt-'+i,'Linen Shirt '+i,'published',i,'/shirt.jpg');
  add.run('high','wrong-mp123456','Linen Shirt Wrong','published',999,'https://img.tatacliq.com/images/MP123457_2.jpeg');
  add.run('draft','draft','Draft','draft',1000,'');
  const report=priorityAudit(db);
  expect(report.items).toHaveLength(500);
  expect(report.items[0]).toMatchObject({id:'high',markets:['IN'],flags:expect.arrayContaining(['Photo conflict','Missing photo','Confirm stock','Refresh price','Check variant'])});
  expect(JSON.stringify(report)).not.toContain('private-affiliate');
  expect(guideSets('linen')[0].products.every(p=>p.primary_image==='/shirt.jpg')).toBe(true);
  const now=new Date().toISOString();
  db.exec("UPDATE products SET availability='in_stock',currency='INR',current_price=1500 WHERE id='1'");
  db.prepare(`INSERT INTO product_market_sync(product_id,source,previous_price,last_price,currency,last_availability,last_result,changed_at,checked_at)
    VALUES ('1','supplier',1600,1500,'INR','in_stock','ok',?,?)`).run(now,now);
  expect(recentDrops(db,['linen-shirt-1'],'in')).toEqual(['linen-shirt-1']);
  expect(recentDrops(db,['linen-shirt-1'],'us')).toEqual([]);
  expect(recentDrops(db,['linen-shirt-1'],'in',Date.now()+86400001)).toEqual([]);
  db.exec("UPDATE product_market_sync SET last_result='failed'");
  expect(recentDrops(db,['linen-shirt-1'],'in')).toEqual([]);
  db.close();fs.rmSync(dir,{recursive:true,force:true});
});
test('statement excludes reversals and pending, separates currencies and refuses duplicate transactions',()=>{
  const row={network:'shop',transaction_id:'a',status:'approved',commission:'0.10',currency:'USD',product_slug:'shoe'};
  const report=reconcile([row,{...row,transaction_id:'b',currency:'INR',commission:'2.50',product_slug:'unknown'},
    {...row,transaction_id:'c',status:'pending'},{...row,transaction_id:'d',status:'reversed'}],['shoe']);
  expect(report).toMatchObject({excluded:2,confirmed:2,unmatched:1,amounts:['USD 0.10','INR 2.50']});
  expect(report.byProduct.get('shoe')).toEqual(['USD 0.10']);
  expect(()=>reconcile([row,row],[])).toThrow(/duplicate/);
  expect(()=>reconcile([{...row,commission:'1e10'}],[])).toThrow();
});
test.each([['pixel 8 case','Pixel 9 Case'],['galaxy s24 cover','Galaxy S23 Cover'],['helmet','Helmet Visor'],['pillow','Pillow Cover'],['cordless drill','Cordless Drill Bit'],['suitcase','Suitcase Strap'],['candle','Candle Holder']])('%s excludes %s in fuzzy mode',(q,name)=>{
  expect(productTypeMatchesName(q,name,null,true)).toBe(false);
});

// Representative phrases, not visitor logs. Exercise four different paths per product.
const catalogues={
 electronics:'wireless headphones|gaming keyboard|laser printer|portable monitor|tablet stand',
 appliances:'robot vacuum|air fryer|mixer grinder|washing machine|hand blender',
 fashion:'linen shirt|running shoes|cotton socks|silk saree|denim jacket',
 beauty:'matte lipstick|hair serum|daily sunscreen|waterproof mascara|dry shampoo',
 wellness:'digital thermometer|foot massager|weighing scale|electric toothbrush|heating pad',
 home:'table lamp|velvet cushion|cotton blanket|ceramic bowl|wooden shelf',
 toys:'jigsaw puzzle|fashion doll|building blocks|board game|remote control car',
 sports:'tennis racket|yoga mat|boxing gloves|cricket bat|basketball shoes',
 automotive:'riding helmet|car charger|dashboard camera|steering cover|car organizer',
 crafts:'fabric scissors|acrylic paint|sketch pencils|knitting needles|embroidery hoop',
 tools:'cordless drill|claw hammer|electric screwdriver|measuring tape|adjustable wrench',
 garden:'garden hose|ceramic planter|watering can|pruning shears|patio chair',
 luggage:'cabin suitcase|laptop backpack|travel pillow|packing cubes|passport holder',
 collectibles:'silver coin|ceramic figurine|model train|trading cards|vintage stamps',
 party:'birthday balloons|scented candle|paper garland|party hats|wedding decorations'
};
const terms=Object.values(catalogues).flatMap(s=>s.split('|'));
const products=terms.map(name=>({name,slug:name.replaceAll(' ','-')}));
test.each(Object.entries(catalogues))('%s benchmarks 20 exact, misspelled, suggestion and budget searches',(_,list)=>{
  for(const term of list.split('|')){
    const longest=term.split(' ').sort((a,b)=>b.length-a.length)[0];
    const typo=term.replace(longest,longest.slice(0,2)+longest.slice(longest.length<=4?1:3));
    expect(rankByFuzzy(term,terms,x=>x,1)[0]?.item).toBe(term);
    expect(rankByFuzzy(typo,terms,x=>x,1)[0]?.item).toBe(term);
    const result=buildSuggestions({products,brands:[],categories:[],collections:[],articles:[]},term.slice(0,-1));
    expect(result.suggestions.filter(s=>s.type==='product'||s.type==='phrase').map(s=>s.label)).toContain(term);
    expect(parseBudget(term+' under ₹5,000')).toMatchObject({term,currency:'INR',amount:5000});
  }
});

test('repeated fabric in a full dress title preserves exact product intent',()=>{
  const name='Symbol Denim Dress Denim Blue';
  expect(collapseSynonymousWords(name)).toBe(name);
  const result=buildSuggestions({products:[{name,slug:'blue-dress'}],categories:[],brands:[],collections:[],articles:[]},name);
  expect(result.suggestions[0].href).toBe('/product/blue-dress');
});
