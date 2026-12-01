/**
 * THREE LEVELS, THREE WORDS (owner, 2026-12-01).
 *
 * "in admin pannel i cant see the word department instead its showing as
 * Category ... instead of Category its showing as Subcategory ... and i cant
 * see orginal Subcategory."
 *
 * He is describing the product editor's two dropdowns. The site's taxonomy has
 * three levels — department → category → subcategory (the Categories screen
 * already counts them that way) — but the editor showed two, labelled one level
 * too low, so the real subcategory (level 3) could not be chosen at all.
 *
 * WHY THIS IS A HELPER AND NOT FOUR LINES INSIDE THE COMPONENT: the product row
 * only has TWO slots (`category_id`, `subcategory_id`), and the rows already in
 * the catalogue use them in the older shape — category_id = the DEPARTMENT,
 * subcategory_id = the CATEGORY. Reading either shape back into the three
 * dropdowns has to be exact, or opening an old product would silently relabel
 * its department as a category and its category as a subcategory. That reading
 * rule is the thing worth testing, so it lives here, pure, with no React.
 *
 * WHAT IS STORED NOW: the two slots mean what their names say — `category_id` is
 * the level-2 CATEGORY, `subcategory_id` is the level-3 SUBCATEGORY (optional).
 * The department is not a column: it is the category's own parent, and the
 * existing read paths already work that way —
 *   • a department page lists a product through `category_id IN (its children)`,
 *   • a category page through `category_id = ?`,
 *   • a subcategory page through `subcategory_id = ?`,
 *   • display uses `COALESCE(subcategory_id, category_id)`.
 * So a product in the deepest level shows up on all three pages, which is the
 * point of choosing three levels.
 *
 * THE ONE EXCEPTION — a row whose stored pair is untouched keeps its old pair
 * verbatim (see `composeTaxonomy`). Re-writing an old pair into the new shape
 * can move a product off the department page it currently sits on (some legacy
 * rows point at a category that was later re-homed under the parked anchor), and
 * nothing in this task is worth losing a listing over. The pair only changes
 * when he changes the chain.
 */

export interface TaxonomyNode {
  id: string;
  name: string;
  parent_id: string | null;
  slug?: string | null;
  sort_order?: number | null;
}

export interface TaxonomyTriple {
  department: string;
  category: string;
  subcategory: string;
}

/** Storage, not a department: the legacy anchor that parks retired rows. */
export const PARKED_SLUG = '__parked-legacy__';

export const EMPTY_TRIPLE: TaxonomyTriple = { department: '', category: '', subcategory: '' };

export function indexTaxonomy(nodes: TaxonomyNode[] | null | undefined): Map<string, TaxonomyNode> {
  const map = new Map<string, TaxonomyNode>();
  for (const node of nodes || []) {
    if (node && typeof node.id === 'string') map.set(node.id, node);
  }
  return map;
}

const byName = (a: TaxonomyNode, b: TaxonomyNode) => a.name.localeCompare(b.name);

/** Level 1 — parentless rows, minus the storage anchor. */
export function departments(nodes: TaxonomyNode[] | null | undefined): TaxonomyNode[] {
  return (nodes || [])
    .filter((n) => !n.parent_id && n.slug !== PARKED_SLUG)
    .sort(byName);
}

/** Direct children of one node, by name. */
export function childrenOf(nodes: TaxonomyNode[] | null | undefined, parentId: string): TaxonomyNode[] {
  if (!parentId) return [];
  return (nodes || []).filter((n) => n.parent_id === parentId).sort(byName);
}

/**
 * The non-anchor chain above a node, root first, the node itself last.
 * A node parked under the legacy anchor is its own root — the anchor is storage,
 * not a level, so nothing ever selects it as a department.
 */
function levelsOf(id: string, byId: Map<string, TaxonomyNode>): TaxonomyNode[] {
  const chain: TaxonomyNode[] = [];
  let current = byId.get(id);
  const seen = new Set<string>();
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    chain.unshift(current);
    if (!current.parent_id) break;
    const parent = byId.get(current.parent_id);
    if (!parent || parent.slug === PARKED_SLUG) break;
    current = parent;
  }
  return chain;
}

/**
 * Read the stored pair into the three dropdown values.
 *
 *   both set, and `category_id` is a DEPARTMENT  → the legacy pair:
 *        department = category_id, category = subcategory_id, subcategory = ''
 *   both set, and `category_id` is a real category → the present shape:
 *        department = its department, category = category_id,
 *        subcategory = subcategory_id when it hangs under that category
 *   one set → walk its own chain, so a lone department, category or subcategory
 *        lands in the right dropdown instead of the first one.
 */
export function splitTaxonomy(
  categoryId: string | null | undefined,
  subcategoryId: string | null | undefined,
  nodes: TaxonomyNode[] | null | undefined,
): TaxonomyTriple {
  const byId = indexTaxonomy(nodes);
  const cat = categoryId ? byId.get(categoryId) : undefined;
  const sub = subcategoryId ? byId.get(subcategoryId) : undefined;

  if (cat && sub) {
    const catLevels = levelsOf(cat.id, byId);
    if (catLevels.length <= 1) {
      return { department: cat.id, category: sub.id, subcategory: '' };
    }
    return {
      department: catLevels[0].id,
      category: cat.id,
      subcategory: sub.parent_id === cat.id ? sub.id : '',
    };
  }

  const only = cat || sub;
  if (!only) return { ...EMPTY_TRIPLE };
  const levels = levelsOf(only.id, byId);
  return {
    department: levels[0]?.id || '',
    category: levels[1]?.id || '',
    subcategory: levels[2]?.id || '',
  };
}

/**
 * Turn the three dropdowns back into the two stored columns.
 *
 * `original` is the pair the form was loaded with. An untouched pair is kept
 * exactly as stored (see the header note); anything else is written in the
 * present shape: the category in `category_id`, the subcategory — if one was
 * chosen — in `subcategory_id`. A department with no category below it still
 * lands in `category_id`, which is what the catalogue has always done for rows
 * that only sit in a department.
 */
export function composeTaxonomy(
  triple: TaxonomyTriple,
  nodes: TaxonomyNode[] | null | undefined,
  original: { category_id?: string | null; subcategory_id?: string | null },
): { category_id: string; subcategory_id: string } {
  const before = splitTaxonomy(original.category_id, original.subcategory_id, nodes);
  const untouched =
    before.department === triple.department &&
    before.category === triple.category &&
    before.subcategory === triple.subcategory;

  if (untouched) {
    return {
      category_id: original.category_id || '',
      subcategory_id: original.subcategory_id || '',
    };
  }

  return {
    category_id: triple.category || triple.department || '',
    subcategory_id: triple.subcategory || '',
  };
}
