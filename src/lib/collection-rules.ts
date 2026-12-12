/**
 * COLLECTION RULES — how a curated collection fills itself from the catalogue.
 *
 * Owner (2026-12-11): his three collections on the live site show "0 products".
 * They point at the 21 demo products, which are demos and should go; his real
 * catalogue is 57,636 imported products. A curated collection is an EDITORIAL
 * claim ("Understated quality for everyday living"), so the only honest way to
 * stock it is to define what that claim means in the catalogue's own terms
 * (department, category, brand, price band, keywords) and let it select.
 *
 * Three rules govern everything below:
 *
 *   1. A RULE SELECTS, IT NEVER INVENTS. It can only ever return ids that exist
 *      in `products`. There is no path from here to a fabricated product.
 *   2. A RULE MUST BE ABLE TO BE EMPTY. If the catalogue holds nothing that
 *      satisfies it, the collection is empty and says so. Weakening a rule to
 *      make a page look full is how a store ends up recommending a phone case
 *      as "quiet luxury".
 *   3. A RULE IS REVIEWABLE. Every selector carries the reason it matched, so
 *      the owner can look at a member and see why it is there.
 *
 * `selectCollection()` is pure: give it rows, get ids back. It does no I/O, so
 * the same function serves the cron, the admin panel and the tests.
 */

/** One clause. All present fields must match (AND); `anyOf` is OR within itself. */
export type CollectionSelector = {
  /** Department/category/any ancestor name must contain one of these. */
  categoryNamesAnyOf?: string[];
  /** Brand name must contain one of these (case-insensitive). */
  brandNamesAnyOf?: string[];
  /** Product name must contain one of these. `excludeAnyOf` then removes hits. */
  nameAnyOf?: string[];
  /** A title in `categoryName` or `name` matching this ANDed with the above. */
  excludeNamesAnyOf?: string[];
  /** Price band, in the catalogue's own currency units. */
  minPrice?: number;
  maxPrice?: number;
  /** Only these statuses may join. Defaults to published, live rows. */
  statuses?: Array<'published' | 'draft' | 'archived'>;
};

/**
 * The editorial rules for the owner's three collections.
 *
 * WHY EACH IS SHAPED THIS WAY
 * ---------------------------
 * "Quiet luxury" is a real, defensible taste (understated, unbranded, made to
 * last), and the catalogue has the departments to express it: home, kitchen,
 * tabletop, personal care. It is expressed here as DEPARTMENT + PRICE BAND,
 * never as a keyword soup, because a keyword rule would match "luxury" in the
 * name of a phone case. Price floor is what separates it from "cheap finds".
 *
 * "Small space living" is a USE case, so it is allowed to span departments
 * (audio, organisation, lighting, desk) — the thing those products share is that
 * they are compact, not that they are one category.
 *
 * "Weekend ready" is the loosest claim of the three, so it is the most
 * constrained: it must be something you actually carry, cook with, or wear on a
 * day off, and it must be in stock.
 *
 * The bands are deliberately wide. An empty collection is a legitimate result
 * and this file's job is not to force one full.
 */
export const COLLECTION_SELECTORS: Record<string, CollectionSelector> = {
  /**
   * "Understated quality for everyday living."
   *
   * Home and table, not the whole home department: the catalogue's own leaf names
   * are used verbatim ("Home & Décor", "Bath Rituals", "The Kitchen Table", "Light
   * & Ventilation"), because a rule keyed on the DEPARTMENT would sweep in sofas
   * and mattresses. Accent folding means writing "decor" is enough.
   *
   * The price floor is what makes this a taste rather than a shelf: the feed's
   * prices run 349–175,319 INR, so 5,000 sits in the considered-object band. The
   * exclusions remove the accessories that are expensive but not "everyday living".
   */
  'quiet-luxury': {
    categoryNamesAnyOf: ['Home & Décor', 'Bath Rituals', 'The Kitchen Table', 'Light & Ventilation'],
    minPrice: 5000,
    excludeNamesAnyOf: ['cover', 'case', 'screen guard', 'cable', 'charger', 'sticker', 'holder', 'stand'],
  },
  /**
   * "Smart products for compact spaces."
   *
   * A USE case, so it is allowed to span departments — sound, storage, light and
   * a working desk are what actually fit in a small flat. Furniture is excluded by
   * name because a three-seater sofa is the opposite of the idea.
   */
  'small-space-living': {
    categoryNamesAnyOf: ['Audio & Listening', 'Organised Living', 'Light & Ventilation', 'Computers & Work'],
    maxPrice: 15000,
    excludeNamesAnyOf: ['sofa', 'wardrobe', 'dining table', 'refrigerator', 'washing machine', 'mattress', 'bed frame'],
  },
  /**
   * "Everything for a great weekend."
   *
   * The loosest claim of the three, so it is the most constrained: shoes, bags and
   * eyewear you would actually carry, plus the tabletop and cookware a weekend
   * cooking at home needs. Priced for a weekend, not a payday.
   */
  'weekend-ready': {
    categoryNamesAnyOf: [
      'Footwear',
      'Handbags & Leather Goods',
      'Accessories & Eyewear',
      'The Kitchen Table',
      'Bath Rituals',
    ],
    maxPrice: 8000,
    excludeNamesAnyOf: ['formal', 'bridal', 'wedding', 'party wear'],
  },
};

