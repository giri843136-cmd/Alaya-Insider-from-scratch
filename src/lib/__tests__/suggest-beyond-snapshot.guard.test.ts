/**
 * GUARD — suggestions must come from the WHOLE catalogue, not the first 500.
 *
 * The owner's design point is 2,00,000 products (docs/CAPACITY-2-LAKH.md). The
 * priming snapshot that browsers download is capped at 500 products, because it
 * is shipped to every tab on first focus. That cap is correct for the payload and
 * fatal for the answer: an engine fed only the snapshot can never suggest product
 * number 501, however exactly the visitor types its name.
 *
 * The defect is invisible in a small catalogue (this one has 21 products), which
 * is exactly how it would have reached production and stayed there: "my new
 * product never shows in suggestions" would look like a cache bug forever.
 *
 * Pinned here:
 *   1. the snapshot genuinely does not hold the late product (the defect is real);
 *   2. the SQL search finds it anyway;
 *   3. merging the two, then scoring, puts it in the suggestion list;
 *   4. unpublished and soft-deleted rows never appear, even when they match;
 *   5. the query is parameter-bound — a quote or a % cannot change the SQL.
 */
import Database from 'better-sqlite3';
import {
  loadSearchCatalog,
  searchPublishedProducts,
  searchSuggestionCandidates,
  departmentResolver,
  mergeProducts,
} from '@/lib/search-index';
import { buildSuggestions } from '@/lib/search-suggest';

