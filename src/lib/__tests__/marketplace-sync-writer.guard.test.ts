/**
 * MARKETPLACE SYNC — the writer against a real database.
 *
 * The pure planner is tested in marketplace-sync.guard.test.ts. This file proves
 * the two things only a database can prove:
 *
 *   1. `status` is untouched by a sync. Publication is the owner's decision
 *      (docs/CURATION-AND-LINK-POLICY), and an automated price feed that flips a
 *      draft to published — or a published row to draft when it sells out —
 *      would make that decision on the owner's behalf. The owner's instruction
 *      was "out of stock should show out of stock", NOT "hide it".
 *   2. The ledger remembers what it replaced, so "was ₹1,190, now ₹833" is a
 *      recorded fact rather than something the promotion code reconstructed.
 */
import Database from 'better-sqlite3';

const tmpDbPath = require('os').tmpdir() + `/alaya-market-sync-${Date.now()}.db`;
process.env.DATABASE_PATH = tmpDbPath;
process.env.NODE_ENV = 'test';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));

import getDb from '@/lib/db';
import { initializeDatabase } from '@/lib/schema';
import { reconcileFeed, promotableDrops } from '@/lib/marketplace-sync/writer';

function seed() {
  const db = getDb();
  db.prepare(`INSERT INTO products (id, name, slug, status, current_price, availability, sync_source, sku)
              VALUES ('p1','Printed Kurti','kurti','published',1190,'in_stock','ajio','AJ1')`).run();
  db.prepare(`INSERT INTO products (id, name, slug, status, current_price, availability, sync_source, sku)
              VALUES ('p2','Draft Dress','dress','draft',2499,'','ajio','AJ2')`).run();
  db.prepare(`INSERT INTO products (id, name, slug, status, current_price, availability, sync_source, sku)
              VALUES ('p3','Silk Saree','saree','published',4999,'in_stock','ajio','AJ3')`).run();
}

function statusOf(id: string): string {
  return (getDb().prepare('SELECT status FROM products WHERE id = ?').get(id) as { status: string }).status;
}

beforeAll(() => {
  initializeDatabase();
  // The writer matches on `sku` for Ajio (the campaign feed's id column), so the
  // seed puts the campaign ids there and the test exercises the real join.
  seed();
});

afterAll(() => {
  try { getDb().close(); } catch { /* already closed */ }
  try { require('fs').unlinkSync(tmpDbPath); } catch { /* best effort */ }
});

describe('a sync run never publishes', () => {
  it('updates price and availability on published rows', () => {
    const report = reconcileFeed(
      [{ sku: 'AJ1', sale_price: '833', availability: 'in stock' }],
      { source: 'ajio', idColumn: 'sku' },
    );
    expect(report.priceDown).toBe(1);

    const p1 = getDb().prepare('SELECT current_price, previous_price, availability FROM products WHERE id = ?').get('p1') as any;
    expect(p1.current_price).toBe(833);
    expect(p1.previous_price).toBe(1190);
    expect(p1.availability).toBe('in_stock');
  });

  it('marks a sold-out published product out of stock and keeps it published', () => {
    const report = reconcileFeed(
      [{ sku: 'AJ3', sale_price: '4999', availability: 'out of stock' }],
      { source: 'ajio', idColumn: 'sku' },
    );
    expect(report.outOfStock).toBe(1);
    expect(statusOf('p3')).toBe('published'); // the point of the test
    expect((getDb().prepare('SELECT availability FROM products WHERE id = ?').get('p3') as any).availability)
      .toBe('out_of_stock');
  });

  it('leaves a DRAFT a draft even when the feed has it in stock at a lower price', () => {
    reconcileFeed([{ sku: 'AJ2', sale_price: '999', availability: 'in stock' }], { source: 'ajio', idColumn: 'sku' });
    expect(statusOf('p2')).toBe('draft');
  });
});

