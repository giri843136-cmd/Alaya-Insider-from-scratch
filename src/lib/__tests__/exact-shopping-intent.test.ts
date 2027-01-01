import Database from 'better-sqlite3';
import {TAXONOMY_V1} from '../taxonomy-v1';
import {authoredSearchShelf,authoredShelfFilter,productTypeFilter,productTypeIntent,productTypeMatchesName} from '../product-search-relevance';
import {searchPublishedProducts} from '../search-index';
import {buildSuggestions,type SuggestCatalog} from '../search-suggest';
const query='men polo t-shirt';
const wrong="U.S. Polo Assn. Denim Co Men's Graphic Brand Printed Slim T-Shirt";
const brand='U.S. Polo Assn.';
const correct='Acme Men Polo T-Shirt';
const collared='Acme Men Regular Fit Polo Collar T-Shirt';
let db:Database.Database;
beforeEach(()=>{
 db=new Database(':memory:');
 db.exec(`CREATE TABLE brands(id TEXT,name TEXT,slug TEXT);
 CREATE TABLE categories(id TEXT,name TEXT,slug TEXT,parent_id TEXT);
 CREATE TABLE products(id TEXT,name TEXT,slug TEXT,brand_id TEXT,category_id TEXT,subcategory_id TEXT,status TEXT,deleted_at TEXT,global_market_scope TEXT DEFAULT 'worldwide');
 INSERT INTO brands VALUES('polo','U.S. Polo Assn.','us-polo-assn'),('acme','Acme','acme'),('rb','R&B','r-b'),('thomas','Thomas Scott','thomas-scott'),('navy','Navy','navy');
 INSERT INTO categories VALUES('root','Collectibles, Art & Handmade','collectibles-art-handmade',NULL),('parent','Handmade & Artisan Objects','handmade-artisan-objects','root'),('leaf','Handcrafted Home Accents','handcrafted-home-accents','parent'),('other','Other','other','root'),('wrong-leaf','Handcrafted Home Accents','handcrafted-home-accents','other'),('fashion','Fashion & Apparel','fashion',NULL),('mens','Men''s Wardrobe','men-s-wardrobe','fashion'),('mens-bottom','Denim, Trousers & Shorts','denim-trousers-shorts','mens'),('womens','Women''s Wardrobe','women-s-wardrobe','fashion'),('womens-bottom','Denim, Trousers & Skirts','denim-trousers-skirts','womens');
 CREATE VIRTUAL TABLE product_search USING fts5(id UNINDEXED,name,brand,category,subcategory,tags);
 `);
 const add=db.prepare('INSERT INTO products(id,name,slug,brand_id,category_id,subcategory_id,status,deleted_at) VALUES(?,?,?,?,?,?,?,?)');
 add.run('1',wrong,'wrong-tee','polo','other',null,'published',null);
 add.run('2',correct,'right-polo','acme','other',null,'published',null);
 add.run('3',collared,'right-collar','acme','other',null,'published',null);
 add.run('4','Acme Men Round Neck Polo T-Shirt','wrong-round','acme','other',null,'published',null);
 add.run('5','Hand carved wooden ornament','genuine-accent','acme','parent','leaf','published',null);
 add.run('6','Handcrafted Home Accents unrelated branded listing','wrong-accent','acme','other',null,'published',null);
 add.run('7','Crafted draft decoration','draft-accent','acme','parent','leaf','draft',null);
 add.run('8','Deleted handmade deco','deleted-accent','acme','parent','leaf','published','now');
 add.run('9','Duplicate leaf under wrong parent','wrong-parent','acme','wrong-leaf',null,'published',null);
 add.run('10','R&B Navy Blue Cotton Regular Fit Chinos','rb-chinos','rb','mens','mens-bottom','published',null);
 add.run('11','Thomas Scott Men Navy Chinos','thomas-chinos','thomas','mens','mens-bottom','published',null);
 add.run('12','Acme Women Navy Chinos','women-chinos','acme','womens','womens-bottom','published',null);
 add.run('13','Acme Women Navy Chinos','misfiled-women','acme','mens','mens-bottom','published',null);
 add.run('14','Navy Beige Chinos','brand-navy-not-color','navy','mens','mens-bottom','published',null);
 add.run('15','Acme Navy Blue Jeans','navy-jeans','acme','mens','mens-bottom','published',null);
 add.run('16','Acme Boys Navy Chinos','boys-chinos','acme','mens','mens-bottom','published',null);
 add.run('17','Acme Male Navy Chinos','misfiled-men','acme','womens','womens-bottom','published',null);
 add.run('18','Acme Men Beige Chino Shorts','chino-shorts','acme','mens','mens-bottom','published',null);
 add.run('19',"Men's Chinos",'exact-name-conflict','acme','womens','womens-bottom','published',null);
 add.run('20','Acme Woman Navy Chinos','singular-opposite','acme','mens','mens-bottom','published',null);
 add.run('21','Acme Toddler Navy Chinos','toddler-chinos','acme','mens','mens-bottom','published',null);
 db.exec("INSERT INTO product_search(rowid,id,name,brand,category,subcategory,tags) SELECT p.rowid,p.id,p.name,b.name,'','','' FROM products p JOIN brands b ON b.id=p.brand_id");
});
afterEach(()=>db.close());
function sqlHits(filter:{sql:string;params:string[]} | null){
 expect(filter).not.toBeNull();
 return (db.prepare("SELECT p.slug FROM products p LEFT JOIN brands b ON p.brand_id=b.id WHERE p.status='published' AND p.deleted_at IS NULL AND "+filter!.sql+" ORDER BY p.slug").all(...filter!.params) as {slug:string}[]).map(x=>x.slug);
}
const dbFor=()=>db as unknown as Parameters<typeof searchPublishedProducts>[0];
test('polo is a garment type rather than a brand-only qualifier, SQL and snapshot agree',()=>{
 expect(productTypeIntent(query)?.type[0]).toBe('polo tshirt');
 expect(productTypeMatchesName(query,wrong,brand)).toBe(false);
 expect(productTypeMatchesName(query,correct,'Acme')).toBe(true);
 expect(productTypeMatchesName(query,collared,'Acme')).toBe(true);
 expect(productTypeMatchesName(query,'Acme Men Round Neck Polo T-Shirt','Acme')).toBe(false);
 expect(sqlHits(productTypeFilter(query))).toEqual(['right-collar','right-polo']);
 expect(sqlHits(productTypeFilter(query,true))).toEqual(['right-collar','right-polo']);
 expect(productTypeMatchesName(brand,wrong,brand)).toBe(true);
 expect(searchPublishedProducts(dbFor(),brand,10).map(p=>p.slug)).toContain('wrong-tee');
});
test('large-catalogue FTS autocomplete uses polo class without emitting branded round neck',()=>{
 const result=searchPublishedProducts(dbFor(),query,20,undefined,false).map(p=>p.slug);
 expect(result).toEqual(expect.arrayContaining(['right-polo','right-collar']));
 expect(result).not.toContain('wrong-tee');expect(result).not.toContain('wrong-round');
});
test('authored exact leaf only, including actual published membership and parent identity',()=>{
 expect(authoredSearchShelf('Handcrafted Home Accents')?.slug).toBe('handcrafted-home-accents');
 expect(authoredSearchShelf('cheap handcrafted home accents')).toBeNull();
 expect(authoredSearchShelf('handcrafted home accent')).toBeNull();
 expect(sqlHits(authoredShelfFilter('Handcrafted Home Accents'))).toEqual(['genuine-accent']);
 expect(searchPublishedProducts(dbFor(),'Handcrafted Home Accents',20).map(p=>p.slug)).toEqual(['genuine-accent']);
});
test('suggestion rail lists actual shelf products and category, never unrelated text hits',()=>{
 const catalog:SuggestCatalog={products:[
  {name:'Hand carved wooden ornament',slug:'genuine-accent',brand_name:'Acme',category_name:'Handcrafted Home Accents',category_slug:'handcrafted-home-accents',department_slug:'collectibles-art-handmade'},
  {name:'Handcrafted Home Accents unrelated',slug:'wrong-accent',brand_name:'Acme',category_name:'Other',category_slug:'other',department_slug:'collectibles-art-handmade'},
  {name:wrong,slug:'wrong-tee',brand_name:brand,category_name:'Other',category_slug:'other'},
  {name:correct,slug:'right-polo',brand_name:'Acme',category_name:'Other',category_slug:'other'},
 ],categories:[{name:'Collectibles, Art & Handmade',slug:'collectibles-art-handmade',is_department:true},{name:'Handmade & Artisan Objects',slug:'handmade-artisan-objects',parent_slug:'collectibles-art-handmade',parent_name:'Collectibles, Art & Handmade',is_department:false},{name:'Handcrafted Home Accents',slug:'handcrafted-home-accents',parent_name:'Handmade & Artisan Objects',parent_slug:'handmade-artisan-objects',is_department:false}],brands:[],collections:[],articles:[]};
 const shelf=buildSuggestions(catalog,'handcrafted home accents').suggestions;
 expect(shelf.some(x=>x.type==='product'&&x.href.endsWith('/genuine-accent'))).toBe(true);
 expect(shelf.some(x=>x.type==='category'&&x.href.includes('handcrafted-home-accents'))).toBe(true);
 expect(shelf.some(x=>x.href.endsWith('/wrong-accent'))).toBe(false);
 const polos=buildSuggestions(catalog,query).suggestions;
 expect(polos.some(x=>x.href.endsWith('/right-polo'))).toBe(true);
 expect(polos.some(x=>x.href.endsWith('/wrong-tee'))).toBe(false);
});

