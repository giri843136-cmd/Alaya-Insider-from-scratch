import Database from 'better-sqlite3';
import { classifyProduct, ensureCategory } from '../product-classifier';

function fixture() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE categories(id TEXT PRIMARY KEY,name TEXT NOT NULL,slug TEXT NOT NULL UNIQUE,description TEXT DEFAULT '',image TEXT DEFAULT '',parent_id TEXT,sort_order INTEGER DEFAULT 0,is_featured INTEGER DEFAULT 0,seo_title TEXT DEFAULT '',seo_description TEXT DEFAULT '',show_in_nav INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL DEFAULT (datetime('now')),updated_at TEXT NOT NULL DEFAULT (datetime('now')));`);
  db.exec(`INSERT INTO categories(id,name,slug,parent_id) VALUES('f1','Fashion','fashion',NULL),('e1','Electronics','electronics',NULL),('b1','Beauty','beauty',NULL);`);
  return db;
}

test('classifies a title with no category and creates the leaf', () => {
  const db = fixture();
  const r = classifyProduct(db, { name: 'Women Red Floral Dress' });
  expect(r.categoryId).toBe('f1');
  expect(r.subcategoryId).toBeTruthy();
  expect(r.confidence).toBeGreaterThanOrEqual(0.8);
  expect(r.tags).toContain('role:dress');
  expect(r.tags).toContain('shade:red');
});

test('learned map wins on the second import of the same supplier category', () => {
  const db = fixture();
  const first = classifyProduct(db, { name: 'Something Odd', supplier_category: 'Supplier / Mystery Wear' });
  expect(first.source).toBe('supplier');
  const second = classifyProduct(db, { name: 'Another Thing', supplier_category: 'Supplier / Mystery Wear' });
  expect(second.source).toBe('learned');
  expect(second.categoryId).toBe(first.categoryId);
});

test('ensureCategory is idempotent', () => {
  const db = fixture();
  expect(ensureCategory(db, 'Dresses', 'f1')).toBe(ensureCategory(db, 'Dresses', 'f1'));
});
