import Database from 'better-sqlite3';
import { brandDescription, brandSummary, brandTitle } from '../brand-summary';

const db = new Database(':memory:');
beforeAll(() => {
  db.exec(`CREATE TABLE categories (id TEXT, name TEXT, slug TEXT);
    CREATE TABLE products (id TEXT, brand_id TEXT, category_id TEXT, status TEXT, deleted_at TEXT);
    INSERT INTO categories VALUES ('w','Watches','watches'),('h','Home','home');
    INSERT INTO products VALUES ('1','t','w','published',NULL),('2','t','w','published',NULL),('3','t','h','published',NULL),
      ('4','t','h','draft',NULL),('5','t','h','published','2026-01-01'),('6','t',NULL,'published',NULL);`);
});
afterAll(() => db.close());

it('counts live products only and never invents a department', () => {
  expect(brandSummary('t', db)).toEqual({ total: 4, departments: [{ name: 'Watches', slug: 'watches', count: 2 }, { name: 'Home', slug: 'home', count: 1 }] });
  expect(brandSummary('none', db)).toEqual({ total: 0, departments: [] });
});

it('builds factual text and keeps the owner’s description first', () => {
  const s = brandSummary('t', db);
  expect(brandTitle('Titan', s)).toBe('Titan: Watches — Alaya Insider');
  expect(brandTitle('A very long brand name that leaves no room at all', s)).toBe('A very long brand name that leaves no room at all — Alaya Insider');
  expect(brandDescription('Titan', '', s)).toMatch(/^Browse 4 Titan products in Watches and Home on Alaya Insider/);
  expect(brandDescription('Titan', 'Indian watches.', s)).toMatch(/^Indian watches\. Browse 4 /);
  const own = 'A long description written by the owner that already says everything a reader needs to know.';
  expect(brandDescription('Titan', own, s)).toBe(own);
  expect(brandDescription('New', null, { total: 0, departments: [] })).toBe('Curated New picks on Alaya Insider.');
});
