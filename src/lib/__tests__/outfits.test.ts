import Database from 'better-sqlite3';
import {complements} from '../complements';
import {findFashion,outfit,wardrobePieces} from '../outfits';
import {describe as classify,shadeOf,occasionOf,outfitUrl} from '../wardrobe';
import {classifyPublicResource} from '../public-404';

jest.mock('@/lib/db',()=>({__esModule:true,default:()=>{throw Error('Use a fixture');}}));
let db:Database.Database;
beforeEach(()=>{
  db=new Database(':memory:');
  db.exec(`CREATE TABLE categories(id INTEGER PRIMARY KEY,name,slug,parent_id);
    INSERT INTO categories VALUES(1,'Fashion','fashion',NULL),(2,'Women’s Wardrobe','women',1),
      (3,'Men’s Wardrobe','men',1),(4,'Home','home',NULL),(5,'Footwear','shoes',1),(6,'Accessories','extras',1);
    CREATE TABLE catalogue_revision(singleton,revision);
    INSERT INTO catalogue_revision VALUES (1,0);
    CREATE TABLE products(id INTEGER PRIMARY KEY,slug TEXT UNIQUE,name,category_id,subcategory_id,
      primary_image,gallery_images,status DEFAULT 'published',deleted_at,availability,india_active DEFAULT 1,global_active DEFAULT 0,rating REAL DEFAULT 0,click_count INTEGER DEFAULT 0,
      india_affiliate_url DEFAULT 'https://shop.example/out',global_affiliate_url,us_affiliate_url,global_store_label,created_at,global_market_scope TEXT DEFAULT 'worldwide');`);
  const add=db.prepare('INSERT INTO products(slug,name,category_id,primary_image) VALUES(?,?,?,?)');
  for(const [id,name,cat] of [
    ['dress','White Floral Dress',2],['set','Red Kurta Pant Set',2],['blue','Blue Kurta',2],
    ['shirt','Classic White Shirt',3],['denim','Blue Jeans',3],['slacks','Black Tailored Trousers',3],
    ['pant','Beige Palazzo',2],['heels','Women’s Silver Heels',5],['flats','Women’s Black Flats',5],
    ['shoes','Men’s Formal Loafers',5],['kicks','Men’s Casual Sneakers',5],['juttis','Women’s Juttis',5],
    ['bag','Black Leather Tote',6],['second','Brown Handbag',6],['ear','Gold Stud Earrings',6],
    ['wrist','Women’s Watch',6],['chain','Silver Bracelet',6],['junior','Girls Dress',2],['home','White Dress',4],['belt','Men’s Belt',6],
    ['foreign','Women’s White Sneakers',5],['invalid','Women’s Black Sneakers',5],['sold','Women’s Sneakers',5],
    ['draft','Women’s Black Sandals',5],['gone','Women’s Gold Wedges',5],['nopicture','White Dress',2],
  ])add.run(id,name,cat,'/images/'+id+'.webp');
  db.exec(`UPDATE products SET india_active=0,global_active=1,global_affiliate_url='https://shop.example/global' WHERE slug='foreign';
    UPDATE products SET india_affiliate_url='javascript:invalid' WHERE slug='invalid';
    UPDATE products SET availability='out_of_stock' WHERE slug='sold';
    UPDATE products SET status='draft' WHERE slug='draft';
    UPDATE products SET deleted_at='today' WHERE slug='gone';
    UPDATE products SET primary_image='' WHERE slug='nopicture';`);
});
afterEach(()=>db.close());
test('the public proxy lets the builder through and parameters round-trip',()=>{
  expect(classifyPublicResource('/looks')).toBeNull();
  expect(outfitUrl('dress','Work',['bag','ear'])).toBe('/looks?piece=dress&occasion=work&picks=bag%2Cear');
  expect(occasionOf('unknown')).toBe('Everyday');
});
test('treat sets and separates differently, reject mismatched categories',()=>{
  expect(classify('White T-shirt','Men’s Wardrobe')?.role).toBe('tee');
  expect(classify('Chiffon Saree with Unstitched Blouse')?.role).toBe('sari');
  expect(shadeOf('Cotton in Burgundy')).toBe('wine');
  for(const title of ['Watch Strap','Kids Shirt','Unstitched Dress Material','Boxers'])expect(classify(title)).toBeNull();
  expect(classify('Men’s Jeans','Women’s Wardrobe')).toBeNull();
  expect(classify('Top','Footwear')).toBeNull();
  expect(outfit(db,'blue')!.ensembles[0].slots[0].options[0].slug).toBe('pant');
  expect(outfit(db,'set')!.ensembles[0].slots.map(s=>s.label)).not.toContain('Bottoms');
});
test('match clothing first, respecting the occasion and audience',()=>{
  const [day,work]=outfit(db,'shirt')!.ensembles;
  // Recipes now surface every slot (watch, socks, eyewear, …), so assert
  // the core picks are present rather than an exact four-slot shape.
  expect(day.slots.map(x=>x.options[0].slug)).toEqual(expect.arrayContaining(['denim','kicks','belt']));
  expect(work.slots.map(x=>x.options[0].slug)).toEqual(expect.arrayContaining(['slacks','shoes','belt']));
  expect(outfit(db,'ear')!.ensembles[0].slots[0].label).toBe('Outfit');
  for(const e of outfit(db,'dress')!.ensembles){
    expect(e.slots.length).toBeGreaterThanOrEqual(4);
    const images=e.slots.flatMap(s=>s.options.map(x=>x.image));
    expect(new Set(images).size).toBe(images.length);
  }
});
test('private book-keeping and ineligible items never reach the outfit',()=>{
  const result=JSON.stringify(outfit(db,'dress'));
  for(const bad of ['draft','sold','gone','invalid','junior','nopicture','home','../dress']){
    expect(outfit(db,bad)).toBeNull();
    expect(result).not.toContain('"slug":"'+bad+'"');
  }
  expect(result).not.toMatch(/foreign|affiliate|shop\.example|javascript:/);
  expect(outfit(db,'foreign')!.market).toBe('Worldwide');
  db.exec("UPDATE products SET global_store_label='AJIO' WHERE slug='foreign'");
  expect(outfit(db,'foreign')!.market).toBe('India');
});
test('reopen an exact edit, then replace an archived pick despite a warm cache',()=>{
  const ids=['flats','second','ear','wrist'];
  const read=()=>outfit(db,'dress','Work',ids)!;
  expect(read().restored).toBe(true);
  expect(read().ensembles[1].slots.find(x=>x.label==='Bag')!.options[0].slug).toBe('second');
  expect(read().ensembles[0].slots.find(x=>x.label==='Bag')!.options.map(o=>o.slug)).toContain('second');
  db.exec("UPDATE products SET deleted_at='today' WHERE slug='second'");
  expect(read().restored).toBe(false);
  expect(JSON.stringify(read())).not.toContain('second.webp');
  db.exec("UPDATE products SET availability='out_of_stock' WHERE slug='dress'");
  expect(outfit(db,'dress')).toBeNull();
});
test('desk accessories share a market, omit drafts, duplicates and retailer configuration',()=>{
  db.exec(`CREATE TABLE brands(id,name);
    ALTER TABLE products ADD COLUMN image_alt;
    ALTER TABLE products ADD COLUMN brand_id;
    INSERT INTO products(slug,name,primary_image) VALUES ('lamp','Desk Lamp','/l.jpg'),('mouse','Wireless Mouse','/m.jpg'),
      ('stand','Laptop Stand','/l.jpg'),('keyboard','Keyboard','/k.jpg');
    UPDATE products SET india_active=0,global_active=1,global_affiliate_url='https://store.example' WHERE slug='keyboard';
    UPDATE products SET status='draft' WHERE slug='mouse';`);
  const data=complements({name:'Office Laptop',id:'abc',india_active:1,india_affiliate_url:'https://shop.example/link'},db);
  expect(data?.products.map(x=>x.slug)).toEqual(['stand']);
  expect(JSON.stringify(data)).not.toContain('affiliate');
});
test('only a live and public subset can re-enter a wardrobe',()=>{
  const picks=wardrobePieces(db,['dress','home','invalid','draft','sold','gone','dress','belt']);
  expect(picks.map(p=>p.slug)).toEqual(['dress','belt']);
  expect(Object.keys(picks[0]).sort()).toEqual(['image','name','role','shade','slug']);
});
test('a late swap in a full board reopens as selected, even outside the first four slots',()=>{
  const add=db.prepare('INSERT INTO products(slug,name,category_id,primary_image) VALUES(?,?,?,?)');
  for(const [slug,name,category] of [
    ['casual','Women Cotton Top',2],['bottom','Women Blue Jeans',2],
    ['neck','Gold Pendant',6],['neck2','Silver Necklace',6],
    ['shades','Women Green Sunglasses',6],['shades2','Women White Sunglasses',6],
    ['cuff','Women Black Bracelet',6],['extra','Women Silver Watch',6]
  ])add.run(slug,name,category,'/images/'+slug+'.webp');
  const slots=outfit(db,'casual')!.ensembles[0].slots;
  expect(slots).toHaveLength(8);
  const chosen=slots.map(s=>s.options.at(-1)!.slug);
  const restored=outfit(db,'casual','Everyday',chosen)!;
  expect(restored.restored).toBe(true);
  expect(restored.ensembles[0].slots.map(s=>s.options[0].slug)).toEqual(chosen);
});

