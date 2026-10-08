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

// SUPERSEDED IN PLACE BY NAME (UNIT AS-1, owner master plan, 2026-10-03):
// the W pasted list is no longer the target canon — the owner's master-plan
// CSV (seeds/alaya-taxonomy-v1.csv) is, and its 15 L1 departments ARE the
// target. Labels are the CSV department names (the AS-1 label law: plan
// labels win over the old row's), sorts 1..15 in CSV file order. The drift
// rows of the W list (luxury-beauty, luggage-bags, baby, furniture, jewelry,
// shoes, handbags, watches, clothing) are never created by the adoption —
// they exist only where legacy already put them, parked at the anchor.
const TARGET: Array<{ name: string; slug: string }> = [
  { name: 'Electronics & Computing', slug: 'electronics' },
  { name: 'Appliances & Climate', slug: 'home-appliances' },
  { name: 'Fashion & Apparel', slug: 'fashion' },
  { name: 'Beauty & Personal Care', slug: 'beauty' },
  { name: 'Health & Wellness', slug: 'health-wellness' },
  { name: 'Home, Furniture & Kitchen', slug: 'home-kitchen' },
  { name: 'Toys & Games', slug: 'toys-games' },
  { name: 'Sports & Outdoors', slug: 'sports-fitness-outdoors' },
  { name: 'Automotive & Mobility', slug: 'automotive-mobility' },
  { name: 'Arts, Crafts & Sewing', slug: 'arts-crafts-sewing' },
  { name: 'Tools, Home Improvement & Industrial', slug: 'tools-home-improvement-industrial' },
  { name: 'Garden, Patio & Outdoor Living', slug: 'lawn-garden' },
  { name: 'Luggage & Travel', slug: 'travel' },
  { name: 'Collectibles, Art & Handmade', slug: 'collectibles-art-handmade' },
  { name: 'Party, Seasonal & Gifts', slug: 'party-seasonal-gifts' },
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
// conflict with a chosen main" — the W-era conflict set, RETAINED HERE FOR
// THE RECORD. SUPERSEDED BY NAME (UNIT AS-1): the conflicts below resolve
// by the master plan instead (plan slot / parked / chain intact) — the
// post-AS-1 fates are pinned in the test bodies.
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
  test('the target list is 15 entries (W pasted 15; AS-1 plan depts = 15; both counted and reported)', () => {
    expect(TARGET).toHaveLength(15);
  });

  test('the W-era RETIRED_MAINS / CONFLICT_SUBS lists stand as record only (AS-1 supersedes their fates by name)', () => {
    expect(RETIRED_MAINS).toHaveLength(3);
    expect(CONFLICT_SUBS).toHaveLength(7);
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

  test('AS-1 fates: the legacy mains park or adopt — no step ever re-demotes an adopted node', () => {
    const idOf = (slug: string) => (db.prepare(`SELECT id FROM categories WHERE slug = ?`).get(slug) as any).id;
    const anchorId = idOf('__parked-legacy__');
    // home + lifestyle are legacy mains: they park at the anchor (row, name kept)
    const home = db.prepare(`SELECT parent_id, name FROM categories WHERE slug = 'home'`).get() as any;
    expect(home.parent_id).toBe(anchorId);
    expect(home.name).toBe('Home');
    const lifestyle = db.prepare(`SELECT parent_id, name FROM categories WHERE slug = 'lifestyle'`).get() as any;
    expect(lifestyle.parent_id).toBe(anchorId);
    expect(lifestyle.name).toBe('Lifestyle');
    // travel IS plan dept 13: parentless, label adopted FROM the CSV
    const travel = db.prepare(`SELECT parent_id, name, sort_order FROM categories WHERE slug = 'travel'`).get() as any;
    expect(travel.parent_id).toBeNull();
    expect(travel.name).toBe('Luggage & Travel');
    expect(travel.sort_order).toBe(13);
    // fashion IS plan dept 3: parentless, CSV label, never re-demoted
    const fashion = db.prepare(`SELECT parent_id, name, sort_order FROM categories WHERE slug = 'fashion'`).get() as any;
    expect(fashion.parent_id).toBeNull();
    expect(fashion.name).toBe('Fashion & Apparel');
    expect(fashion.sort_order).toBe(3);
  });

  test('Beauty and Electronics stay mains: no duplicate target row was minted over them', () => {
    const count = db.prepare(`SELECT COUNT(*) c FROM categories WHERE slug = 'beauty'`).get() as any;
    expect(count.c).toBe(1);
    const countE = db.prepare(`SELECT COUNT(*) c FROM categories WHERE slug = 'electronics'`).get() as any;
    expect(countE.c).toBe(1);
  });

  test('Furniture rides the legacy home chain (never a main under the plan; parked with its subtree)', () => {
    const idOf = (slug: string) => (db.prepare(`SELECT id FROM categories WHERE slug = ?`).get(slug) as any).id;
    const row = db.prepare(`SELECT parent_id FROM categories WHERE slug = 'furniture'`).get() as any;
    expect(row.parent_id).toBe(idOf('home')); // home parks at the anchor; furniture rides its chain
  });

  test('AS-1 fates for the old conflict set: plan slots win, the rest park, chains intact', () => {
    const idOf = (slug: string) => (db.prepare(`SELECT id FROM categories WHERE slug = ?`).get(slug) as any).id;
    const anchorId = idOf('__parked-legacy__');
    // skincare is a plan L2: its slot is under beauty (the plan wins over the old content landing)
    expect((db.prepare(`SELECT parent_id FROM categories WHERE slug = 'skincare'`).get() as any).parent_id).toBe(idOf('beauty'));
    // the rest are legacy rows: parked at the anchor (rows and names kept)
    for (const slug of ['headphones', 'phone-accessories', 'wearables', 'travel-tech', 'bags']) {
      expect((db.prepare(`SELECT parent_id FROM categories WHERE slug = ?`).get(slug) as any).parent_id).toBe(anchorId);
    }
    // fitness keeps its chain: lifestyle's child — lifestyle parks, the row is never re-parented
    expect((db.prepare(`SELECT parent_id FROM categories WHERE slug = 'fitness'`).get() as any).parent_id).toBe(idOf('lifestyle'));
    // children of LEGACY parents keep those parents (chains intact under parked roots);
    // children of PLAN parents park at the anchor; plan slots adopt in place.
    const chains: Array<[string, string]> = [
      ['bedroom', 'home'], ['lighting', 'home'], ['gifts', 'lifestyle'], ['outdoor-living', 'lifestyle'], ['fitness', 'lifestyle'],
    ];
    for (const [slug, parent] of chains) {
      expect((db.prepare(`SELECT parent_id FROM categories WHERE slug = ?`).get(slug) as any).parent_id).toBe(idOf(parent));
    }
    for (const slug of ['dresses', 'workwear', 'computers', 'audio', 'luggage', 'carry-on', 'body-care', 'beauty-wellness']) {
      expect((db.prepare(`SELECT parent_id FROM categories WHERE slug = ?`).get(slug) as any).parent_id).toBe(anchorId);
    }
    // plan slots for the old beauty children that ARE plan nodes
    for (const slug of ['makeup', 'haircare', 'fragrance', 'beauty-tools']) {
      expect((db.prepare(`SELECT parent_id FROM categories WHERE slug = ?`).get(slug) as any).parent_id).toBe(idOf('beauty'));
    }
  });

  test('Bags & Handbags parks at the anchor (row and display name survive; Handbags is not a plan node)', () => {
    const idOf = (slug: string) => (db.prepare(`SELECT id FROM categories WHERE slug = ?`).get(slug) as any).id;
    const row = db.prepare(`SELECT parent_id, name FROM categories WHERE slug = 'bags'`).get() as any;
    expect(row.parent_id).toBe(idOf('__parked-legacy__'));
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
