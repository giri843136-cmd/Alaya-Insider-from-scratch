import {globalMarketScope,globalScopeErrors,MARKET_SCOPE_PUBLICATION_BLOCK,detectedCountry,usOnlyVisible,regionalCatalogueSql,marketPriceCurrency} from '../global-market-scope';
import {parseBudget} from '../search-budget';
import {parseImportCsv} from '../product-import';
import Database from 'better-sqlite3';
const row={global_market_scope:'us_only',status:'draft',global_active:1,india_active:0,
  global_affiliate_url:'https://affiliate.example.com/verified',global_store_label:'Verified merchant',
  global_affiliate_network:'CJ Affiliate',currency:'USD'};
test('existing global records remain unchanged; USD alone does not infer a restricted scope',()=>{
 expect(globalMarketScope(undefined)).toBe('worldwide');
 expect(globalScopeErrors({currency:'USD',status:'published'})).toEqual([]);
 expect(globalScopeErrors({global_market_scope:'unexpected'})).not.toHaveLength(0);
});
test('explicit US-only merchant draft requires exact commercial direction and no India/Amazon/legacy alias',()=>{
 expect(globalScopeErrors(row)).toEqual([]);
 expect(globalScopeErrors({...row,status:'published'})).toContain(MARKET_SCOPE_PUBLICATION_BLOCK);
 for(const patch of [{india_active:1},{india_affiliate_url:'https://example.com/in'},{us_affiliate_url:'https://example.com/us'},
  {affiliate_url:'https://example.com/alias'},{currency:'INR'},{global_affiliate_network:''},{global_store_label:''},
  {global_affiliate_url:'https://localhost/unsafe'},{additional_retailers:[{country:'US'}]}])
   expect(globalScopeErrors({...row,...patch})).not.toHaveLength(0);
});
test('import parser preserves explicit US-only in draft and refuses a direct publish request',()=>{
 const header='name,category,brand,status,currency,global_market_scope,global_active,india_active,global_affiliate_url,global_store_label,global_affiliate_network,primary_image,image_source';
 const csv=header+'\nExact Merch Shirt,Shirts,Example,draft,USD,us_only,yes,no,https://affiliate.example.com/verified,Example,CJ Affiliate,/api/uploads/example.jpg,supplier-permissioned\n';
 const p=parseImportCsv(csv).rows[0];
 expect(p.global_market_scope).toBe('us_only');expect(p.errors).toEqual([]);
 expect(parseImportCsv(csv.replace(',draft,',',published,')).rows[0].errors.join(' ')).toContain(MARKET_SCOPE_PUBLICATION_BLOCK);
});
test('phase-1 SQL check preserves old records and stops accidental publish in bulk',()=>{
 const db=new Database(':memory:');
 db.exec("CREATE TABLE products(id TEXT PRIMARY KEY,status TEXT);INSERT INTO products VALUES('old','published');");
 db.exec("ALTER TABLE products ADD COLUMN global_market_scope TEXT NOT NULL DEFAULT 'worldwide' CHECK(global_market_scope IN ('worldwide','us_only') AND (global_market_scope <> 'us_only' OR status <> 'published'))");
 expect(db.prepare("SELECT global_market_scope FROM products WHERE id='old'").get()).toEqual({global_market_scope:'worldwide'});
 db.exec("INSERT INTO products VALUES('new','draft','us_only')");
 expect(()=>db.exec("UPDATE products SET status='published' WHERE id='new'")).toThrow();
 expect(()=>db.exec("INSERT INTO products VALUES('bad','published','us_only')")).toThrow();
 expect(db.prepare("SELECT status FROM products WHERE id='new'").get()).toEqual({status:'draft'});
 db.close();
});

test('explicit ISO country controls eligibility, and non-India storefront selector does not imply US',()=>{
 expect(detectedCountry({country:'DE',method:'cf-ipcountry'})).toBe('DE');
 expect(detectedCountry({country:'IN',method:'default'})).toBe(null);
 expect(detectedCountry({country:'ZZ',method:'cf-ipcountry'})).toBe(null);
 expect(usOnlyVisible('us_only','US')).toBe(true);
 expect(usOnlyVisible('us_only','IN')).toBe(false);
 expect(usOnlyVisible('us_only','DE')).toBe(false);
 expect(usOnlyVisible('us_only',null)).toBe(true);
 expect(usOnlyVisible('worldwide','IN')).toBe(true);
 expect(marketPriceCurrency('IN')).toBe('INR');
 expect(marketPriceCurrency('US')).toBe('USD');
 expect(marketPriceCurrency('DE')).toBe(null);
});
test('regional SQL filters only explicit scoped listings, and known-market currency never mixes USD/INR',()=>{
 const db=new Database(':memory:');db.exec(`CREATE TABLE products(id TEXT,global_market_scope TEXT,currency TEXT,current_price INTEGER,status TEXT);
 INSERT INTO products VALUES('us','us_only','USD',50,'published'),('in','worldwide','INR',500,'published'),('world','worldwide','USD',75,'published');`);
 const select=(country:string|null)=>db.prepare("SELECT id FROM products p WHERE status='published'"+regionalCatalogueSql(country)+" ORDER BY id").all();
 expect(select('IN')).toEqual([{id:'in'},{id:'world'}]);expect(select('DE')).toEqual(select('IN'));
 expect(select('US')).toEqual([{id:'in'},{id:'us'},{id:'world'}]);
 expect(select(null)).toEqual(select('US'));
 const sorted=db.prepare("SELECT id FROM products p WHERE status='published'"+regionalCatalogueSql('IN')+" AND currency=? ORDER BY current_price").all(marketPriceCurrency('IN'));
 expect(sorted).toEqual([{id:'in'}]);db.close();
});

test('unknown market cannot infer budget currency but explicit units remain understood',()=>{
 expect(parseBudget('chair under 100',null)).toBe(null);
 expect(parseBudget('chair under $100',null)?.currency).toBe('USD');
 expect(parseBudget('chair under 100','in')?.currency).toBe('INR');
});