describe('the ledger', () => {
  it('records what it replaced, so a drop is provable', () => {
    const m = getDb().prepare('SELECT previous_price, last_price, last_result FROM product_market_sync WHERE product_id = ?').get('p1') as any;
    expect(m).toMatchObject({ previous_price: 1190, last_price: 833, last_result: 'ok' });
  });

  it('lists only real, recent, in-stock drops for promotion', () => {
    const drops = promotableDrops(getDb(), 'ajio', 15, 14);
    expect(drops.map((d) => d.slug)).toContain('kurti');
    // The sold-out saree is not a promotion candidate even though its price is
    // recorded — sending readers to an empty shelf is worse than silence.
    expect(drops.map((d) => d.slug)).not.toContain('saree');
  });

  it('refreshes the price as-of date on an exact same-price check without inventing a promotion', () => {
    const db=getDb();
    const before=db.prepare('SELECT current_price,previous_price FROM products WHERE id=?').get('p1');
    const ledgerBefore=db.prepare('SELECT changed_at FROM product_market_sync WHERE product_id=?').get('p1');
    const now=()=>new Date('2026-12-31T10:00:00.000Z');
    const old=db.prepare('SELECT price_updated_at FROM products WHERE id=?').get('p1');
    expect(reconcileFeed([{sku:'AJ1',sale_price:'833',availability:'in stock'}],{source:'ajio',now,dryRun:true}).unchanged).toBe(1);
    expect(db.prepare('SELECT price_updated_at FROM products WHERE id=?').get('p1')).toEqual(old);
    const result=reconcileFeed([{sku:'AJ1',sale_price:'833',availability:'in stock'}],{source:'ajio',now});
    expect(result).toMatchObject({priceDown:0,priceUp:0,unchanged:1});
    expect(db.prepare('SELECT current_price,previous_price FROM products WHERE id=?').get('p1')).toEqual(before);
    expect(db.prepare('SELECT price_updated_at FROM products WHERE id=?').get('p1')).toEqual({price_updated_at:now().toISOString()});
    expect(db.prepare('SELECT changed_at FROM product_market_sync WHERE product_id=?').get('p1')).toEqual(ledgerBefore);
  });

  it('uses an explicit verified supplier currency, not an unrelated display default', () => {
    const db=getDb();
    db.prepare("UPDATE products SET currency='USD' WHERE id='p1'").run();
    reconcileFeed([{sku:'AJ1',sale_price:'833',availability:'in stock',currency:'INR'}],{source:'ajio',dryRun:true});
    expect(db.prepare('SELECT currency FROM products WHERE id=?').get('p1')).toEqual({currency:'USD'});
    reconcileFeed([{sku:'AJ1',sale_price:'833',availability:'in stock',currency:'INR'}],{source:'ajio'});
    expect(db.prepare('SELECT current_price,currency FROM products WHERE id=?').get('p1')).toEqual({current_price:833,currency:'INR'});
    reconcileFeed([{sku:'AJ1',sale_price:'833',availability:'in stock'}],{source:'ajio'});
    expect(db.prepare('SELECT currency FROM products WHERE id=?').get('p1')).toEqual({currency:'INR'});
  });
});

describe('a run with nothing to go on changes nothing', () => {
  it('does not zero a price when the feed omits the product', () => {
    const before = getDb().prepare('SELECT current_price, availability FROM products WHERE id = ?').get('p1') as any;
    reconcileFeed([{ sku: 'SOMEONE-ELSE', sale_price: '1' }], { source: 'ajio', idColumn: 'sku' });
    const after = getDb().prepare('SELECT current_price, availability FROM products WHERE id = ?').get('p1') as any;
    expect(after).toEqual(before);
  });

  it('does not treat a blank price as free', () => {
    reconcileFeed([{ sku: 'AJ1', sale_price: '', availability: 'in stock' }], { source: 'ajio', idColumn: 'sku' });
    const p1 = getDb().prepare('SELECT current_price FROM products WHERE id = ?').get('p1') as any;
    expect(p1.current_price).toBe(833);
  });

  it('dry run writes nothing at all', () => {
    const before = getDb().prepare('SELECT current_price FROM products WHERE id = ?').get('p1') as any;
    const report = reconcileFeed([{ sku: 'AJ1', sale_price: '100', availability: 'in stock' }],
      { source: 'ajio', idColumn: 'sku', dryRun: true });
    expect(report.priceDown).toBe(1);          // the report is still truthful
    const after = getDb().prepare('SELECT current_price FROM products WHERE id = ?').get('p1') as any;
    expect(after).toEqual(before);             // …but nothing was written
  });
});

describe('a product moved to another shop', () => {
  const shop = (store: string) => `https://track.vcommission.com/click?campaign_id=1&pub_id=1&url=${encodeURIComponent(`https://www.${store}/x`)}`;
  it('keeps its price, while one still sold by the feed store is updated', () => {
    const add = getDb().prepare(`INSERT INTO products (id, name, slug, status, current_price, availability, sync_source, sku, india_affiliate_url)
      VALUES (?, ?, ?, 'published', 4399, 'in_stock', 'tatacliq', ?, ?)`);
    add.run('m1', 'Moved Air Fryer', 'moved-air-fryer', 'MP1', shop('wonderchef.com'));
    add.run('m2', 'Tata Air Fryer', 'tata-air-fryer', 'MP2', shop('tatacliq.com'));
    reconcileFeed(
      [{ sku: 'MP1', sale_price: '4100', availability: 'in stock' }, { sku: 'MP2', sale_price: '4100', availability: 'in stock' }],
      { source: 'tatacliq', idColumn: 'sku' },
    );
    const price = (id: string) => (getDb().prepare('SELECT current_price FROM products WHERE id = ?').get(id) as { current_price: number }).current_price;
    expect(price('m1')).toBe(4399);
    expect(price('m2')).toBe(4100);
  });
});
