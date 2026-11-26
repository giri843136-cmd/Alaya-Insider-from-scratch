/**
 * GUARD — "an admin edit must reach every device, at once."
 *
 * Owner report (2026-11-26): "details are not sinking each other. some times
 * product is vesibling some times its not vesibling on other devices … what
 * ever the changes i will make on admin pannel it as to sink all over at once
 * it should not change."
 *
 * Two unrelated faults produce that sentence, and they need opposite repairs:
 *
 *   DELIVERY — a shared cache still holding the pre-edit HTML. Fixed in
 *              middleware (private, no-cache + CDN-Cache-Control/Surrogate no-store)
 *              and in src/lib/revalidate.ts (purge on write).
 *   STORAGE  — two servers, two SQLite files. No cache setting can ever fix
 *              this, so it has to be *visible*: contentSnapshot() hashes the
 *              catalogue as the answering server sees it, and /api/version
 *              reports it. Same fingerprint on two devices → one store.
 *
 * This suite pins the fingerprint's behaviour: it moves when an operator-visible
 * value moves, and it does not move when nothing changed.
 */
import Database from 'better-sqlite3';
import { contentSnapshot } from '@/lib/content-revision';

function freshDb() {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE products (
      id TEXT PRIMARY KEY, slug TEXT, name TEXT, current_price REAL, status TEXT,
      category_id TEXT, brand_id TEXT, updated_at TEXT, deleted_at TEXT
    );
    CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT, slug TEXT, updated_at TEXT);
    CREATE TABLE brands (id TEXT PRIMARY KEY, name TEXT, slug TEXT, updated_at TEXT);
  `);
  db.prepare(`INSERT INTO categories VALUES ('c1','Charging','charging','2026-11-20T10:00:00.000Z')`).run();
  db.prepare(`INSERT INTO brands VALUES ('b1','KENHAO','kenhao','2026-11-20T10:00:00.000Z')`).run();
  db.prepare(`INSERT INTO products VALUES ('p1','charger','67W Charger',29.99,'published','c1','b1','2026-11-20T10:00:00.000Z',NULL)`).run();
  db.prepare(`INSERT INTO products VALUES ('p2','cable','USB-C Cable',9.99,'draft','c1','b1','2026-11-20T10:00:00.000Z',NULL)`).run();
  return db;
}

describe('content revision fingerprint', () => {
  it('is stable for an unchanged catalogue', () => {
    const db = freshDb();
    expect(contentSnapshot(db).fingerprint).toBe(contentSnapshot(db).fingerprint);
  });

  it('counts products, published products, categories and brands', () => {
    const s = contentSnapshot(freshDb());
    expect(s).toMatchObject({ products: 2, published: 1, categories: 1, brands: 1 });
  });

  it('moves when a price changes — the classic "is my edit live?" question', () => {
    const db = freshDb();
    const before = contentSnapshot(db).fingerprint;
    db.prepare(`UPDATE products SET current_price = 24.99 WHERE id='p1'`).run();
    expect(contentSnapshot(db).fingerprint).not.toBe(before);
  });

  it('moves when a product is published or unpublished', () => {
    const db = freshDb();
    const before = contentSnapshot(db).fingerprint;
    db.prepare(`UPDATE products SET status='published' WHERE id='p2'`).run();
    const after = contentSnapshot(db);
    expect(after.fingerprint).not.toBe(before);
    expect(after.published).toBe(2);
  });

  it('moves when a product is created, renamed, or deleted', () => {
    const db = freshDb();
    let prev = contentSnapshot(db).fingerprint;
    db.prepare(`INSERT INTO products VALUES ('p3','case','Case',4.99,'draft','c1','b1','2026-11-21T00:00:00.000Z',NULL)`).run();
    let now = contentSnapshot(db).fingerprint;
    expect(now).not.toBe(prev);
    prev = now;

    db.prepare(`UPDATE products SET name='USB-C Cable 1m' WHERE id='p2'`).run();
    now = contentSnapshot(db).fingerprint;
    expect(now).not.toBe(prev);
    prev = now;

    db.prepare(`UPDATE products SET deleted_at='2026-11-22T00:00:00.000Z' WHERE id='p3'`).run();
    now = contentSnapshot(db).fingerprint;
    expect(now).not.toBe(prev);
    expect(contentSnapshot(db).products).toBe(2); // soft-deleted is not in the catalogue
  });

  it('moves when a category or brand is renamed (the nav is affected too)', () => {
    const db = freshDb();
    let prev = contentSnapshot(db).fingerprint;
    db.prepare(`UPDATE categories SET name='Chargers & Cables' WHERE id='c1'`).run();
    expect(contentSnapshot(db).fingerprint).not.toBe(prev);
    prev = contentSnapshot(db).fingerprint;
    db.prepare(`UPDATE brands SET name='KENHAO Official' WHERE id='b1'`).run();
    expect(contentSnapshot(db).fingerprint).not.toBe(prev);
  });

  it('does NOT move for a no-op re-save of identical values', () => {
    const db = freshDb();
    const before = contentSnapshot(db).fingerprint;
    db.prepare(`UPDATE products SET name='67W Charger' WHERE id='p1'`).run();
    expect(contentSnapshot(db).fingerprint).toBe(before);
  });

  it('reports the newest write across the editable tables', () => {
    const db = freshDb();
    expect(contentSnapshot(db).latestWrite).toBe('2026-11-20T10:00:00.000Z');
    db.prepare(`UPDATE products SET name='x', updated_at='2026-11-25T09:00:00.000Z' WHERE id='p1'`).run();
    expect(contentSnapshot(db).latestWrite).toBe('2026-11-25T09:00:00.000Z');
  });

  it('is 12 hex chars — short enough to read down a phone line', () => {
    expect(contentSnapshot(freshDb()).fingerprint).toMatch(/^[0-9a-f]{12}$/);
  });
});
