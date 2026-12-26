import Database from 'better-sqlite3';
import { reconcileAmazonAvailability } from '../marketplace-sync/amazon';
import getDb from '../db';
jest.mock('../db', () => ({ __esModule:true, default:jest.fn() }));

test('sync resolves India price-cache keys from live URL columns and ignores unrelated destinations', () => {
  const db = new Database(':memory:');
  (getDb as jest.Mock).mockReturnValue(db);
  try {
    db.exec(`
      CREATE TABLE products(id TEXT, slug TEXT, name TEXT, india_affiliate_url TEXT, affiliate_url TEXT, availability TEXT, deleted_at TEXT);
      CREATE TABLE amazon_price_cache(store TEXT, asin TEXT, ok INTEGER, payload TEXT, fetched_at TEXT);
      INSERT INTO products VALUES
        ('1','one','One','https://www.amazon.in/dp/B012345678',NULL,'',NULL),
        ('2','two','Two','','https://www.amazon.in/gp/product/B012345678','','yesterday'),
        ('3','three','Three','https://otheramazon.in/dp/B012345678',NULL,'',NULL),
        ('4','four','Four','','https://www.amazon.in/gp/product/B012345678','',NULL);
      INSERT INTO amazon_price_cache VALUES ('in','B012345678',1,'{"available":true,"price":100}',datetime('now'));
    `);
    const active = () => db.prepare("SELECT id FROM products WHERE availability='in_stock' ORDER BY id").pluck().all();
    expect(reconcileAmazonAvailability({dryRun:true})).toMatchObject({matched:2,errors:[]});
    expect(active()).toEqual([]);
    expect(reconcileAmazonAvailability()).toMatchObject({matched:2,errors:[]});
    expect(active()).toEqual(['1','4']);
  } finally { db.close(); }
});
