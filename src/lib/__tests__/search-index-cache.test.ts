/**
 * CATALOGUE FRESHNESS — 2026-11-26 owner request, §8/§9/§10.
 *
 * The autocomplete must reflect the catalogue as it is *now*: a product added,
 * renamed, unpublished or deleted in the admin panel has to change the
 * suggestions without a redeploy, and a row that is not public must never be
 * offered. Two mechanisms do that, and both are pinned here against a real
 * SQLite database (in memory, same schema subset as production):
 *
 *   1. write-through — `invalidateSearchIndex()` drops the snapshot;
 *   2. the 45-second TTL — covers edits made straight in the database.
 *
 * Plus the more important half: what the loader is allowed to include at all.
 */
import Database from 'better-sqlite3';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { bumpCatalogueRevision } from '@/lib/catalogue-revision';
import {
  SEARCH_INDEX_TTL_MS,
  getSearchCatalog,
  invalidateSearchIndex,
  loadSearchCatalog,
  searchIndexAge,
  searchPublishedProducts,
} from '@/lib/search-index';

function makeDb(file = ':memory:') {
  const db = new Database(file);
  db.exec(`
    CREATE TABLE brands (id TEXT PRIMARY KEY, name TEXT, slug TEXT);
    CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT, slug TEXT, parent_id TEXT);
    CREATE TABLE products (
      id TEXT PRIMARY KEY, name TEXT, slug TEXT, brand_id TEXT, category_id TEXT,
      subcategory_id TEXT, status TEXT, deleted_at TEXT, is_featured INTEGER DEFAULT 0
    );
    CREATE TABLE collections (id TEXT PRIMARY KEY, name TEXT, slug TEXT, is_active INTEGER, sort_order INTEGER DEFAULT 0);
    CREATE TABLE articles (id TEXT PRIMARY KEY, title TEXT, slug TEXT, status TEXT, published_at TEXT, deleted_at TEXT);
    CREATE TABLE comparisons (id TEXT PRIMARY KEY, title TEXT, slug TEXT, status TEXT);
    CREATE TABLE catalogue_revision (singleton INTEGER PRIMARY KEY CHECK(singleton = 1), revision INTEGER NOT NULL DEFAULT 0);
    INSERT INTO catalogue_revision (singleton, revision) VALUES (1, 0);
  `);
  db.prepare("INSERT INTO brands VALUES ('b1','Muji','muji')").run();
  db.prepare("INSERT INTO brands VALUES ('b2','Ghost','ghost')").run();
  db.prepare("INSERT INTO categories VALUES ('c1','Home, Furniture & Kitchen','home-kitchen',NULL)").run();
  db.prepare("INSERT INTO categories VALUES ('c2','Kitchen','kitchen','c1')").run();
  db.prepare(
    "INSERT INTO products(id,name,slug,brand_id,category_id,subcategory_id,status,deleted_at,is_featured) VALUES ('p1','Muji Aroma Diffuser','muji-aroma-diffuser','b1','c2',NULL,'published',NULL,1)",
  ).run();
  db.prepare(
    "INSERT INTO products(id,name,slug,brand_id,category_id,subcategory_id,status,deleted_at,is_featured) VALUES ('p2','Secret Prototype','secret-prototype','b1','c2',NULL,'draft',NULL,0)",
  ).run();
  db.prepare(
    "INSERT INTO products(id,name,slug,brand_id,category_id,subcategory_id,status,deleted_at,is_featured) VALUES ('p3','Deleted Thing','deleted-thing','b1','c2',NULL,'published','2026-01-01',0)",
  ).run();
  db.prepare("INSERT INTO collections VALUES ('col1','Quiet Mornings','quiet-mornings',1,0)").run();
  db.prepare("INSERT INTO collections VALUES ('col2','Retired Set','retired-set',0,0)").run();
  db.prepare(
    "INSERT INTO articles VALUES ('a1','Best Kitchen Essentials','best-kitchen-essentials','published','2026-02-01',NULL)",
  ).run();
  db.prepare(
    "INSERT INTO articles VALUES ('a2','Unfinished Draft','unfinished-draft','draft',NULL,NULL)",
  ).run();
  db.prepare("INSERT INTO comparisons VALUES ('cmp1','Beoplay H95 vs Beoplay EX','beoplay-h95-vs-beoplay-ex','published')").run();
  db.prepare("INSERT INTO comparisons VALUES ('cmp2','Unfinished Head-to-Head','unfinished-head-to-head','draft')").run();
  db.exec("ALTER TABLE products ADD COLUMN global_market_scope TEXT DEFAULT 'worldwide'");
  return db as unknown as Parameters<typeof loadSearchCatalog>[0];
}

const names = (catalog: ReturnType<typeof loadSearchCatalog>) => ({
  products: catalog.products.map((p) => p.name),
  brands: catalog.brands.map((b) => b.name),
  collections: catalog.collections.map((c) => c.name),
  articles: catalog.articles.map((a) => a.title),
  comparisons: (catalog.comparisons ?? []).map((c) => c.title),
});

describe('what the visitor is allowed to be offered', () => {
  it('loads published products, their brands, active collections and published articles', () => {
    const view = names(loadSearchCatalog(makeDb()));
    expect(view.products).toEqual(['Muji Aroma Diffuser']);
    expect(view.brands).toEqual(['Muji']); // "Ghost" has no published product
    expect(view.collections).toEqual(['Quiet Mornings']);
    expect(view.articles).toEqual(['Best Kitchen Essentials']);
    expect(view.comparisons).toEqual(['Beoplay H95 vs Beoplay EX']);
  });

  it('never includes a draft, a deleted row or an inactive collection', () => {
    const catalog = loadSearchCatalog(makeDb());
    const everything = JSON.stringify(catalog);
    expect(everything).not.toContain('Secret Prototype');
    expect(everything).not.toContain('Deleted Thing');
    expect(everything).not.toContain('Unfinished Draft');
    expect(everything).not.toContain('Retired Set');
    expect(everything).not.toContain('ghost');
    expect(everything).not.toContain('Unfinished Head-to-Head');
  });

  it('carries the department slug each product rolls up to', () => {
    const [product] = loadSearchCatalog(makeDb()).products;
    expect(product.department_slug).toBe('home-kitchen');
    expect(product.category_name).toBe('Kitchen');
    expect(product.brand_name).toBe('Muji');
  });
});

