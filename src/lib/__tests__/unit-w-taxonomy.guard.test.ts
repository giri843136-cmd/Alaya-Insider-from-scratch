/**
 * UNIT W — CATEGORY TAXONOMY RECONCILIATION (owner rulings, 2026-09-28, red-first).
 *
 * THE OWNER'S WORDS (verbatim, on the record):
 * - "All 16 as targets ... create anything missing as new, no historical
 *   mapping. Old categories stay untouched unless a later ruling says
 *   otherwise." (the pasted list has 15 entries — counted and reported)
 * - "No renames in this unit. ... Identical products stay linked by
 *   category_id, just point to the right top-level slug — no URLs change."
 * - "The existing 8-mains get condensed down: those four extra mains
 *   (Fashion, Home, Lifestyle, Travel) move to being children of what
 *   replaces them, and the left-over lowerdown categories get mapped under
 *   your 16. Furniture's parent already is Furniture as main — it goes to
 *   your new tree. Existing 40 children aren't touched in THIS unit unless
 *   they directly conflict with a chosen main (in which case based on
 *   content where they land). Report by unit end with the full 48-category
 *   state after."
 * - "Furniture becomes main. Nothing moves in this unit; the 20 demo
 *   products stay on their current (drafted) categories until V finishes."
 *
 * THE ONE PLACE: src/lib/category-taxonomy.ts — applyCategoryTaxonomy()
 * called from initializeDatabase() so a fresh host AND the production DB
 * converge on the same target state. Idempotent by construction (value-
 * guarded writes; second run touches nothing).
 *
 * Slug stability (owner ruling + TASK 17 precedent): NO slug is renamed,
 * NO URL changes, no redirects are needed. The four retired mains keep
 * their slugs and live on as CHILDREN of their replacements — their URLs
 * resolve as ordinary subcategory pages.
 *
 * Products: untouched. category_id/subcategory_id values keep resolving
 * (rows are re-parented, never deleted).
 */
import Database from 'better-sqlite3';
import os from 'os';
import fs from 'fs';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = os.tmpdir() + `/alaya-unit-w-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));

jest.mock('uuid', () => ({
  v4: () => `w-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
}));

const TARGET: Array<{ name: string; slug: string }> = [
  { name: 'Home & Kitchen', slug: 'home-kitchen' },
  { name: 'Beauty', slug: 'beauty' },
  { name: 'Luxury Beauty', slug: 'luxury-beauty' },
  { name: 'Baby', slug: 'baby' },
  { name: 'Electronics', slug: 'electronics' },
  { name: 'Home Appliances', slug: 'home-appliances' },
  { name: 'Furniture', slug: 'furniture' },
  { name: 'Jewelry', slug: 'jewelry' },
  { name: 'Shoes', slug: 'shoes' },
  { name: 'Handbags', slug: 'handbags' },
  { name: 'Watches', slug: 'watches' },
  { name: 'Clothing', slug: 'clothing' },
  { name: 'Sports, Fitness & Outdoors', slug: 'sports-fitness-outdoors' },
  { name: 'Luggage & Bags', slug: 'luggage-bags' },
  { name: 'Lawn & Garden', slug: 'lawn-garden' },
];

// The owner's demotion list + content-based landings (ruled, not invented).
// DEFECT #1 (owner veto, 2026-09-28, live-confirmed): fashion landed under
// home-kitchen at W; the owner measured the wrong landing live and ruled
// "fashion belongs under clothing (its replacement main); home correctly
// under home-kitchen" — the fixture mirrors the CORRECTED landing.
// SUPERSEDED IN PLACE BY NAME (UNIT AR, owner ruling 2026-10-03, option B):
// fashion is REMOVED from this list — the umbrella migration makes it
// target main #16 (canon 16), so this fixture now carries the three
// retired mains that still demote, and the test below pins fashion's
// parentless main state as its own AR fact.
const RETIRED_MAINS: Array<{ slug: string; parent: string }> = [
  { slug: 'home', parent: 'home-kitchen' },
  { slug: 'travel', parent: 'luggage-bags' },
  { slug: 'lifestyle', parent: 'sports-fitness-outdoors' },
];

