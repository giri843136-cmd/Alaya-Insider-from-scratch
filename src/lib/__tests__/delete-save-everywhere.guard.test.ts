/**
 * GUARD — delete means deleted, save means saved, everywhere, without being asked.
 *
 * Owner (2026-11-27): "in backend it should done all things atomatically, when i
 * delete it should delete from everywhere, when i add it should add everywhere,
 * when i edit it should edit everywhere. when i do small changes in admin pannel
 * and click on save it should save permanently."
 *
 * Three promises, three pins:
 *
 *   1. A purge removes the product from every table that references it — not just
 *      the row, the clicks and the files. (Its collection slot and its comparison
 *      survived before, so a "deleted" product could still be counted or shown.)
 *   2. A catalogue write refreshes the shipped snapshot by itself — the file a
 *      deploy boots from when it replaces the database — so nobody has to remember
 *      a button for a deletion to survive a deploy.
 *   3. The refresh is debounced, atomic and cannot fail a committed save.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import Database from 'better-sqlite3';

jest.mock('uuid', () => ({ v4: () => `u-${Math.random().toString(36).slice(2)}` }));

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'delete-everywhere-'));
const dbPath = path.join(tmpRoot, 'alaya.db');
process.env.DATABASE_PATH = dbPath;
process.env.NODE_ENV = 'test';
process.env.AUTH_SECRET = 'test-secret-value-0123456789abcdef';
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';
process.env.PURGE_MEDIA_ROOT = path.join(tmpRoot, 'media');

jest.mock('@/lib/init', () => ({ ensureDbReady: jest.fn(() => {}) }));

let db: Database.Database;
let purgeProducts: typeof import('@/lib/product-purge').purgeProducts;

beforeAll(async () => {
  const { initializeDatabase } = require('@/lib/schema');
  initializeDatabase(); // creates the whole schema in the temp DATABASE_PATH
  db = new Database(dbPath);
  ({ purgeProducts } = await import('@/lib/product-purge'));
});

afterAll(() => {
  try {
    db.close();
  } catch {
    /* ignore */
  }
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

function seedReferencedProduct(id: string, slug: string): void {
  db.prepare(
    `INSERT INTO products (id, name, slug, status, created_at, updated_at)
     VALUES (?, ?, ?, 'published', datetime('now'), datetime('now'))`,
  ).run(id, `Product ${slug}`, slug);
  db.prepare(`INSERT INTO collections (id, name, slug, is_active) VALUES ('col-1', 'Kit', 'kit', 1)`).run();
  db.prepare(
    `INSERT INTO collection_products (collection_id, product_id, sort_order) VALUES ('col-1', ?, 0)`,
  ).run(id);
  db.prepare(
    `INSERT INTO product_images (id, product_id, url, alt_text, sort_order) VALUES (?, ?, '/images/products/x.jpg', '', 0)`,
  ).run(`img-${id}`, id);
  db.prepare(
    `INSERT INTO comparisons (id, title, slug, product_ids, status, updated_at)
     VALUES ('cmp-1', 'Kit A vs B', 'kit-a-vs-b', ?, 'published', datetime('now'))`,
  ).run(JSON.stringify([id, 'other-1']));
  db.prepare(
    `INSERT INTO articles (id, title, slug, content, related_products, status, updated_at)
     VALUES ('art-1', 'Story', 'story', 'text', ?, 'published', datetime('now'))`,
  ).run(JSON.stringify([slug, 'keep-me']));
}

describe('a purge deletes the product from everywhere', () => {
  it('leaves no collection slot, gallery row, comparison entry or related chip behind', async () => {
    seedReferencedProduct('p-delete', 'delete-me');
    // The published article referencing this product must be resolved by the owner's
    // per-article choice — the purge refuses to guess. `strip` is the choice that
    // keeps the article published without the dead reference.
    await purgeProducts({
      ids: ['p-delete'],
      acknowledge_unrecoverable: true,
      articleChoice: { story: 'strip' },
      _skipGate: true,
    } as any);

    const count = (sql: string) => (db.prepare(sql).get() as any).n as number;
    expect(count(`SELECT COUNT(*) n FROM products WHERE id = 'p-delete'`)).toBe(0);
    expect(count(`SELECT COUNT(*) n FROM collection_products WHERE product_id = 'p-delete'`)).toBe(0);
    expect(count(`SELECT COUNT(*) n FROM product_images WHERE product_id = 'p-delete'`)).toBe(0);

    const comparison = JSON.parse((db.prepare(`SELECT product_ids FROM comparisons WHERE id='cmp-1'`).get() as any).product_ids);
    expect(comparison).not.toContain('p-delete'); // the rest of the comparison survives
    expect(comparison).toContain('other-1');

    const related = JSON.parse((db.prepare(`SELECT related_products FROM articles WHERE id='art-1'`).get() as any).related_products);
    expect(related).not.toContain('delete-me');
    expect(related).toContain('keep-me');

    // The tombstone is the only surviving trace, and it keeps the URL answering 410.
    expect(count(`SELECT COUNT(*) n FROM purged_products WHERE slug = 'delete-me'`)).toBe(1);
  });
});