describe('freshness', () => {
  beforeEach(() => invalidateSearchIndex());

  it('serves the cached snapshot until it is invalidated', () => {
    const db = makeDb();
    const first = getSearchCatalog(db);
    db.prepare("INSERT INTO products(id,name,slug,brand_id,category_id,subcategory_id,status,deleted_at,is_featured) VALUES ('p4','Muji Rice Cooker','muji-rice-cooker','b1','c2',NULL,'published',NULL,0)").run();
    expect(getSearchCatalog(db).products.map((p) => p.name)).not.toContain('Muji Rice Cooker');
    expect(getSearchCatalog(db)).toBe(first); // same object: no rebuild
  });

  it('picks up a new product on the next keystroke after a write invalidates it', () => {
    const db = makeDb();
    getSearchCatalog(db);
    db.prepare("INSERT INTO products(id,name,slug,brand_id,category_id,subcategory_id,status,deleted_at,is_featured) VALUES ('p4','Muji Rice Cooker','muji-rice-cooker','b1','c2',NULL,'published',NULL,0)").run();
    invalidateSearchIndex();
    expect(getSearchCatalog(db).products.map((p) => p.name)).toContain('Muji Rice Cooker');
  });

  it('stops offering a product that was unpublished or renamed', () => {
    const db = makeDb();
    getSearchCatalog(db);
    db.prepare("UPDATE products SET status = 'draft' WHERE slug = 'muji-aroma-diffuser'").run();
    invalidateSearchIndex();
    expect(getSearchCatalog(db).products).toHaveLength(0);

    db.prepare("UPDATE products SET status = 'published', name = 'Muji Ultrasonic Diffuser' WHERE slug = 'muji-aroma-diffuser'").run();
    invalidateSearchIndex();
    expect(getSearchCatalog(db).products.map((p) => p.name)).toEqual(['Muji Ultrasonic Diffuser']);
  });

  it('refreshes immediately after a different database connection commits a content revision', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'search-revision-'));
    const file = path.join(dir, 'catalogue.db');
    const writer = makeDb(file) as any;
    const reader = new Database(file) as any;
    try {
      const first = getSearchCatalog(reader);
      expect(first.products.map((p: any) => p.name)).not.toContain('Muji Air Purifier');
      writer.prepare("INSERT INTO products(id,name,slug,brand_id,category_id,subcategory_id,status,deleted_at,is_featured) VALUES ('p99','Muji Air Purifier','muji-air-purifier','b1','c2',NULL,'published',NULL,0)").run();
      bumpCatalogueRevision(writer);
      const next = getSearchCatalog(reader);
      expect(next).not.toBe(first);
      expect(next.products.map((p: any) => p.name)).toContain('Muji Air Purifier');
    } finally {
      reader.close();
      writer.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rebuilds by itself once the TTL expires (edits made directly in the database)', () => {
    const db = makeDb();
    getSearchCatalog(db);
    db.prepare("INSERT INTO products(id,name,slug,brand_id,category_id,subcategory_id,status,deleted_at,is_featured) VALUES ('p5','Muji Linen Shirt','muji-linen-shirt','b1','c2',NULL,'published',NULL,0)").run();
    const realNow = Date.now();
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(realNow + SEARCH_INDEX_TTL_MS + 1);
    try {
      expect(getSearchCatalog(db).products.map((p) => p.name)).toContain('Muji Linen Shirt');
    } finally {
      nowSpy.mockRestore();
    }
  });

  it('reports the snapshot age, and null before anything is cached', () => {
    expect(searchIndexAge()).toBeNull();
    const db = makeDb();
    const built = Date.now();
    getSearchCatalog(db);
    expect(searchIndexAge(built)).toBe(0);
    expect(searchIndexAge(built + 1000)).toBe(1000);
  });

  it('keeps the TTL short enough to feel live but long enough to be cheap', () => {
    expect(SEARCH_INDEX_TTL_MS).toBeLessThanOrEqual(60_000);
    expect(SEARCH_INDEX_TTL_MS).toBeGreaterThanOrEqual(10_000);
  });
});

test('known-market suggestion caches and direct query candidates never cross US-only scope',()=>{
 const db=makeDb();invalidateSearchIndex();
 (db as unknown as Database.Database).prepare(`INSERT INTO products(id,name,slug,brand_id,category_id,status,is_featured,global_market_scope)
 VALUES('us-only','American Example Diffuser','american-example','b1','c2','published',1,'us_only')`).run();
 const a=getSearchCatalog(db,1000,'US');
 const inCatalog=getSearchCatalog(db,1001,'IN');
 const usAgain=getSearchCatalog(db,1002,'US');
 expect(a.products.some(p=>p.slug==='american-example')).toBe(true);
 expect(inCatalog.products.some(p=>p.slug==='american-example')).toBe(false);
 expect(usAgain).toBe(a);
 expect(searchPublishedProducts(db,'American',8,s=>s,true,'','IN')).toEqual([]);
 expect(searchPublishedProducts(db,'American',8,s=>s,true,'','US').map(p=>p.slug)).toContain('american-example');
 (db as unknown as Database.Database).close();invalidateSearchIndex();
});