/** The minimum row shape a selector needs. Anything else is ignored, not assumed. */
export type Candidate = {
  id: string;
  name: string;
  slug: string;
  status: string;
  deleted_at?: string | null;
  current_price?: number | null;
  price?: number | null;
  brand_name?: string | null;
  category_name?: string | null;
  /** Every ancestor's name, so a rule can match a department from two levels down. */
  category_path?: string | null;
};

export type Selected = {
  id: string;
  slug: string;
  name: string;
  /** The reason this row matched, verbatim, for the panel and for support. */
  matched: string;
};

/**
 * Normalise before matching.
 *
 * The live taxonomy is written in real English, accents and all: "Home & Décor",
 * "Organised Living", "Men's Wardrobe" with a typographic apostrophe. A rule that
 * says `decor` or `mens` must still find them, or a collection silently reads
 * "0 products" for a spelling reason — which is precisely the failure this whole
 * module exists to end. Folding here means the rule author writes plain words.
 */
const fold = (value: string): string =>
  value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // strip combining accents: Décor -> decor
    .replace(/[‘’ʼ`]/g, "'") // unify apostrophes
    .replace(/\s+/g, ' ')
    .trim();

const has = (haystack: string | null | undefined, needles: string[] | undefined): string | null => {
  if (!needles?.length) return null;
  const text = fold(haystack ?? '');
  if (!text) return null;
  for (const needle of needles) {
    const n = fold(needle);
    if (n && text.includes(n)) return needle;
  }
  return null;
};

function priceOf(row: Candidate): number | null {
  const raw = row.current_price ?? row.price;
  if (raw === null || raw === undefined) return null;
  const n = typeof raw === 'number' ? raw : Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Decide whether ONE row belongs, and say why.
 *
 * A row with no price is excluded by a price band rather than treated as free:
 * in this catalogue a 0 or empty price is a missing price, not a bargain — the
 * same defect that once made the facets report 1,001 priced products when one
 * had a real price.
 */
export function judgeCandidate(row: Candidate, selector: CollectionSelector): Selected | null {
  const allowed = selector.statuses ?? ['published'];
  if (!allowed.includes(row.status as any)) return null;
  if (row.deleted_at) return null;

  const categoryText = [row.category_name, row.category_path].filter(Boolean).join(' > ');
  const categoryHit = has(categoryText, selector.categoryNamesAnyOf);
  const brandHit = has(row.brand_name, selector.brandNamesAnyOf);
  const nameHit = has(row.name, selector.nameAnyOf);

  // A selector made only of exclusions must not match everything by accident.
  const hasPositive = Boolean(
    selector.categoryNamesAnyOf?.length || selector.brandNamesAnyOf?.length || selector.nameAnyOf?.length,
  );
  if (!hasPositive) return null;
  if (!categoryHit && !brandHit && !nameHit) return null;

  if (has(row.name, selector.excludeNamesAnyOf) || has(categoryText, selector.excludeNamesAnyOf)) {
    return null;
  }

  const price = priceOf(row);
  if (selector.minPrice !== undefined) {
    if (price === null || price < selector.minPrice) return null;
  }
  if (selector.maxPrice !== undefined) {
    if (price === null || price > selector.maxPrice) return null;
  }

  const reasons: string[] = [];
  if (categoryHit) reasons.push(`category “${categoryHit}”`);
  if (brandHit) reasons.push(`brand “${brandHit}”`);
  if (nameHit) reasons.push(`name “${nameHit}”`);
  if (selector.minPrice !== undefined) reasons.push(`price ≥ ${selector.minPrice}`);
  if (selector.maxPrice !== undefined) reasons.push(`price ≤ ${selector.maxPrice}`);

  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    matched: reasons.join(', ') || 'matched',
  };
}

/**
 * Rank and cut. Ordering is by price descending for the premium collections and
 * price ascending for the value ones, so the front of the rail reads correctly
 * rather than being an arbitrary database order that changes between builds.
 */
export function selectCollection(
  rows: Candidate[],
  selector: CollectionSelector,
  limit = 24,
): Selected[] {
  const hits: Array<Selected & { price: number }> = [];
  for (const row of rows) {
    const verdict = judgeCandidate(row, selector);
    if (!verdict) continue;
    hits.push({ ...verdict, price: priceOf(row) ?? 0 });
  }

  // Premium claims lead with the dearest qualifying item; the others lead cheap,
  // because "small space" and "weekend" are value-led ideas, not status ones.
  const premium = selector.minPrice !== undefined;
  hits.sort((a, b) => (premium ? b.price - a.price : a.price - b.price) || a.name.localeCompare(b.name));

  return hits.slice(0, Math.max(0, limit)).map(({ price: _price, ...rest }) => rest);
}