function makeDb() {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT, slug TEXT, parent_id TEXT);
    CREATE TABLE brands (id TEXT PRIMARY KEY, name TEXT, slug TEXT);
    CREATE TABLE collections (id TEXT PRIMARY KEY, name TEXT, slug TEXT, is_active INTEGER DEFAULT 1, sort_order INTEGER DEFAULT 0);
    CREATE TABLE comparisons (id TEXT PRIMARY KEY, title TEXT, slug TEXT, status TEXT);
    CREATE TABLE articles (id TEXT PRIMARY KEY, title TEXT, slug TEXT, status TEXT, deleted_at TEXT, published_at TEXT);
    CREATE TABLE products (
      id TEXT PRIMARY KEY, name TEXT, slug TEXT, status TEXT, deleted_at TEXT,
      brand_id TEXT, category_id TEXT, subcategory_id TEXT, is_featured INTEGER DEFAULT 0
    );
  `);
  db.exec(`
    INSERT INTO categories VALUES ('dept','Home, Furniture & Kitchen','home-kitchen',NULL);
    INSERT INTO categories VALUES ('cat','Lighting','lighting','dept');
    INSERT INTO brands VALUES ('b-muji','Muji','muji');
  `);

  const insert = db.prepare(
    `INSERT INTO products (id,name,slug,status,deleted_at,brand_id,category_id,subcategory_id,is_featured)
     VALUES (?,?,?,?,?,?,?,?,?)`,
  );
  // 600 rows that all sort BEFORE the one we care about by name, so a 500-row
  // snapshot provably cannot contain it.
  const many = db.transaction(() => {
    for (let i = 0; i < 600; i += 1) {
      insert.run(`a-${i}`, `Aardvark Item ${String(i).padStart(4, '0')}`, `aardvark-${i}`, 'published', null, null, 'cat', null, 0);
    }
    insert.run('z-1', 'Zebra Reading Lamp', 'zebra-reading-lamp', 'published', null, 'b-muji', 'cat', null, 0);
    insert.run('z-2', 'Zebra Draft Lamp', 'zebra-draft-lamp', 'draft', null, 'b-muji', 'cat', null, 0);
    insert.run('z-3', 'Zebra Deleted Lamp', 'zebra-deleted-lamp', 'published', '2026-11-01T00:00:00Z', 'b-muji', 'cat', null, 0);
  });
  many();
  return db;
}

const labels = (rows: Array<{ label: string }>) => rows.map((r) => r.label);

describe('a product past the snapshot cap is still suggestable', () => {
  const db = makeDb();
  const asDb = db as never;

  it('the snapshot really does stop at 500 products (the defect is not hypothetical)', () => {
    const catalog = loadSearchCatalog(asDb);
    expect(catalog.products.length).toBe(500);
    expect(catalog.products.map((p) => p.slug)).not.toContain('zebra-reading-lamp');
  });

  it('the SQL search finds the row the snapshot cannot', () => {
    const resolve = departmentResolver(loadSearchCatalog(asDb).categories);
    const rows = searchPublishedProducts(asDb, 'zeb', 40, resolve);
    expect(rows.map((r) => r.slug)).toEqual(['zebra-reading-lamp']);
    // Its department came through the resolver, not from the snapshot.
    expect(rows[0].department_slug).toBe('home-kitchen');
  });

  it('merged and scored, the suggestion list offers it', () => {
    const catalog = loadSearchCatalog(asDb);
    const resolve = departmentResolver(catalog.categories);
    const extra = searchPublishedProducts(asDb, 'zeb', 40, resolve);
    const scoped = { ...catalog, products: mergeProducts(extra, catalog.products) };
    const { suggestions } = buildSuggestions(scoped, 'zeb', { limit: 8 });
    expect(labels(suggestions).some((l) => l.includes('Zebra Reading Lamp'))).toBe(true);
  });

  it('drafts and soft-deleted rows never reach a visitor', () => {
    const rows = searchPublishedProducts(asDb, 'zebra', 40, departmentResolver([]));
    expect(rows.map((r) => r.slug)).toEqual(['zebra-reading-lamp']);
  });

  it('the query is bound, not concatenated — quotes and % are just characters', () => {
    expect(() => searchPublishedProducts(asDb, "zeb' OR 1=1 --", 40)).not.toThrow();
    expect(searchPublishedProducts(asDb, "zeb' OR 1=1 --", 40)).toEqual([]);
    expect(searchPublishedProducts(asDb, '%', 40)).toEqual([]); // escaped, matches nothing
  });
});

describe('indexed autocomplete for product classes beyond the priming snapshot', () => {
  it('finds mid-title socks and black jeans, not cap/brand lookalikes', () => {
    const db = makeDb();
    db.exec("INSERT INTO brands VALUES ('pepe','Pepe Jeans','pepe-jeans')");
    db.exec("INSERT INTO products VALUES ('sock','Zebra Cotton Ankle Socks','zebra-socks','published',NULL,NULL,'cat',NULL,0)");
    db.exec("INSERT INTO products VALUES ('cap','SocksXpress Trucker Cap','sockspress-cap','published',NULL,NULL,'cat',NULL,0)");
    db.exec("INSERT INTO products VALUES ('black-jeans','Zebra Black Skinny Fit Jeans','zebra-black-jeans','published',NULL,NULL,'cat',NULL,0)");
    db.exec("INSERT INTO products VALUES ('blue-jeans','Zebra Blue Skinny Fit Jeans','zebra-blue-jeans','published',NULL,NULL,'cat',NULL,0)");
    db.exec("INSERT INTO products VALUES ('shirt','Pepe Jeans Black Polo Shirt','pepe-shirt','published',NULL,'pepe','cat',NULL,0)");
    db.exec("INSERT INTO products VALUES ('belt','Pepe Jeans Black Leather Belt','pepe-belt','published',NULL,'pepe','cat',NULL,0)");
    db.exec("CREATE VIRTUAL TABLE product_search USING fts5(pid UNINDEXED,name,brand,category,subcategory,description,tokenize='porter unicode61')");
    db.exec("INSERT INTO product_search(rowid,pid,name,brand) SELECT p.rowid,p.id,p.name,COALESCE(b.name,'') FROM products p LEFT JOIN brands b ON p.brand_id=b.id");
    const asDb = db as never;
    const catalog = loadSearchCatalog(asDb);
    expect(catalog.products.some((p) => p.slug === 'zebra-socks')).toBe(false);
    const resolve = departmentResolver(catalog.categories);
    const socks = searchPublishedProducts(asDb, 'socks', 40, resolve, false);
    expect(socks.map((p) => p.slug)).toEqual(['zebra-socks']);
    const typo = searchPublishedProducts(asDb, 'sokcs', 40, resolve, false);
    expect(typo.map((p) => p.slug)).toEqual(['zebra-socks']);
    const jeans = searchPublishedProducts(asDb, 'black jeans pants', 40, resolve, false);
    expect(jeans.map((p) => p.slug)).toEqual(['zebra-black-jeans']);
    expect(searchPublishedProducts(asDb, 'Pepe Jeans Black Leather Belt', 40, resolve, false).map((p) => p.slug)).toContain('pepe-belt');
    const scoped = {...catalog, products: mergeProducts(jeans, catalog.products)};
    const suggested = buildSuggestions(scoped, 'black jeans pants').suggestions.filter((s) => s.type === 'product');
    expect(suggested.map((s) => s.href)).toEqual(['/product/zebra-black-jeans']);
    const local = {...catalog, products: [
      {name:'SocksXpress Trucker Cap', slug:'sockspress-cap'},
      {name:'Zebra Cotton Ankle Socks', slug:'zebra-socks'},
    ]};
    expect(buildSuggestions(local, 'socks').suggestions.filter((s) => s.type === 'product').map((s) => s.href)).toEqual(['/product/zebra-socks']);
    db.close();
  });
});

it('finds partial-class completions beyond the first 500 rows and inside the selected department',()=>{
  const db=makeDb();
  db.exec("INSERT INTO categories VALUES ('travel','Luggage & Travel','travel',NULL)");
  db.exec("INSERT INTO products VALUES ('cam','Zebra Camera Bag','zebra-camera-bag','published',NULL,NULL,'travel',NULL,0)");
  db.exec("INSERT INTO products VALUES ('wrong','Zebra Camera Bag Home','zebra-camera-bag-home','published',NULL,NULL,'cat',NULL,0)");
  db.exec("CREATE VIRTUAL TABLE product_search USING fts5(pid UNINDEXED,name,brand,category,subcategory,description,tokenize='porter unicode61')");
  db.exec("INSERT INTO product_search(rowid,pid,name,brand) SELECT p.rowid,p.id,p.name,COALESCE(b.name,'') FROM products p LEFT JOIN brands b ON p.brand_id=b.id");
  const catalog=loadSearchCatalog(db as never);
  expect(catalog.products.some(p=>p.slug==='zebra-camera-bag')).toBe(false);
  const extra=searchSuggestionCandidates(db as never,catalog,'camera ba','travel');
  expect(extra.map(p=>p.slug)).toContain('zebra-camera-bag');
  expect(extra.map(p=>p.slug)).not.toContain('zebra-camera-bag-home');
  const result=buildSuggestions({...catalog,products:mergeProducts(extra,catalog.products)},'camera ba',{dept:'travel'});
  expect(result.suggestions[0]).toMatchObject({type:'phrase',label:'camera bag'});
  db.close();
});