test('fresh chains and sandals are searchable and selectable after a warm import',()=>{
  outfit(db,'dress');
  const insert=db.prepare('INSERT INTO products(slug,name,category_id,primary_image) VALUES(?,?,?,?)');
  insert.run('new-neck','Gold neck chain',6,'/images/a.webp');
  insert.run('new-shoe','Red sandals',5,'/images/b.webp');
  expect(findFashion(db,'neck','dress','Necklace').map(x=>x.slug)).toEqual(['new-neck']);
  expect(findFashion(db,'red','dress','Shoes').map(x=>x.slug)).toEqual(['new-shoe']);
  expect(findFashion(db,'neck','dress','Shoes')).toEqual([]);
  expect(findFashion(db,'dress').map(x=>x.slug)).toEqual(['dress']);
  db.exec('UPDATE catalogue_revision SET revision=revision+1');
  const read=()=>outfit(db,'dress','Everyday',['new-neck','new-shoe'])!;
  expect(read().restored).toBe(true);
  expect(outfit(db,'dress')!.ensembles[0].slots.some(s=>s.label==='Necklace')).toBe(true);
  db.exec("UPDATE products SET status='draft' WHERE slug='new-shoe'");
  expect(read().restored).toBe(false);
  expect(findFashion(db,'red','dress','Shoes')).toEqual([]);
});

