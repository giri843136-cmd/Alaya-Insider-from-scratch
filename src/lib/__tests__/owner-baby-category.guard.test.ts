/**
 * GUARD — the "Baby & Nursery" department the owner asked for (2026-11-30).
 *
 * "create a one more catagery for baby products and one name and fill all
 * relavent details."
 *
 * The category is born once, owner-owned (owner_edited = 1), with its name,
 * slug, description and SEO copy filled. This guard pins the three things that
 * could quietly go wrong:
 *   1. it is IDEMPOTENT — a second boot creates nothing and touches nothing;
 *   2. it is HIS — the taxonomy adoption pass never renames, re-homes, parks or
 *      deletes it, and an edit he makes in the panel survives the next boot;
 *   3. it is a real category in the right place — a child of Fashion & Apparel
 *      (his placement: "add Baby & Nursery as catagery under fashion
 *      department"), in the nav, with copy that makes no experience claim
 *      (nobody tested anything, so nothing may say so).
 */
import Database from 'better-sqlite3';
import fs from 'fs';
import os from 'os';
import path from 'path';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-baby-'));
const tmpDbPath = path.join(tmpDir, 'baby.db');
process.env.DATABASE_PATH = tmpDbPath;
process.env.AUTH_SECRET = 'test-secret-value-0123456789abcdef';