test('reviewed shelf identity agrees with authored taxonomy, not an inferred keyword mapping',()=>{
 const shelf=authoredSearchShelf('Handcrafted Home Accents')!;
 const leaf=TAXONOMY_V1.find(x=>x.id==='ALY00406')!;
 const parent=TAXONOMY_V1.find(x=>x.id===leaf.parent)!;
 const root=TAXONOMY_V1.find(x=>x.id===parent.parent)!;
 expect([leaf.name,leaf.slug,parent.slug,root.slug]).toEqual([shelf.name,shelf.slug,shelf.parentSlug,shelf.departmentSlug]);
});

test('chinos use exact title type, adult wardrobe gender evidence and literal non-brand color',()=>{
 const expected=['brand-navy-not-color','rb-chinos','thomas-chinos'];
 for(const q of ['men chinos',"men's chinos",'men chino trousers','man chinos']){
  expect(sqlHits(productTypeFilter(q))).toEqual(expected);
  expect(sqlHits(productTypeFilter(q,true))).toEqual(expected);
 }
 const navy=sqlHits(productTypeFilter('navy chinos'));
 expect(navy).toEqual(expect.arrayContaining(['rb-chinos','thomas-chinos','women-chinos']));
 expect(navy).not.toContain('brand-navy-not-color');
 expect(navy).not.toContain('navy-jeans');expect(navy).not.toContain('chino-shorts');
 expect(sqlHits(productTypeFilter('women chinos'))).toEqual(['women-chinos']);
 const hit=productTypeMatchesName("men's chinos",'R&B Navy Blue Cotton Regular Fit Chinos','R&B',false,"men's chinos",'Denim, Trousers & Shorts',false,{categorySlug:'denim-trousers-shorts',parentSlug:'men-s-wardrobe',departmentSlug:'fashion'});
 expect(hit).toBe(true);
 expect(productTypeMatchesName('men chinos','Acme Women Navy Chinos','Acme',false,'men chinos','Denim, Trousers & Shorts',false,{categorySlug:'denim-trousers-shorts',parentSlug:'men-s-wardrobe',departmentSlug:'fashion'})).toBe(false);
});
test('whole-catalogue FTS and suggestion rail do not require the gender word in R&B title',()=>{
 const products=searchPublishedProducts(dbFor(),"men's chinos",20,()=> 'fashion',false);
 expect(products.map(p=>p.slug)).toEqual(expect.arrayContaining(['rb-chinos','thomas-chinos']));
 expect(products.map(p=>p.slug)).not.toContain('women-chinos');expect(products.map(p=>p.slug)).not.toContain('misfiled-women');
 const catalog:SuggestCatalog={products,categories:[],brands:[],collections:[],articles:[]};
 const hits=buildSuggestions(catalog,"men's chinos").suggestions.filter(s=>s.type==='product').map(s=>s.href);
 expect(hits).toContain('/product/rb-chinos');expect(hits).toContain('/product/thomas-chinos');expect(hits).not.toContain('/product/misfiled-women');
});