test('conflicting primary is never rendered and a later matching view resolves automatically',()=>{
  const id='women-red-sandals-mp0000001234567';
  const wrong='https://img.tatacliq.com/MP0000001234000_a.jpeg';
  const correct='https://img.tatacliq.com/MP0000001234567_b.jpeg';
  db.prepare("INSERT INTO products(slug,name,category_id,primary_image) VALUES (?,?,5,?)").run(id,'Women Red Sandals',wrong);
  const direct=outfit(db,id)!;
  expect(direct.anchor.image).toContain('photo-pending');
  expect(JSON.stringify(direct)).not.toContain(wrong);
  expect(findFashion(db,'red sandals','dress','Shoes')[0].shade).toBe('red');
  expect(findFashion(db,'sandals women','dress','Shoes')[0].slug).toBe(id);
  expect(findFashion(db,'men sandals')).toEqual([]);
  db.prepare('UPDATE products SET gallery_images=? WHERE slug=?').run(JSON.stringify([wrong,correct]),id);
  expect(wardrobePieces(db,[id])[0].image).toBe(correct);
  expect(outfit(db,id)?.anchor.image).toBe(correct);
});
test('coverage includes unsupported fashion separately from fitted inventory',async()=>{
  const {fashionCoverage}=await import('../outfits');
  const result=await fashionCoverage(db,{women:new Set(['dress']),men:new Set(['shirt']),products:new Set(['junior'])});
  expect(result.fitted).toBe(2);
  expect(result.standalone).toBe(1);
  expect(result.published).toBeGreaterThan(result.style);
  expect(result.changed).toBe(false);
});

test('bag searches include handbags and exclude baggy trousers',()=>{
  db.prepare('INSERT INTO products(slug,name,category_id,primary_image) VALUES(?,?,?,?)')
    .run('brown-pants','Brown Baggy Trousers',2,'/images/example.webp');
  expect(findFashion(db,'bag brown').map(p=>p.slug)).toEqual(['second']);
});

