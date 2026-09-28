/**
 * UNIT W — THE ONE CATEGORY-TAXONOMY RECONCILIATION (owner rulings, 2026-09-28).
 *
 * THE OWNER'S RULINGS (verbatim, on the record):
 * - The pasted list (15 entries — counted and reported; the owner's message
 *   said "All 16 as targets") is the TARGET state: "create anything missing
 *   as new, no historical mapping."
 * - "No renames in this unit. ... no URLs change."
 * - "The existing 8-mains get condensed down: those four extra mains
 *   (Fashion, Home, Lifestyle, Travel) move to being children of what
 *   replaces them, and the left-over lowerdown categories get mapped under
 *   your 16. Furniture's parent already is Furniture as main — it goes to
 *   your new tree. Existing 40 children aren't touched in THIS unit unless
 *   they directly conflict with a chosen main (in which case based on
 *   content where they land). Report by unit end with the full 48-category
 *   state after."
 * - "Furniture becomes main. Nothing moves in this unit; the 20 demo
 *   products stay on their current (drafted) categories until V finishes.
 *   When you import, you'll place products on these 16 targets and any
 *   product that doesn't map gets rejected at preview by unknown-category."
 *
 * WHAT THIS MODULE DOES (and the lines it deliberately never crosses):
 * 1. Ensures all 15 target mains exist (created parentless, in the pasted
 *    order, sort_order 1..15; Beauty and Electronics already exist and are
 *    NEVER duplicated — one row per slug, enforced by the UNIQUE constraint
 *    and existence checks before every INSERT).
 * 2. Demotes the four retired mains (home, fashion, travel, lifestyle) to
 *    children of their replacement mains. Their rows, names and slugs
 *    survive — so their URLs (/category/home ...) still resolve, as
 *    ordinary subcategory pages, with no redirects needed.
 * 3. Promotes Furniture to a main (parent_id NULL). Auto-promotion on the
 *    four surfaces is the Unit-L predicate's job the moment it holds a
 *    published product.
 * 4. Re-parents ONLY the subs that directly conflict with a chosen main —
 *    content-based landings, named per row below. Every other child is
 *    untouched in this unit.
 * 5. NEVER: renames a slug, deletes a row, rewrites display copy, or moves
 *    a product. Products keep category_id/subcategory_id; every id keeps
 *    resolving because rows are re-parented, never removed.
 *
 * ONE PLACE: called from initializeDatabase() so a fresh host AND the
 * production DB converge on the same target state on every boot.
 * IDEMPOTENT: every write is value-guarded — the second run touches
 * nothing (pinned by test).
 */
import { v4 as uuid } from 'uuid';

/**
 * The target main-level taxonomy, in the owner's pasted order.
 * (display name, slug) — slugs are NEW ONLY where no row exists; existing
 * rows are adopted in place, never renamed to match.
 */
