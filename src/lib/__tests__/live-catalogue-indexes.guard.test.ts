/**
 * GUARD — storefront queries must use the partial "live" indexes.
 *
 * On 2027-01-02 a plain products(status) index was found to win over every
 * partial index, so each page read all 19,586 live rows to answer questions the
 * partial indexes answer directly. These tests read SQLite's own query plan, so
 * the index coming back fails here instead of slowing the live site.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-live-index-'));
process.env.DATABASE_PATH = path.join(dir, 'test.db');
process.env.AUTH_SECRET = 'test-secret-value-0123456789abcdef';
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';
jest.mock('uuid', () => ({ v4: () => `u-${Math.random().toString(36).slice(2)}` }));

import getDb from '@/lib/db';
import { initializeDatabase } from '@/lib/schema';

const LIVE = "status = 'published' AND deleted_at IS NULL";
const names = () => (getDb().prepare("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='products'").all() as { name: string }[]).map((r) => r.name);
const plan = (sql: string) => (getDb().prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as { detail: string }[]).map((r) => r.detail).join(' | ');

beforeAll(() => {
  initializeDatabase();
  const db = getDb();
  // The index set a database from before this change carries.
  db.exec(`
    DROP INDEX idx_products_active_facets;
    DROP INDEX idx_products_live_newest;
    CREATE INDEX idx_products_status ON products(status);
    CREATE INDEX idx_products_availability ON products(availability) WHERE deleted_at IS NULL;
    CREATE INDEX idx_products_live_created ON products(created_at, id) WHERE status = 'published' AND deleted_at IS NULL;
  `);
  db.prepare("INSERT INTO products (id, name, slug, status) VALUES ('p1','One','one','published')").run();
  initializeDatabase();
  initializeDatabase();
});

afterAll(() => {
  getDb().close();
  fs.rmSync(dir, { recursive: true, force: true });
});

it('upgrades an existing database, repeatedly, without touching rows', () => {
  expect(names()).not.toEqual(expect.arrayContaining(['idx_products_status']));
  expect(names()).not.toContain('idx_products_live_created');
  expect(names()).not.toContain('idx_products_availability');
  expect(names()).toContain('idx_products_active_facets');
  expect(getDb().prepare('SELECT COUNT(*) AS n FROM products').get()).toEqual({ n: 1 });
});

it.each([
  ['newest', `SELECT id FROM products WHERE ${LIVE} ORDER BY created_at DESC, id LIMIT 48`, 'idx_products_live_newest'],
  ['category list', `SELECT id FROM products WHERE (category_id = 'c' OR subcategory_id = 'c') AND ${LIVE} ORDER BY is_featured DESC, created_at DESC, id LIMIT 24`, null],
  ["editors' picks", `SELECT id FROM products WHERE is_editors_pick = 1 AND ${LIVE} ORDER BY created_at DESC, id LIMIT 12`, 'idx_products_live_editors'],
  ['most opened', `SELECT id FROM products WHERE click_count > 0 AND ${LIVE} ORDER BY click_count DESC, id LIMIT 12`, 'idx_products_live_clicked'],
  ['sitemap', `SELECT slug, updated_at FROM products WHERE ${LIVE} ORDER BY slug`, 'idx_products_live_slug'],
  ['live count', `SELECT COUNT(*) FROM products WHERE ${LIVE}`, null],
  ['live departments', `SELECT DISTINCT category_id FROM products WHERE ${LIVE}`, null],
])('%s is answered from an index', (_name, sql, index) => {
  const detail = plan(sql);
  expect(detail).toMatch(/USING (COVERING )?INDEX|MULTI-INDEX/);
  if (index) {
    expect(detail).toContain(index);
    expect(detail).not.toContain('TEMP B-TREE');
  }
});

it('limits the size the write-ahead log keeps', () => {
  expect(getDb().pragma('journal_size_limit', { simple: true })).toBe(67108864);
});