test('speaker suggestions respect the selected market and exclude unrelated props',()=>{
 db.exec(`CREATE TABLE brands(id,name);
  ALTER TABLE products ADD COLUMN image_alt;
  ALTER TABLE products ADD COLUMN brand_id;
  INSERT INTO products(slug,name,primary_image) VALUES
   ('lamp','Desk Lamp','/l.jpg'),('pack','Leather Backpack','/p.jpg'),('wire','Audio Cable','/a.jpg'),
   ('stand','Speaker Stand','/s.jpg'),('duplicate','Speaker Stand','/b.jpg');
  UPDATE products SET india_active=0,global_active=1,global_affiliate_url='https://shop.example/wire' WHERE slug='wire';`);
 const both={name:'Portable Bluetooth Speaker',id:'speaker',india_active:1,india_affiliate_url:'https://shop.example/in',global_active:1,global_affiliate_url:'https://shop.example/global'};
 expect(complements(both,db,1)?.products.map(p=>p.slug)).toEqual(['stand']);
 expect(complements(both,db,2)?.products.map(p=>p.slug)).toEqual(['wire']);
 expect(complements({...both,name:'Speaker Stand'},db,1)).toBeNull();
});

test('sleepwear, ankle jewellery and multi-piece jewellery sets do not enter unrelated slots',()=>{
  expect(classify('PNAEONG Satin Short Wedding Nighty for Women Bridal - 01 Wine','Women’s Wardrobe')).toBeNull();
  expect(classify('Zavya 925 Sterling Silver Serenade Snake Chain Inflexible Anklets For Women','Accessories')).toBeNull();
  expect(classify('Peora Gold Plated Necklace and Dangle Earrings Set for Women','Accessories')).toBeNull();
  expect(classify('Ted Baker Classic Chic Analog Watch for Women with Bracelet','Accessories')?.role).toBe('watch');
  expect(classify('Kisna Diamond & Gold Jewellery Bertha 14k Gold & Diamond Mangalsutra Bracelet for Women','Accessories')?.role).toBe('bracelet');
  expect(classify('Gold Neck Chain','Accessories')?.role).toBe('pendant');
});

test('explicit running shoes get everyday separates, not unrelated formal or festive outfits',()=>{
  const add=db.prepare('INSERT INTO products(slug,name,category_id,primary_image) VALUES(?,?,?,?)');
  for (const [slug,name,cat] of [
    ['runner','Women White Running Shoes',5],['tee','Women Cotton T-shirt',2],
    ['bottom','Women Blue Jeans',2],['sock','Women Sports Socks',5],
    ['nighty','PNAEONG Satin Short Wedding Nighty for Women Bridal - 01 Wine',2],
  ]) add.run(slug,name,cat,'/images/'+slug+'.webp');
  const result=outfit(db,'runner')!;
  const [day,work,evening,festive]=result.ensembles;
  expect(day.slots.map(s=>s.label)).toEqual(expect.arrayContaining(['Top','Bottoms','Socks']));
  expect(day.slots.map(s=>s.label)).not.toContain('Outfit');
  expect(day.slots.flatMap(s=>s.options).map(o=>o.slug)).not.toContain('nighty');
  for(const e of [work,evening,festive]){
    expect(e.slots).toEqual([]);
    expect(e.note).toMatch(/running|athletic/i);
  }
  expect(findFashion(db,'dress','runner','Outfit','Evening')).toEqual([]);
  expect(findFashion(db,'nighty','runner','Bottoms','Everyday')).toEqual([]);
});

test('accessory ranking filters eligible markets before the shortlist and rejects feature-only matches',()=>{
  db.exec(`CREATE TABLE brands(id,name);
    ALTER TABLE products ADD COLUMN image_alt;
    ALTER TABLE products ADD COLUMN brand_id;`);
  const add=db.prepare('INSERT INTO products(slug,name,primary_image,india_active,global_active,india_affiliate_url,global_affiliate_url,created_at) VALUES(?,?,?,?,?,?,?,?)');
  add.run('valid-bottle','Stainless Steel Water Bottle','/bottle.jpg',1,0,'https://shop.example/b','','2025-01-01');
  add.run('feature-bottle','Travel Backpack with Water Bottle Pocket','/bag.jpg',1,0,'https://shop.example/b','','2027-01-01');
  add.run('holder','Water Bottle Holder','/holder.jpg',1,0,'https://shop.example/b','','2027-01-01');
  for(let i=0;i<40;i++)add.run('global-bottle-'+i,'Imported Water Bottle '+i,'/global-'+i+'.jpg',0,1,'','https://global.example/b','2027-01-01');
  const anchor={name:'Canvas Backpack',id:'anchor',india_active:1,india_affiliate_url:'https://shop.example/out'};
  expect(complements(anchor,db,1)?.products.map(p=>p.slug)).toEqual(['valid-bottle']);
  expect(complements({...anchor,name:'Football Jersey'},db,1)).toBeNull();
});