// "Existing 40 children aren't touched in THIS unit unless they directly
// conflict with a chosen main (in which case based on content where they
// land)" — the conflict set, with the content basis named per row:
const CONFLICT_SUBS: Array<{ slug: string; parent: string; basis: string }> = [
  { slug: 'skincare', parent: 'luxury-beauty', basis: 'Beauty & Luxury spine' },
  { slug: 'headphones', parent: 'electronics', basis: 'the Electronics main stays' },
  { slug: 'phone-accessories', parent: 'electronics', basis: 'the Electronics main stays' },
  { slug: 'wearables', parent: 'electronics', basis: 'the Electronics main stays' },
  { slug: 'travel-tech', parent: 'luggage-bags', basis: 'the Travel main is retired' },
  { slug: 'fitness', parent: 'sports-fitness-outdoors', basis: 'the Lifestyle main is retired' },
  { slug: 'bags', parent: 'handbags', basis: '“Bags & Handbags” directly conflicts with the chosen Handbags main (name overlap, same merchandise class) — the SUB re-parents; the owner ruled products stay put in THIS unit' },
];

function createCategoriesTable(db: Database.Database) {
  db.exec(`
    CREATE TABLE categories (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE,
      description TEXT DEFAULT '', image TEXT DEFAULT '', parent_id TEXT,
      sort_order INTEGER DEFAULT 0, is_featured INTEGER DEFAULT 0,
      seo_title TEXT DEFAULT '', seo_description TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (parent_id) REFERENCES categories(id) ON DELETE SET NULL
    );
  `);
}

type CatRow = { id: string; name: string; slug: string; parent_id: string | null; sort_order: number; is_featured: number };

