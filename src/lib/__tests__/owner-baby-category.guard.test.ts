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
