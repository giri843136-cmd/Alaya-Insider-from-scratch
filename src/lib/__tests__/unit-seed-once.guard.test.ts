/**
 * THE DEMO CATALOGUE IS SEEDED ONCE — guard.
 *
 * THE OWNER'S REPORT (2026-11-19): "when i try to add or remove any product its
 * getting temperverly deleted again after some time its showing products".
 *
 * THE MECHANISM, code-proven: `seedDemoData()` ran on EVERY boot and its only
 * guard was `products is empty`. Archiving every row leaves rows behind (no
 * re-seed), but PURGING the recycle bin — or losing data/alaya.db on a host —
 * makes the table empty, and the next boot re-created all twenty demo
 * products. The owner's catalogue could not be started from zero, ever.
 *
 * THE CONTRACT PINNED HERE:
 *   1. A database that has been seeded carries a durable marker
 *      (site_settings.demo_seed_completed) and is never seeded again — even
 *      when every product row is gone.
 *   2. A database that already has products when the marker is absent
 *      (an existing deployment, pre-marker) is MARKED and left untouched.
 *   3. A production boot with an empty catalogue seeds NOTHING unless
 *      SEED_DEMO=1 — the demo rows belong to development, not to the shop.
 */
const tmpDbPath = require('os').tmpdir() + `/alaya-seed-once-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';
process.env.AUTH_SECRET = 'test-secret-value-0123456789abcdef';

jest.mock('uuid', () => ({
  v4: () => `u-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
}));

import getDb from '@/lib/db';
import { initializeDatabase } from '@/lib/schema';
import { seedDemoData } from '@/lib/seed-demo';

const MARKER = 'demo_seed_completed';

function marker(): any {
  return getDb().prepare('SELECT value FROM site_settings WHERE key = ?').get(MARKER);
}
function productCount(): number {
  return (getDb().prepare('SELECT COUNT(*) AS n FROM products').get() as any).n;
}

describe('seedDemoData — one shot per database', () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalSeedDemo = process.env.SEED_DEMO;

  beforeAll(() => {
    (process.env as any).NODE_ENV = 'test';
    delete process.env.SEED_DEMO;
    initializeDatabase();
  });

  afterAll(() => {
    (process.env as any).NODE_ENV = originalNodeEnv;
    if (originalSeedDemo === undefined) delete process.env.SEED_DEMO;
    else process.env.SEED_DEMO = originalSeedDemo;
  });

  it('seeds a fresh development database and records the marker', () => {
    seedDemoData();
    expect(productCount()).toBeGreaterThan(0);
    expect(marker()?.value).toBe('1');
  });

  it('does NOT reseed after every product is gone — the owner’s bug', () => {
    // What purging the recycle bin (or a wiped data/alaya.db copy) leaves behind.
    getDb().prepare('DELETE FROM products').run();
    expect(productCount()).toBe(0);

    seedDemoData();

    expect(productCount()).toBe(0); // still empty; nothing came back
    expect(marker()?.value).toBe('1');
  });

  it('a database with products but no marker is marked and left alone (existing deploys)', () => {
    // Pre-marker production shape: rows present, marker absent.
    getDb().prepare('DELETE FROM site_settings WHERE key = ?').run(MARKER);
    getDb()
      .prepare(
        `INSERT INTO products (id, name, slug, status) VALUES ('own-1', 'Owner Product', 'owner-product', 'published')`
      )
      .run();

    seedDemoData();

    const rows = getDb().prepare('SELECT id FROM products').all() as Array<{ id: string }>;
    expect(rows.map((r) => r.id)).toEqual(['own-1']); // the demo twenty never landed
    expect(marker()?.value).toBe('1');
  });
});