describe('Baby & Nursery — created once, owned by the owner, never undone', () => {
  let db: any;
  let ensure: (db: any) => Array<{ slug: string; created: boolean }>;
  let applyTaxonomy: (db: any) => void;
  let copy: any;

  beforeAll(async () => {
    const schema = await import('@/lib/schema');
    schema.initializeDatabase();
    const mod = await import('@/lib/owner-requested-categories');
    ensure = mod.ensureOwnerRequestedCategories;
    copy = mod.OWNER_REQUESTED_CATEGORY_COPY;
    applyTaxonomy = (await import('@/lib/category-taxonomy')).applyCategoryTaxonomy;
    db = new Database(tmpDbPath);
    db.pragma('foreign_keys = ON');
  });

  afterAll(() => {
    try { db.close(); } catch {}
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const row = () => db.prepare('SELECT * FROM categories WHERE slug = ?').get('baby-nursery') as any;

  it('exists after a normal boot, under Fashion & Apparel, with its details filled', () => {
    const r = row();
    expect(r).toBeTruthy();
    expect(r.name).toBe('Baby & Nursery');
    const parent = db.prepare('SELECT slug FROM categories WHERE id = ?').get(r.parent_id) as any;
    expect(parent?.slug).toBe('fashion'); // his placement, not a 16th department
    expect(r.parent_id).not.toBeNull();
    expect(r.description).toBe(copy.description);
    expect(r.seo_title).toBe('Baby & Nursery | Alaya Insider');
    expect(r.seo_description).toMatch(/Baby and nursery products/);
    expect(Number(r.show_in_nav)).toBe(1);
    expect(Number(r.owner_edited)).toBe(1);
  });

  it('is idempotent: a second call creates nothing', () => {
    const before = db.prepare('SELECT COUNT(*) as n FROM categories').get() as any;
    const result = ensure(db);
    const after = db.prepare('SELECT COUNT(*) as n FROM categories').get() as any;
    expect(result).toEqual([{ slug: 'baby-nursery', created: false }]);
    expect(after.n).toBe(before.n);
  });

  it('the taxonomy adoption pass never parks, renames or re-parents it', () => {
    const before = row();
    applyTaxonomy(db); // runs on every boot; a non-plan row would normally park
    applyTaxonomy(db);
    const after = row();
    expect(after).toBeTruthy(); // never deleted
    expect(after.id).toBe(before.id);
    expect(after.name).toBe(before.name);
    // never moved to __parked-legacy__ and never re-homed away from fashion
    const parent = db.prepare('SELECT slug FROM categories WHERE id = ?').get(after.parent_id) as any;
    expect(parent?.slug).toBe('fashion');
    expect(after.sort_order).toBe(before.sort_order);
  });

  it('an edit made in the admin survives the next boot (owner ruling 2026-11-29)', () => {
    db.prepare("UPDATE categories SET name = ?, sort_order = 3 WHERE slug = 'baby-nursery'")
      .run('Baby, Toddler & Nursery');
    applyTaxonomy(db);
    ensure(db); // the boot seed runs again on the next boot
    const after = row();
    expect(after.name).toBe('Baby, Toddler & Nursery');
    expect(after.sort_order).toBe(3);
    // restore the seeded name so the next test starts from the shipped shape
    db.prepare("UPDATE categories SET name = ?, sort_order = (SELECT COALESCE(MAX(sort_order),0)+1 FROM categories WHERE parent_id = (SELECT id FROM categories WHERE slug='fashion')) WHERE slug = 'baby-nursery'")
      .run('Baby & Nursery');
  });

  it('a host that still holds the first-cut parentless row gets it re-homed once, under fashion', () => {
    // The 2026-11-30 first cut created it as a top-level department for a few
    // hours before the owner placed it under Fashion; production ran that build.
    // The seed re-homes exactly that shape — no parent, still its own name — and
    // never touches a row anyone has since moved.
    db.prepare("UPDATE categories SET parent_id = NULL WHERE slug = 'baby-nursery'").run();
    ensure(db);
    const r = row();
    const parent = db.prepare('SELECT slug FROM categories WHERE id = ?').get(r.parent_id) as any;
    expect(parent?.slug).toBe('fashion');

    // a row the owner has since moved somewhere else is left exactly there
    db.prepare("UPDATE categories SET parent_id = (SELECT id FROM categories WHERE slug = 'toys-games') WHERE slug = 'baby-nursery'").run();
    ensure(db);
    const moved = db.prepare("SELECT parent_id FROM categories WHERE slug = 'baby-nursery'").get() as any;
    const toys = db.prepare("SELECT id FROM categories WHERE slug = 'toys-games'").get() as any;
    expect(moved.parent_id).toBe(toys.id);
    // restore
    db.prepare("UPDATE categories SET parent_id = (SELECT id FROM categories WHERE slug = 'fashion') WHERE slug = 'baby-nursery'").run();
  });

  it('carries its banner in the banner slot, and an owner upload is never overwritten', () => {
    const fs = require('fs');
    const path = require('path');
    // the committed art exists at the path the row stores (a dead ref is a 404 box)
    const r = row();
    expect(r.banner_image).toBe('/images/categories/fashion/baby-nursery-banner.webp');
    expect(fs.existsSync(path.join(process.cwd(), 'public', r.banner_image.replace(/^\//, '')))).toBe(true);
    // slot law: the banner is never used as the 4:3 tile, and the tile is a file
    expect(r.image).toBe('/images/categories/fashion/baby-nursery-tile.webp');
    expect(r.image || '').not.toContain('banner');
    expect(fs.existsSync(path.join(process.cwd(), 'public', r.image.replace(/^\//, '')))).toBe(true);
    // a wired slot carries a lawful provenance record — never the bare gap
    expect(['owner-generated', 'supplier-permissioned']).toContain(r.image_source);

    // an upload the owner makes in Art Studio keeps the slot
    db.prepare("UPDATE categories SET banner_image = '/api/uploads/owner-banner.jpg' WHERE slug = 'baby-nursery'").run();
    ensure(db);
    expect(row().banner_image).toBe('/api/uploads/owner-banner.jpg');
    // and the same for the tile slot
    db.prepare("UPDATE categories SET image = '/api/uploads/owner-tile.jpg' WHERE slug = 'baby-nursery'").run();
    ensure(db);
    expect(row().image).toBe('/api/uploads/owner-tile.jpg');
    // restore
    db.prepare("UPDATE categories SET banner_image = ? WHERE slug = 'baby-nursery'").run('/images/categories/fashion/baby-nursery-banner.webp');
    db.prepare("UPDATE categories SET image = ? WHERE slug = 'baby-nursery'").run('/images/categories/fashion/baby-nursery-tile.webp');
    db.prepare("UPDATE categories SET image_source = 'owner-generated' WHERE slug = 'baby-nursery'").run();
  });

  it('makes no experience claim — no review basis exists for a category', () => {
    const text = `${copy.description} ${copy.seo_description} ${copy.seo_title}`;
    expect(text).not.toMatch(/\bwe tested\b|\bour review\b|\bwe tried\b|\bhands[- ]on\b|\bwe wore\b/i);
    expect(text).not.toMatch(/\bbest\b|\bnumber one\b|\bultimate\b/i);
    expect(text).not.toMatch(/\b\d+\s*(day|week|month)s?\b/i);
  });

  it('the copy is the owner-facing text, not a placeholder', () => {
    expect(copy.description.length).toBeGreaterThan(80);
    expect(copy.description).not.toMatch(/lorem|placeholder|sample|TODO/i);
  });
});