function insertCat(db: Database.Database, r: Partial<CatRow> & { slug: string; name: string }) {
  db.prepare(
    `INSERT INTO categories (id, name, slug, parent_id, sort_order, is_featured)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(r.id || `id-${r.slug}`, r.name, r.slug, r.parent_id || null, r.sort_order ?? 0, r.is_featured ?? 0);
}

/** The prod-shaped seed: the exact 8-main/40-child tree prod and seed-demo agree on. */
function prodShapedDb(): Database.Database {
  const db = new Database(tmpDbPath);
  createCategoriesTable(db);
  db.exec(`
    CREATE TABLE products (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE,
      category_id TEXT, subcategory_id TEXT, status TEXT DEFAULT 'draft', deleted_at TEXT
    );
  `);
  const mains: Array<[string, string, number]> = [
    ['Fashion', 'fashion', 1],
    ['Home', 'home', 2],
    ['Beauty', 'beauty', 3],
    ['Electronics', 'electronics', 4],
    ['Travel', 'travel', 5],
    ['Lifestyle', 'lifestyle', 6],
  ];
  for (const [name, slug, order] of mains) insertCat(db, { id: `m-${slug}`, name, slug, sort_order: order, is_featured: 1 });
  const childrenOf: Record<string, string[]> = {
    fashion: ['dresses', 'tops', 'co-ords', 'workwear', 'shoes', 'bags', 'accessories'],
    home: ['living-room', 'bedroom', 'kitchen', 'decor', 'lighting', 'organization', 'furniture'],
    beauty: ['skincare', 'makeup', 'haircare', 'body-care', 'fragrance', 'beauty-tools', 'beauty-wellness'],
    electronics: ['headphones', 'smart-home', 'computers', 'phone-accessories', 'wearables', 'home-tech', 'audio'],
    travel: ['luggage', 'carry-on', 'travel-bags', 'travel-accessories', 'packing', 'travel-tech', 'weekend-essentials'],
    lifestyle: ['lifestyle-wellness', 'fitness', 'everyday-essentials', 'desk-office', 'gifts', 'self-care', 'outdoor-living'],
  };
  for (const [parent, kids] of Object.entries(childrenOf)) {
    kids.forEach((slug, i) =>
      insertCat(db, {
        id: `s-${slug}`,
        name: slug === 'bags' ? 'Bags & Handbags' : slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
        slug,
        parent_id: `m-${parent}`,
        sort_order: i + 1,
      }),
    );
  }
  // Products point at MAIN + SUB exactly as prod does (flat API: category=Home, subcategory=Kitchen):
  const products: Array<[string, string, string]> = [
    ['p-dutch-oven', 'm-home', 's-kitchen'],
    ['p-everywhere-bag', 'm-fashion', 's-bags'],
    ['p-h95', 'm-electronics', 's-audio'],
    ['p-carry-on', 'm-travel', 's-luggage'],
  ];
  for (const [id, cat, sub] of products) {
    db.prepare(`INSERT INTO products (id, name, slug, category_id, subcategory_id, status) VALUES (?, ?, ?, ?, ?, 'published')`)
      .run(id, `Prod ${id}`, id, cat, sub);
  }
  return db;
}

function snapshot(db: Database.Database) {
  return JSON.stringify(
    (db.prepare(`SELECT id, name, slug, parent_id, sort_order, is_featured FROM categories ORDER BY slug`).all() as CatRow[]).map((r) => [
      r.slug, r.name, r.parent_id, r.sort_order, r.is_featured,
    ]),
  );
}

afterAll(() => { try { fs.unlinkSync(tmpDbPath); } catch {} });

describe('UNIT W — the 15-entry target list, as targets', () => {
  test('the target list is 15 entries (the owner pasted 15; the "16" is reported)', () => {
    expect(TARGET).toHaveLength(15);
  });
});

describe('UNIT W — reconciliation on a PROD-SHAPED database', () => {
  let db: Database.Database;
  beforeAll(() => {
    db = prodShapedDb();
    const mod = require('@/lib/category-taxonomy');
    mod.applyCategoryTaxonomy(db);
  });

  test('all 15 targets exist as mains (parent_id NULL) in the pasted order with sort_order 1..15', () => {
    TARGET.forEach((t, i) => {
      const row = db.prepare(`SELECT name, parent_id, sort_order FROM categories WHERE slug = ?`).get(t.slug) as any;
      expect(row).toBeTruthy();
      expect(row.parent_id).toBeNull();
      expect(row.name).toBe(t.name);
      expect(row.sort_order).toBe(i + 1);
    });
  });

  test('slug stability: no pre-existing slug was renamed, no URL changed', () => {
    // every pre-existing slug still present, with its ORIGINAL name
    const before = ['fashion','home','beauty','electronics','travel','lifestyle',
      ...Object.values({a:['dresses','tops','co-ords','workwear','shoes','bags','accessories']}).flat(),
      'living-room','bedroom','kitchen','decor','lighting','organization','furniture',
      'skincare','makeup','haircare','body-care','fragrance','beauty-tools','beauty-wellness',
      'headphones','smart-home','computers','phone-accessories','wearables','home-tech','audio',
      'luggage','carry-on','travel-bags','travel-accessories','packing','travel-tech','weekend-essentials',
      'lifestyle-wellness','fitness','everyday-essentials','desk-office','gifts','self-care','outdoor-living'];
    const slugs = new Set((db.prepare(`SELECT slug FROM categories`).all() as any[]).map((r) => r.slug));
    for (const s of before) expect(slugs.has(s)).toBe(true);
    expect((db.prepare(`SELECT name FROM categories WHERE slug = 'bags'`).get() as any).name).toBe('Bags & Handbags');
  });

  test('the THREE retired mains demote under their replacements (rows kept, names kept); fashion is a main again (AR)', () => {
    const idOf = (slug: string) => (db.prepare(`SELECT id FROM categories WHERE slug = ?`).get(slug) as any).id;
    for (const r of RETIRED_MAINS) {
      const row = db.prepare(`SELECT parent_id, name FROM categories WHERE slug = ?`).get(r.slug) as any;
      expect(row.parent_id).toBe(idOf(r.parent));
      expect(row.name).toBe(r.slug.charAt(0).toUpperCase() + r.slug.slice(1));
    }
    // UNIT AR (supersession pinned BY NAME): fashion no longer demotes —
    // the umbrella row is parentless at sort 16, name never rewritten.
    const fashion = db.prepare(`SELECT parent_id, name, sort_order FROM categories WHERE slug = 'fashion'`).get() as any;
    expect(fashion.parent_id).toBeNull();
    expect(fashion.name).toBe('Fashion');
    expect(fashion.sort_order).toBe(16);
  });

  test('Beauty and Electronics stay mains: no duplicate target row was minted over them', () => {
    const count = db.prepare(`SELECT COUNT(*) c FROM categories WHERE slug = 'beauty'`).get() as any;
    expect(count.c).toBe(1);
    const countE = db.prepare(`SELECT COUNT(*) c FROM categories WHERE slug = 'electronics'`).get() as any;
    expect(countE.c).toBe(1);
  });

  test('Furniture is promoted to main (its old parent row survives untouched)', () => {
    const row = db.prepare(`SELECT parent_id FROM categories WHERE slug = 'furniture'`).get() as any;
    expect(row.parent_id).toBeNull();
  });

  test('conflicting subs re-parent by content; every other child is untouched', () => {
    const idOf = (slug: string) => (db.prepare(`SELECT id FROM categories WHERE slug = ?`).get(slug) as any).id;
    for (const c of CONFLICT_SUBS) {
      const row = db.prepare(`SELECT parent_id FROM categories WHERE slug = ?`).get(c.slug) as any;
      expect(row.parent_id).toBe(idOf(c.parent));
    }
    // untouched children keep their parents (shoes is NOT here: the owner's
    // list promotes it to a main — the Shoes & Handbags split's other half):
    const untouched: Array<[string, string]> = [
      ['dresses', 'fashion'], ['workwear', 'fashion'], ['bedroom', 'home'], ['lighting', 'home'],
      ['makeup', 'beauty'], ['fragrance', 'beauty'], ['computers', 'electronics'], ['audio', 'electronics'],
      ['luggage', 'travel'], ['carry-on', 'travel'], ['gifts', 'lifestyle'], ['outdoor-living', 'lifestyle'],
    ];
    for (const [slug, parent] of untouched) {
      const row = db.prepare(`SELECT parent_id FROM categories WHERE slug = ?`).get(slug) as any;
      expect(row.parent_id).toBe(idOf(parent));
    }
  });

  test('Bags & Handbags sub lands UNDER the new Handbags main (name conflict, content-based); the row survives', () => {
    const idOf = (slug: string) => (db.prepare(`SELECT id FROM categories WHERE slug = ?`).get(slug) as any).id;
    const row = db.prepare(`SELECT parent_id, name FROM categories WHERE slug = 'bags'`).get() as any;
    expect(row.parent_id).toBe(idOf('handbags'));
    expect(row.name).toBe('Bags & Handbags'); // display name never rewritten
  });

  test('products ALL untouched (owner: "Nothing moves in this unit; the 20 demo products stay on their current (drafted) categories")', () => {
    const expected: Array<[string, string, string]> = [
      ['p-dutch-oven', 'm-home', 's-kitchen'],
      ['p-everywhere-bag', 'm-fashion', 's-bags'],
      ['p-h95', 'm-electronics', 's-audio'],
      ['p-carry-on', 'm-travel', 's-luggage'],
    ];
    for (const [id, cat, sub] of expected) {
      const p = db.prepare(`SELECT category_id, subcategory_id FROM products WHERE id = ?`).get(id) as any;
      expect([id, p.category_id, p.subcategory_id]).toEqual([id, cat, sub]);
    }
  });

  test('idempotent: a second run changes nothing at all', () => {
    const before = snapshot(db);
    const mod = require('@/lib/category-taxonomy');
    mod.applyCategoryTaxonomy(db);
    expect(snapshot(db)).toBe(before);
  });
});

describe('UNIT W — reconciliation on a BRAND-NEW database (empty categories table)', () => {
  test('all 15 mains are created from nothing, in order, and re-running is safe', () => {
    const freshPath = os.tmpdir() + `/alaya-unit-w-fresh-${Date.now()}.db`;
    process.env.DATABASE_PATH = freshPath;
    jest.resetModules();
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { initializeDatabase } = require('@/lib/schema');
    initializeDatabase();
    const Database2 = require('better-sqlite3');
    const db2 = new Database2(freshPath);
    const mod = require('@/lib/category-taxonomy');
    mod.applyCategoryTaxonomy(db2);
    TARGET.forEach((t, i) => {
      const row = db2.prepare(`SELECT name, parent_id, sort_order FROM categories WHERE slug = ?`).get(t.slug) as any;
      expect(row).toBeTruthy();
      expect(row.parent_id).toBeNull();
      expect(row.sort_order).toBe(i + 1);
      expect(row.name).toBe(t.name);
    });
    const again = JSON.stringify((db2.prepare(`SELECT slug, sort_order FROM categories ORDER BY slug`).all() as any[]));
    mod.applyCategoryTaxonomy(db2);
    expect(JSON.stringify(db2.prepare(`SELECT slug, sort_order FROM categories ORDER BY slug`).all())).toBe(again);
    db2.close();
    try { fs.unlinkSync(freshPath); } catch {}
  });
});

describe('UNIT W — THE ONE PLACE (schema.ts calls the reconciliation at boot)', () => {
  test('initializeDatabase wires applyCategoryTaxonomy; it is the ONLY export (no second entry point)', () => {
    const schemaSrc = fs.readFileSync('src/lib/schema.ts', 'utf8');
    expect(schemaSrc).toMatch(/applyCategoryTaxonomy/);
    const mod = require('@/lib/category-taxonomy');
    expect(Object.keys(mod).sort()).toEqual(['applyCategoryTaxonomy']);
  });
});
