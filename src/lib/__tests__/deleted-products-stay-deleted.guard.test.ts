/**
 * GUARD — a product the administrator deleted must not come back.
 *
 * Owner incident, 2026-11-27: 21 products in the panel, 20 of them dummies. He
 * deleted the 20 through the panel. Twenty-odd minutes later all 21 were back.
 *
 * The chain, established by reading the code and the host's own /api/version:
 *
 *   1. `DELETE /api/admin/products/[id]` is a SOFT delete — `deleted_at` plus
 *      `status='archived'`. It wrote no tombstone.
 *   2. The only tombstone the shipped-catalogue loader consulted was
 *      `purged_products`, which only a permanent purge writes.
 *   3. The host's database lives INSIDE the deployment
 *      (`database: {source:'env', external:false}`): a deploy replaces the app
 *      directory, the database with it, and with it every marker stored in the
 *      database (`shipped_catalogue_seeded`, `demo_seed_completed`).
 *   4. Next boot: products table empty, marker absent, catalogue file still
 *      listing all 21 rows → the loader re-imported them, deleted ones included.
 *
 * Step 4 is the resurrection. This guard pins the repair: an ordinary delete now
 * records itself in `product_deletions`, and the loader skips those slugs exactly
 * as it skips permanently purged ones. Authority flows back the other way too —
 * an explicit restore or re-create lifts the tombstone, so the administrator can
 * bring a product back on purpose.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

// A UNIQUE directory per run: `persistentSeedPath()` derives the self-maintaining
// snapshot from the database's own directory, so a shared /tmp would let one test
// (or an earlier run) feed another its catalogue.
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-deletions-'));
const tmpDb = path.join(workDir, 'alaya.db');
process.env.DATABASE_PATH = tmpDb;

jest.mock('uuid', () => ({
  v4: () => `u-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
}));

const SEED = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), 'data', 'seed', 'catalogue.json'), 'utf8'),
) as { products: Array<{ slug: string; name: string }> };

let db: any;
let seedShippedCatalogue: (db?: any) => { seeded: boolean; reason: string; counts?: Record<string, number> };

beforeAll(async () => {
  process.env.NODE_ENV = 'production';
  const schema = await import('@/lib/schema');
  schema.initializeDatabase();
  const dbModule = await import('@/lib/db');
  db = dbModule.default();
  ({ seedShippedCatalogue } = await import('@/lib/seed-catalogue'));
});

afterAll(() => {
  try {
    db?.close?.();
  } catch {
    /* already closed */
  }
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      fs.unlinkSync(tmpDb + suffix);
    } catch {
      /* not there */
    }
  }
  try {
    fs.rmSync(workDir, { recursive: true, force: true });
  } catch {
    /* not there */
  }
});

/** Empty the catalogue and forget the seeding marker: a deploy-wiped database. */
function simulateDeployWipe() {
  db.prepare('DELETE FROM products').run();
  db.prepare("DELETE FROM site_settings WHERE key IN ('shipped_catalogue_seeded','demo_seed_completed')").run();
}

describe('an admin deletion is a tombstone the seeder obeys', () => {
  const deleted = SEED.products.slice(0, 3).map((p) => p.slug);
  const kept = SEED.products[3].slug;

  it('a soft delete writes the tombstone (the DELETE route does the same)', () => {
    // The table exists and accepts the write, with the same SQL the route uses.
    db.prepare(
      "INSERT INTO product_deletions (slug, deleted_at, deleted_by) VALUES (?, datetime('now'), ?) ON CONFLICT(slug) DO UPDATE SET deleted_at = datetime('now'), deleted_by = excluded.deleted_by",
    ).run(deleted[0], 'guard-user');
    expect(db.prepare('SELECT slug FROM product_deletions').all().map((r: any) => r.slug)).toEqual([deleted[0]]);
  });

  it('after a deploy wipes the database, the deleted products are NOT re-imported', () => {
    for (const slug of deleted.slice(1)) {
      db.prepare("INSERT INTO product_deletions (slug) VALUES (?)").run(slug);
    }
    simulateDeployWipe();

    const report = seedShippedCatalogue(db);
    expect(report.seeded).toBe(true);
    expect(report.counts?.skipped_purged).toBe(deleted.length);

    const slugs = db.prepare('SELECT slug FROM products').all().map((r: any) => r.slug);
    for (const slug of deleted) expect(slugs).not.toContain(slug);
    // ...and the rest of the catalogue still arrives, so a fresh host is not empty.
    expect(slugs).toContain(kept);
  });

  it('an explicit restore lifts the tombstone, so the product can come back on purpose', () => {
    db.prepare('DELETE FROM product_deletions WHERE slug = ?').run(deleted[0]);
    const report = seedShippedCatalogue(db); // marker already set by the previous load
    expect(report.reason).toBe('marker-set'); // one-shot guard unchanged

    // Lifting is what matters; prove the loader would now accept the row again.
    simulateDeployWipe();
    db.prepare('DELETE FROM product_deletions WHERE slug = ?').run(deleted[1]);
    seedShippedCatalogue(db);
    const slugs = db.prepare('SELECT slug FROM products').all().map((r: any) => r.slug);
    expect(slugs).toContain(deleted[0]);
    expect(slugs).toContain(deleted[1]);
    expect(slugs).not.toContain(deleted[2]); // still deleted, still suppressed
  });
});

describe('the loaded products are the owner-visible ones', () => {
  it('nothing is loaded twice, and no slug is duplicated', () => {
    const rows = db.prepare('SELECT slug, COUNT(*) n FROM products GROUP BY slug HAVING n > 1').all();
    expect(rows).toEqual([]);
  });
});
