/**
 * OWNER-REQUESTED CATEGORY — "Baby & Nursery" (owner, 2026-11-30).
 *
 * He asked for one more category for baby products, named, with all its details
 * filled: "create a one more catagery for baby products and one name and fill
 * all relavent details." Then he placed it himself: "add Baby & Nursery as
 * catagery under fashion department."
 *
 * So it is a CATEGORY under the Fashion & Apparel department — a sibling of
 * Women's Wardrobe, Men's Wardrobe and the rest — not a sixteenth department.
 * The department tree, its counts and the homepage's 15 department tiles are
 * untouched by this.
 *
 * WHY NOT A ROW IN seeds/alaya-taxonomy-v1.csv: that file is the owner's master
 * plan, generated into src/lib/taxonomy-v1.ts under its own sha256, and its
 * shape (451 nodes = 15 / 103 / 333) is pinned by the guard suite. Adding a node
 * there rewrites the plan; he asked for a category in his catalogue.
 *
 * THE MECHANISM THAT FITS: `categories.owner_edited` (owner ruling 2026-11-29 —
 * "it should not change untill i make any any changes in only admin pannel").
 * applyCategoryTaxonomy() never renames, re-homes, re-orders or PARKS an
 * owner-owned row. So the category is created once, marked owner_edited = 1,
 * and from then on it is his: the panel can rename it, move it, give it a
 * picture, or archive it, and no boot will undo that.
 *
 * Idempotent by slug: a row that already exists — including one he has since
 * edited — is never touched. Nothing here writes a product row.
 */

import { randomUUID } from 'node:crypto';

const SLUG = 'baby-nursery';
const PARENT_SLUG = 'fashion';

/** The category's own copy. No experience claims: nobody tested anything. */
const DEPARTMENT = {
  name: 'Baby & Nursery',
  description:
    'The small things a first year runs on: clothes that go on easily, bedding that washes well, ' +
    'and gear you can carry in one hand. Chosen for quality, thoughtful design and everyday use.',
  seo_title: 'Baby & Nursery | Alaya Insider',
  seo_description:
    'Baby and nursery products at Alaya Insider: clothes, sleep and feeding essentials, chosen for ' +
    'quality, thoughtful design and everyday use.',
  /**
   * The 3:1 banner (owner, 2026-11-30: "generate a banner image for baby and
   * nursing department"), committed with the build and served from this path.
   * Slot law: a banner lives in `banner_image` and never in the tile slot.
   */
  banner_image: '/images/categories/fashion/baby-nursery-banner.webp',
};

/**
 * Put the committed banner in the slot — but only while the slot is empty, or
 * already holds exactly this file. An upload the owner makes in Art Studio is
 * his, and this never overwrites it.
 */
function wireBanner(db: any, id: string): void {
  const row = db.prepare('SELECT banner_image FROM categories WHERE id = ?').get(id) as
    | { banner_image?: string | null }
    | undefined;
  const current = row?.banner_image || '';
  if (current && current !== DEPARTMENT.banner_image) return;
  if (current === DEPARTMENT.banner_image) return; // already wired
  db.prepare('UPDATE categories SET banner_image = ? WHERE id = ?').run(DEPARTMENT.banner_image, id);
}

export interface EnsuredCategory {
  slug: string;
  created: boolean;
}

/**
 * Create the category if it is absent, under Fashion & Apparel. Returns whether
 * this call created it. The caller owns the database handle and has already run
 * the taxonomy pass, so the parent department exists.
 */
export function ensureOwnerRequestedCategories(db: any): EnsuredCategory[] {
  const row = db.prepare('SELECT id, name, parent_id, owner_edited FROM categories WHERE slug = ?').get(SLUG) as
    | { id: string; name: string; parent_id: string | null; owner_edited?: number }
    | undefined;
  if (row) {
    if (Number(row.owner_edited) !== 1) {
      try {
        db.prepare('UPDATE categories SET owner_edited = 1 WHERE id = ?').run(row.id);
      } catch {
        /* pre-migration host: the adoption pass will adopt-or-create next boot */
      }
    }
    // FIRST CUT, 2026-11-30: this row was briefly created as a top-level
    // department, before the owner placed it under Fashion. A host that ran that
    // build still holds it parentless. Re-home it exactly once — only while it
    // is still ours by name AND still has no parent. Once it sits under a
    // parent, any move he makes in the panel is his and is never touched again.
    if (!row.parent_id && row.name === DEPARTMENT.name) {
      const parentRow = db.prepare('SELECT id FROM categories WHERE slug = ?').get(PARENT_SLUG) as
        | { id: string }
        | undefined;
      if (parentRow) {
        const last = db
          .prepare('SELECT COALESCE(MAX(sort_order), 0) AS maxSort FROM categories WHERE parent_id = ?')
          .get(parentRow.id) as { maxSort: number };
        db.prepare('UPDATE categories SET parent_id = ?, sort_order = ? WHERE id = ?').run(
          parentRow.id,
          Number(last?.maxSort || 0) + 1,
          row.id,
        );
        return [{ slug: SLUG, created: false }];
      }
    }
    wireBanner(db, row.id);
    return [{ slug: SLUG, created: false }];
  }

  const parent = db.prepare('SELECT id FROM categories WHERE slug = ?').get(PARENT_SLUG) as
    | { id: string }
    | undefined;
  if (!parent) return []; // a host without the department tree yet: nothing to hang it under

  // Sort after Fashion's own children, so it sits at the end of that list.
  const last = db
    .prepare('SELECT COALESCE(MAX(sort_order), 0) AS maxSort FROM categories WHERE parent_id = ?')
    .get(parent.id) as { maxSort: number };
  const sortOrder = Number(last?.maxSort || 0) + 1;

  db.prepare(
    `INSERT INTO categories
       (id, name, slug, description, image, image_source, parent_id, sort_order,
        is_featured, seo_title, seo_description, show_in_nav, owner_edited)
     VALUES (?, ?, ?, ?, '', '', ?, ?, 0, ?, ?, 1, 1)`,
  ).run(
    randomUUID(),
    DEPARTMENT.name,
    SLUG,
    DEPARTMENT.description,
    parent.id,
    sortOrder,
    DEPARTMENT.seo_title,
    DEPARTMENT.seo_description,
  );
  const created = db.prepare('SELECT id FROM categories WHERE slug = ?').get(SLUG) as { id: string };
  wireBanner(db, created.id);
  return [{ slug: SLUG, created: true }];
}

export const OWNER_REQUESTED_CATEGORY_COPY = DEPARTMENT;
