/**
 * UNIT AS-1 — VOCABULARY-LITE (CLASS T carrier, owner disposition 2026-10-10).
 *
 * The ruling retired UNIT X's 9 W-era atoms (W-16 canon, demoted-main routing,
 * luxury-beauty probes, three-tree truth) into a recorded fate table
 * (TASK-QUEUE.md "AS-1 GATE (report 4)"), naming THIS suite as the carrier of
 * the vocabulary law: the site's top-level vocabulary is now the AS-1 master
 * plan's 15 department labels — asserted verbatim, in plan order — plus the
 * boot-created fashion extension baby-little-ones (name + parent, never a
 * 16th main). Cause-first, no W-era shape asserted anywhere.
 */
import Database from 'better-sqlite3';
import os from 'os';
import fs from 'fs';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = os.tmpdir() + `/alaya-vocab-lite-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({
  v4: () => `vl-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
}));

const PARKED = '__parked-legacy__';

/** The owner's AS-1 vocabulary — 15 departments, plan (CSV) order, labels verbatim. */
const DEPT_VOCAB: Array<[string, string]> = [
  ['Electronics & Computing', 'electronics'],
  ['Appliances & Climate', 'home-appliances'],
  ['Fashion & Apparel', 'fashion'],
  ['Beauty & Personal Care', 'beauty'],
  ['Health & Wellness', 'health-wellness'],
  ['Home, Furniture & Kitchen', 'home-kitchen'],
  ['Toys & Games', 'toys-games'],
  ['Sports & Outdoors', 'sports-fitness-outdoors'],
  ['Automotive & Mobility', 'automotive-mobility'],
  ['Arts, Crafts & Sewing', 'arts-crafts-sewing'],
  ['Tools, Home Improvement & Industrial', 'tools-home-improvement-industrial'],
  ['Garden, Patio & Outdoor Living', 'lawn-garden'],
  ['Luggage & Travel', 'travel'],
  ['Collectibles, Art & Handmade', 'collectibles-art-handmade'],
  ['Party, Seasonal & Gifts', 'party-seasonal-gifts'],
];

afterAll(() => { try { fs.unlinkSync(tmpDbPath); } catch {} });

describe('VOCABULARY-LITE — the 15 department labels + baby-little-ones (CLASS T carrier for UNIT X)', () => {
  let db: Database.Database;

  beforeAll(async () => {
    const schema = await import('@/lib/schema');
    schema.initializeDatabase(); // the ONE boot chain (applyCategoryTaxonomy inside)
    // PROD-SHAPED CHAIN (named, AS-1 fixture precedent): the demo seed runs
    // the taxonomy pass, then the prod-shaped baby payload is planted — the
    // legacy 'baby' main + its 21 CSV children (the baby-fold's input) — and
    // one more taxonomy pass mints baby-little-ones exactly as prod's boot
    // does when the AS-1 reconciliation lands over an AP-1-era DB.
    (await import('@/lib/seed-demo')).seedDemoData();
    db = new Database(tmpDbPath);
    if (!(db.prepare("SELECT id FROM categories WHERE slug = 'baby'").get() as any)) {
      db.prepare("INSERT INTO categories (id, name, slug, parent_id, sort_order, is_featured, image, image_source) VALUES ('vl-baby', 'Baby', 'baby', NULL, 20, 0, '', '')").run();
    }
    const { FASHION_CHILDREN } = await import('@/lib/fashion-taxonomy');
    const plantChild = db.prepare(
      'INSERT INTO categories (id, name, slug, description, parent_id, image, image_source, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    );
    for (const c of FASHION_CHILDREN.filter((x) => x.parent === 'baby')) {
      if (!(db.prepare('SELECT id FROM categories WHERE slug = ?').get(c.slug) as any)) {
        const parentId = (db.prepare('SELECT id FROM categories WHERE slug = ?').get(c.parent) as any).id;
        plantChild.run(`vl-${c.slug}`, c.name, c.slug, '', parentId, '', '', c.sort);
      }
    }
    const { applyCategoryTaxonomy } = await import('@/lib/category-taxonomy');
    applyCategoryTaxonomy(db); // the fold pass: 21 children -> baby-little-ones
    db.close();
    db = new Database(tmpDbPath);
  });

  afterAll(() => { try { db.close(); } catch {} });

  test('the 15 department labels exist exactly, in plan order (parentless, anchor excluded)', () => {
    // OWNER-REQUESTED DEPARTMENT (2026-11-30): "Baby & Nursery" is parentless
    // and deliberate — the owner asked for it. This test polices the PLAN's 15
    // labels and the drift class (a 16th main minted by a reconcile), so it
    // reads the un-owned rows: owner_edited = 1 is the panel's own marker
    // (owner ruling 2026-11-29, "changes only in the admin panel").
    const rows = db
      .prepare(`SELECT name, slug FROM categories WHERE parent_id IS NULL AND slug != ? AND COALESCE(owner_edited, 0) = 0 ORDER BY sort_order`)
      .all(PARKED) as Array<{ name: string; slug: string }>;
    expect(rows.map((r) => [r.name, r.slug])).toEqual(DEPT_VOCAB);
  });

  test('every department label is non-empty and carries its own name on its rendered card (label law)', () => {
    for (const [name, slug] of DEPT_VOCAB) {
      const row = db.prepare('SELECT name FROM categories WHERE slug = ?').get(slug) as any;
      expect([slug, row?.name]).toEqual([slug, name]); // 'Fashion & Apparel' rides the AS-1 label law
    }
  });

  test('baby-little-ones: exact name, parented under fashion, never a 16th parentless main', () => {
    const row = db.prepare(`SELECT name, parent_id FROM categories WHERE slug = 'baby-little-ones'`).get() as any;
    expect(row).toBeTruthy();
    expect(row.name).toBe('Baby & Little Ones');
    const parent = db.prepare('SELECT slug FROM categories WHERE id = ?').get(row.parent_id) as any;
    expect(parent.slug).toBe('fashion');
    // the parentless set stays exactly 15 depts + the anchor — the extension is L2
    const parentless = (db.prepare('SELECT slug FROM categories WHERE parent_id IS NULL AND COALESCE(owner_edited, 0) = 0 ORDER BY sort_order').all() as any[])
      .map((r) => r.slug);
    expect(parentless).toEqual([...DEPT_VOCAB.map(([, s]) => s), PARKED]);
    // The owner's own department is the ONLY parentless row outside the plan.
    const owned = (db.prepare('SELECT slug FROM categories WHERE parent_id IS NULL AND owner_edited = 1').all() as any[])
      .map((r) => r.slug);
    expect(owned).toEqual(['baby-nursery']);
  });
});
