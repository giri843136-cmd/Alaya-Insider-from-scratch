import { PARKED_ANCHOR } from '@/lib/taxonomy-v1';

/**
 * THE PARKED ANCHOR IS STORAGE, NOT A DEPARTMENT.
 *
 * Owner question, 2026-12-01 ("make sure my website passes all questions"):
 * `/api/categories` — the PUBLIC projection — was returning the parked anchor
 * and its 25 legacy children, so any client reading the API could see internal
 * bookkeeping labelled "Legacy Storage (Parked)". The storefront never linked it
 * and `/category/__parked-legacy__` correctly answered 404, so the UI looked
 * fine while the API told a different story.
 *
 * One predicate, used wherever a public list of categories is built: the anchor
 * and everything filed under it, at any depth.
 */
type CategoryLike = { id: string; slug: string; parent_id: string | null };

export function withoutParkedSubtree<T extends CategoryLike>(rows: T[]): T[] {
  const anchor = rows.find((row) => row.slug === PARKED_ANCHOR);
  if (!anchor) return rows;

  const hidden = new Set<string>([anchor.id]);
  let grew = true;
  // Depth-independent: the legacy rows hang one level down today, but nothing
  // here should depend on that staying true.
  while (grew) {
    grew = false;
    for (const row of rows) {
      if (row.parent_id && hidden.has(row.parent_id) && !hidden.has(row.id)) {
        hidden.add(row.id);
        grew = true;
      }
    }
  }
  return rows.filter((row) => !hidden.has(row.id));
}
