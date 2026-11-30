/**
 * OWNER-REQUESTED CATEGORY — "Baby & Nursery" (owner, 2026-11-30).
 *
 * He asked for one more category for baby products, named, with all its details
 * filled: "create a one more catagery for baby products and one name and fill
 * all relavent details."
 *
 * WHY THIS IS NOT A ROW IN seeds/alaya-taxonomy-v1.csv: that file is the
 * owner's master plan, generated into src/lib/taxonomy-v1.ts with its own
 * sha256, and its counts (451 nodes = 15 / 103 / 333) are pinned by the guard
 * suite. Adding a node there rewrites the plan and its guards — a much larger
 * decision than the one he asked for, and one he has not ruled on.
 *
 * THE MECHANISM THAT FITS: `categories.owner_edited` (owner ruling
 * 2026-11-29 — "it should not change untill i make any any changes in only
 * admin pannel"). applyCategoryTaxonomy() never renames, re-homes, re-orders
 * or PARKS an owner-owned row. So the category is created here once, marked
 * owner_edited = 1, and from then on it is his: the panel can rename it, move
 * it, give it a picture, or archive it, and no boot will undo that.
 *
 * Idempotent by slug: a row that already exists — including one he has since
 * edited — is never touched. Nothing here writes a product row.
 */

import { randomUUID } from 'node:crypto';

const SLUG = 'baby-nursery';

/** The department's own copy. No experience claims: nobody tested anything. */
const DEPARTMENT = {
  name: 'Baby & Nursery',
  description:
    'The small things a first year runs on: clothes that go on easily, bedding that washes well, ' +
    'and gear you can carry in one hand. Chosen for quality, thoughtful design and everyday use.',
  seo_title: 'Baby & Nursery | Alaya Insider',
  seo_description:
    'Baby and nursery products at Alaya Insider: clothes, sleep and feeding essentials, chosen for ' +
    'quality, thoughtful design and everyday use.',
  sort_order: 16,
};

export interface EnsuredCategory {
  slug: string;
  created: boolean;
}

/**
 * Create the department if it is absent. Returns whether this call created it.
 * The caller owns the database handle and (on a fresh host) has already run the
 * taxonomy pass, so `parent_id` is NULL = a top-level department.
 */
export function ensureOwnerRequestedCategories(db: any): EnsuredCategory[] {
  const row = db.prepare('SELECT id, owner_edited FROM categories WHERE slug = ?').get(SLUG) as
    | { id: string; owner_edited?: number }
    | undefined;
  if (row) {
    // Exists. If it was born here it is already owner-owned; if the owner has
    // since edited it, the row is his twice over. Either way: hands off.
    if (Number(row.owner_edited) !== 1) {
      try {
        db.prepare('UPDATE categories SET owner_edited = 1 WHERE id = ?').run(row.id);
      } catch {
        /* pre-migration host: the adoption pass will adopt-or-create next boot */
      }
    }
    return [{ slug: SLUG, created: false }];
  }

  db.prepare(
    `INSERT INTO categories
       (id, name, slug, description, image, image_source, parent_id, sort_order,
        is_featured, seo_title, seo_description, show_in_nav, owner_edited)
     VALUES (?, ?, ?, ?, '', '', NULL, ?, 0, ?, ?, 1, 1)`,
  ).run(
    randomUUID(),
    DEPARTMENT.name,
    SLUG,
    DEPARTMENT.description,
    DEPARTMENT.sort_order,
    DEPARTMENT.seo_title,
    DEPARTMENT.seo_description,
  );
  // Deterministic order: the department takes sort 16 (right after the plan's
  // 15); the parked-legacy anchor — pure level-0 storage, never rendered — moves
  // behind it so the parentless order is never a tie. Idempotent: later boots
  // find 17 and leave it.
  db.prepare("UPDATE categories SET sort_order = 17 WHERE slug = '__parked-legacy__' AND sort_order < 17").run();
  return [{ slug: SLUG, created: true }];
}

export const OWNER_REQUESTED_CATEGORY_COPY = DEPARTMENT;
