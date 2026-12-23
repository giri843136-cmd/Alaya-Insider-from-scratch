import Database from 'better-sqlite3';
import { corrections,repairCategories,restoreCategories } from '../verified-categories';
import { parseRefinements,refine } from '../shop-filters';
import { publicFacts,specificationConflict } from '../shopper-copy';

function build(){
  const db=new Database(':memory:');
  db.exec(`CREATE TABLE categories(id TEXT PRIMARY KEY, slug TEXT UNIQUE,parent_id TEXT);
    CREATE TABLE products(id TEXT PRIMARY KEY,slug TEXT, category_id TEXT,subcategory_id TEXT,status TEXT,
      deleted_at TEXT,name TEXT,india_active INTEGER,global_active INTEGER,india_affiliate_url TEXT,global_affiliate_url TEXT,
      us_affiliate_url TEXT,india_store_label TEXT,global_store_label TEXT);
    CREATE TABLE catalogue_revision(singleton INTEGER,revision INTEGER);
    INSERT INTO catalogue_revision VALUES(1,5);`);
  for (const [i,[slug,original,parent,child]] of corrections.entries()){
    for(const s of [original,parent])db.prepare('INSERT OR IGNORE INTO categories VALUES(?,?,NULL)').run(s,s);
    db.prepare('INSERT OR IGNORE INTO categories VALUES(?,?,?)').run(child,child,parent);
    db.prepare("INSERT INTO products(id,slug,category_id,status,name) VALUES(?,?,?,'published','Sample')").run(String(i),slug,original);
  }
  return db;
}

test('all reviewed categories apply once, restore atomically, and preserve later editorial changes',()=>{
  const db=build();
  try {
    expect(repairCategories(db)).toBe(14);
    expect(repairCategories(db)).toBe(0);
    expect(db.prepare('select revision from catalogue_revision').get()).toEqual({revision:6});
    db.exec("UPDATE products SET subcategory_id='user' WHERE id='2'");
    expect(restoreCategories(db)).toBe(13);
    expect(repairCategories(db)).toBe(0);
    expect(db.prepare("SELECT subcategory_id FROM products WHERE id='2'").get()).toEqual({subcategory_id:'user'});
  } finally {db.close();}
});
test('exclude drafts, deleted, reclassified and unrelated listings. Abort without partial changes on error',()=>{
  const db=build();
  try {
    db.exec(`UPDATE products SET status='draft' WHERE id='0';
      UPDATE products SET category_id='manual' WHERE id='1';
      UPDATE products SET deleted_at='today' WHERE id='2';
      UPDATE products SET slug='unrelated' WHERE id='3';
      CREATE TRIGGER fail BEFORE UPDATE ON products WHEN old.id='8' BEGIN SELECT RAISE(ABORT,'rollback'); END;`);
    expect(()=>repairCategories(db)).toThrow('rollback');
    expect(db.prepare('SELECT COUNT(*) AS n FROM products WHERE subcategory_id IS NOT NULL').get()).toEqual({n:0});
    db.exec('DROP TRIGGER fail');
    expect(repairCategories(db)).toBe(10);
  } finally {db.close();}
});
test('refinements use whole title words, respect retailer switches, discard invalid parameters',()=>{
  const db=build();
  try {
    db.exec(`UPDATE products SET name='Women’s Blue Linen Dress',global_active=1,global_store_label='AJIO',global_affiliate_url='https://example.org' WHERE id='0';
      UPDATE products SET name='Women’s Blue Linen Dress',global_active=0,global_store_label='AJIO',global_affiliate_url='https://example.org' WHERE id='1';`);
    const opts=parseRefinements(k=>new URLSearchParams("audience=women&colour=blue&material=linen&retailer=ajio&size=anything").get(k));
    expect(opts.size).toBeUndefined();
    const query=refine(opts);
    expect(db.prepare('SELECT id FROM products p WHERE '+query.sql.join(' AND ')).all(...query.params)).toEqual([{id:'0'}]);
    db.exec("UPDATE products SET name='Grey Stainless-Steel Kettle' WHERE id='2'");
    const kettle=refine({material:'Stainless steel',colour:'Grey'});
    expect(db.prepare('SELECT id FROM products p WHERE '+kettle.sql.join(' AND ')).all(...kettle.params)).toEqual([{id:'2'}]);
    const mens=refine({audience:'Men'});
    expect(db.prepare('SELECT id FROM products p WHERE '+mens.sql.join(' AND ')).all(...mens.params)).toEqual([]);
  } finally {db.close();}
});
test('hide stale category text and flag motor conflicts without changing either source',()=>{
  expect(publicFacts({Type:'Racket & Court Sports',Colour:'Red'},{subcategory_name:'Football'})).toEqual({Colour:'Red'});
  expect(specificationConflict({slug:corrections[9][0],name:'Select 750W',short_description:'Platinum 550W'})).toBe(true);
});