const TARGET_MAINS: Array<{ name: string; slug: string }> = [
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

/**
 * Retired mains demote under their replacement (rows and names survive).
 * DEFECT #1 (owner veto, 2026-09-28, live-confirmed at 37b20e5): W originally
 * landed fashion under home-kitchen; the owner measured
 * /category/home-kitchen/fashion rendering the old Fashion main's copy and
 * ruled "fashion belongs under clothing (its replacement main); home
 * correctly under home-kitchen." The vetoed half is re-pointed here — the
 * same value-guarded, idempotent reconciliation relocates the row on every
 * boot; the row, its name, its slug and its copy are never touched.
 */
const RETIRED_MAINS: Array<{ slug: string; under: string }> = [
  { slug: 'home', under: 'home-kitchen' },
  { slug: 'fashion', under: 'clothing' },
  { slug: 'travel', under: 'luggage-bags' },
  { slug: 'lifestyle', under: 'sports-fitness-outdoors' },
];

/**
 * Subs that directly conflict with a chosen main, with the content basis
 * for each landing named (the owner's "based on content where they land").
 * Everything else keeps its current parent in THIS unit.
 */
const CONFLICT_SUBS: Array<{ slug: string; under: string }> = [
  { slug: 'skincare', under: 'luxury-beauty' }, // Beauty & Luxury spine: skincare is the luxury-beauty merchandise class
  { slug: 'headphones', under: 'electronics' }, // the Electronics main stays
  { slug: 'phone-accessories', under: 'electronics' }, // the Electronics main stays
  { slug: 'wearables', under: 'electronics' }, // the Electronics main stays
  { slug: 'travel-tech', under: 'luggage-bags' }, // the Travel main is retired; travel tech ships with luggage
  { slug: 'fitness', under: 'sports-fitness-outdoors' }, // the Lifestyle main is retired; fitness is the class itself
  { slug: 'bags', under: 'handbags' }, // "Bags & Handbags" directly conflicts with the chosen Handbags main
];

function ensureMain(db: any, name: string, slug: string, sortOrder: number): string {
  const existing = db.prepare('SELECT id, parent_id, sort_order FROM categories WHERE slug = ?').get(slug) as any;
  if (existing) {
    // The pasted list IS the target — its order is part of the target.
    // Display-ordering only (nav/tile order); never a name or slug change.
    if (existing.sort_order !== sortOrder) {
      db.prepare('UPDATE categories SET sort_order = ? WHERE id = ? AND sort_order != ?').run(sortOrder, existing.id, sortOrder);
    }
    // ADOPTION (value-guarded): a target slug that exists as a SUB is
    // promoted to the main the owner's list says it is. This is the
    // Shoes & Handbags split's Shoes half (prod's Shoes sub becomes the
    // Shoes main) and Furniture's explicit promotion. The row keeps its
    // id/name/slug — the URL class does not change; only parent_id does.
    if (existing.parent_id !== null) {
      db.prepare('UPDATE categories SET parent_id = NULL WHERE id = ? AND parent_id IS NOT NULL').run(existing.id);
    }
    return existing.id;
  }
  const id = uuid();
  db.prepare(
    `INSERT INTO categories (id, name, slug, parent_id, sort_order, is_featured)
     VALUES (?, ?, ?, NULL, ?, 0)`,
  ).run(id, name, slug, sortOrder);
  return id;
}

/**
 * Converge the categories table on the target state. Safe to run on every
 * boot; runs identically on an empty table (fresh host) and on the full
 * prod-shaped tree. Product rows are never read or written here.
 *
 * UNIT Y2 (owner-authorized hotfix, 2026-09-28): next build EXECUTES this
 * path — /sitemap.xml was prerendered at build time, so the build ran the
 * boot chain and W's reconciliation became the first unconditional DB write
 * in it; the host build died trying to write the live prod database (four
 * consecutive failed builds, 1f84c2bc first). The reconciliation is a
 * RUNTIME-boot migration: under NEXT_PHASE=phase-production-build it
 * DEFERS LOUDLY — a printed skip, never a silent one (silent-wrong is the
 * banned failure mode). One guard here covers every call site.
 */
export function applyCategoryTaxonomy(db: any): void {
  if (process.env.NEXT_PHASE === 'phase-production-build') {
    console.warn(
      '[category-taxonomy] skipping reconciliation during next build (NEXT_PHASE=phase-production-build): ' +
      'the category migration runs at RUNTIME boot, never at build time — the build process must not write the database.',
    );
    return;
  }
  const ensure = db.prepare('SELECT id FROM categories WHERE slug = ?');

  // 1. All 15 target mains exist, parentless, in the pasted order.
  const mainIds: Record<string, string> = {};
  TARGET_MAINS.forEach((t, i) => {
    mainIds[t.slug] = ensureMain(db, t.name, t.slug, i + 1);
  });

  // 2. Retired mains demote under their replacements (value-guarded).
  // Runs AFTER the ensure pass so a demoted main is never one of the
  // adopted target mains.
  const demote = db.prepare('UPDATE categories SET parent_id = ? WHERE slug = ? AND (parent_id IS NULL OR parent_id != ?)');
  for (const r of RETIRED_MAINS) {
    const target = mainIds[r.under];
    const row = ensure.get(r.slug) as any;
    if (row && row.id !== target) demote.run(target, r.slug, target);
  }

  // 3. Furniture promoted to main (value-guarded; a no-op once parentless).
  db.prepare('UPDATE categories SET parent_id = NULL WHERE slug = ? AND parent_id IS NOT NULL').run('furniture');

  // 4. Conflict subs land by content; all other children untouched.
  const reParent = db.prepare('UPDATE categories SET parent_id = ? WHERE slug = ? AND (parent_id IS NULL OR parent_id != ?)');
  for (const c of CONFLICT_SUBS) {
    const target = mainIds[c.under];
    const row = ensure.get(c.slug) as any;
    if (row && row.id !== target) reParent.run(target, c.slug, target);
  }
}
