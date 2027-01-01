import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildCatalogueSnapshot, writeCatalogueSnapshotAtomic } from '../catalogue-snapshot';

function fixture() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE categories(id TEXT,slug TEXT);
    CREATE TABLE brands(id TEXT,slug TEXT,name TEXT);
    CREATE TABLE products(id TEXT,slug TEXT,brand_id TEXT,category_id TEXT,subcategory_id TEXT,status TEXT,deleted_at TEXT,full_description TEXT);
    CREATE TABLE collections(id TEXT,slug TEXT);
    CREATE TABLE collection_products(collection_id TEXT,product_id TEXT);
    CREATE TABLE article_categories(id TEXT,slug TEXT);
    CREATE TABLE articles(id TEXT,slug TEXT,category_id TEXT,author_id TEXT,deleted_at TEXT);
    CREATE TABLE comparisons(id TEXT,slug TEXT,product_ids TEXT);
    CREATE TABLE affiliate_links(id TEXT,product_id TEXT,url TEXT);
    INSERT INTO categories VALUES ('cat','category');
    INSERT INTO brands VALUES ('brand','brand','Brand');
    INSERT INTO products VALUES ('p1','first','brand','cat',NULL,'published',NULL,'first copy'),('p2','second','brand','cat',NULL,'draft',NULL,'second copy'),('p3','removed','brand','cat',NULL,'published','2027-01-01','removed copy');
    INSERT INTO collections VALUES ('c','collection');
    INSERT INTO collection_products VALUES ('c','p1'),('c','p3');
    INSERT INTO article_categories VALUES ('ac','news');
    INSERT INTO articles VALUES ('a','article','ac','author',NULL);
    INSERT INTO comparisons VALUES ('cmp','comparison','["p2","p3","p1"]');
    INSERT INTO affiliate_links VALUES ('al','p1','https://example.invalid/product');`);
  return db;
}

test('streamed seed equals the export contract and preserves draft, deletion and slug relations', () => {
  const db = fixture();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-streamed-seed-'));
  const target = path.join(dir, 'catalogue.json');
  try {
    const expected = buildCatalogueSnapshot(db);
    expect(writeCatalogueSnapshotAtomic(db, target)).toBe(2);
    const actual = JSON.parse(fs.readFileSync(target, 'utf8'));
    expect({...actual, generated_at:expected.generated_at}).toEqual(expected);
    expect(actual.products.map((p: {status:string}) => p.status)).toEqual(['published','draft']);
    expect(actual.comparisons[0].product_slugs).toEqual(['second','first']);
    expect(actual.collection_products).toEqual([{collection_slug:'collection',product_slug:'first'}]);
    expect(actual.affiliate_links[0].product_slug).toBe('first');
    expect(fs.readdirSync(dir)).toEqual(['catalogue.json']);
  } finally { db.close(); fs.rmSync(dir,{recursive:true,force:true}); }
});

test('never uses wide-row all() for streaming and retains prior seed on mid-stream failure', () => {
  const db = fixture();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-streamed-seed-fail-'));
  const target = path.join(dir, 'catalogue.json');
  fs.writeFileSync(target, 'previous verified seed');
  let yielded = 0;
  const wrapped = {
    prepare(sql: string) {
      const stmt = db.prepare(sql);
      if (!sql.startsWith('SELECT * FROM products')) return stmt;
      return {
        all: () => { throw Error('unexpected full wide-row allocation'); },
        *iterate() { for (const row of stmt.iterate()) { if (yielded++ === 1) throw Error('simulated read failure'); yield row; } },
      };
    },
    transaction: db.transaction.bind(db),
  } as unknown as Database.Database;
  try {
    expect(() => writeCatalogueSnapshotAtomic(wrapped, target)).toThrow('simulated read failure');
    expect(yielded).toBe(2);
    expect(fs.readFileSync(target,'utf8')).toBe('previous verified seed');
    expect(fs.readdirSync(dir)).toEqual(['catalogue.json']);
  } finally { db.close(); fs.rmSync(dir,{recursive:true,force:true}); }
});