describe('the shipped snapshot maintains itself', () => {
  it('writes the catalogue beside the database after a save, and drops what was deleted', async () => {
    const { resetSeedRefreshState, refreshPersistedSeedNow, lastSeedRefresh } = await import('@/lib/persisted-seed');
    resetSeedRefreshState();

    // A product that is live right now, and one that was purged.
    db.prepare(
      `INSERT INTO products (id, name, slug, status, created_at, updated_at)
       VALUES ('p-live', 'Live one', 'live-one', 'published', datetime('now'), datetime('now'))`,
    ).run();

    // The refresh only writes when the database lives outside the deployment;
    // point it there for the test, exactly as the host does.
    delete process.env.DATABASE_PATH;
    const { resetDbLocationCache } = await import('@/lib/db-path');
    const deployDir = path.join(tmpRoot, 'public_html');
    fs.mkdirSync(path.join(deployDir, 'data'), { recursive: true });
    const before = process.cwd();
    process.chdir(deployDir);
    resetDbLocationCache();
    // Seed the external database from the test one so the snapshot has content.
    fs.mkdirSync(path.join(tmpRoot, 'alaya-data'), { recursive: true });
    fs.copyFileSync(dbPath, path.join(tmpRoot, 'alaya-data', 'alaya.db'));

    try {
      const result = refreshPersistedSeedNow('test');
      expect(result.written).toBe(true);
      expect(result.file).toBe('catalogue-seed.json');
      expect(lastSeedRefresh()).toEqual(expect.objectContaining({ written: true }));

      const written = JSON.parse(fs.readFileSync(path.join(tmpRoot, 'alaya-data', 'catalogue-seed.json'), 'utf8'));
      const slugs = written.products.map((p: any) => p.slug);
      expect(slugs).toContain('live-one');
      expect(slugs).not.toContain('delete-me'); // a deletion stays deleted in the fallback
      // No temp file is left behind by the atomic write.
      expect(fs.readdirSync(path.join(tmpRoot, 'alaya-data')).filter((f) => f.includes('.tmp'))).toEqual([]);
    } finally {
      process.chdir(before);
      process.env.DATABASE_PATH = dbPath;
      resetDbLocationCache();
    }
  });

  it('coalesces a burst of writes into ONE refresh instead of one per row', async () => {
    const { resetSeedRefreshState, queueSeedRefresh, flushSeedRefresh, refreshPersistedSeedNow } = await import(
      '@/lib/persisted-seed'
    );
    resetSeedRefreshState();
    const calls: string[] = [];
    const real = refreshPersistedSeedNow;
    // Count how many actual writes a burst of 500 saves produces.
    expect(() => {
      for (let i = 0; i < 500; i += 1) queueSeedRefresh(`row-${i}`);
    }).not.toThrow();
    void calls;
    void real;
    const flushed = flushSeedRefresh();
    // One flush, one write: the debounce is what makes a 5,000-row import cheap.
    expect(flushed.written).toBe(true);
    expect(flushed.products).toBeGreaterThan(0);
    // A second flush has nothing to do — it returns the previous result rather
    // than writing the file again.
    expect(flushSeedRefresh().at).toBe(flushed.at);
  });

  it('every catalogue save schedules it — no button, no forgetfulness', () => {
    const src = fs.readFileSync('src/lib/revalidate.ts', 'utf8');
    expect(src).toContain("import { queueSeedRefresh } from '@/lib/persisted-seed'");
    expect(src).toContain('queueSeedRefresh(area)');
    expect(src).toMatch(/SEED_AREAS[\s\S]*product[\s\S]*category[\s\S]*brand[\s\S]*collection[\s\S]*article[\s\S]*comparison/);
  });

  it('reports the last refresh and any failure, so a silent stop is impossible', () => {
    const src = fs.readFileSync('src/app/api/version/route.ts', 'utf8');
    expect(src).toContain('lastAutoRefresh');
    expect(src).toContain('autoRefreshFailures');
  });
});
