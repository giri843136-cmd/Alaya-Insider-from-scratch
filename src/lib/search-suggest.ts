import { parseBudget } from './search-budget';
/**
 * SEARCH SUGGESTIONS — the ranking brain behind the header autocomplete.
 *
 * 2026-11-26 (owner request: "Amazon-style live autocomplete"). This module is
 * pure: it receives a snapshot of the PUBLIC catalogue and a query, and returns
 * typed, ranked, de-duplicated suggestions. No database, no React, no fetch —
 * so every rule below is unit-testable and the same code can run in the client
 * (against the prefetched index) and on the server (against fresh data).
 *
 * Ranking follows the owner's priority list, in order:
 *   1 exact product name · 2 exact brand · 3 product prefix · 4 brand prefix ·
 *   5 category prefix · 6 subcategory · 7 collection · 8 published article ·
 *   9 partial text · 10 fuzzy spelling.
 *
 * Hard rules:
 *   - Never invent a product, brand, category, collection or article. Every
 *     row's href is derived from a real record passed in.
 *   - Only published rows reach this function (the loader filters; the route
 *     never queries unpublished data).
 *   - No duplicate destinations, and no two rows with the same visible label.
 *   - Precision over quantity: at most 8 rows, and a weak fuzzy match never
 *     outranks an exact or prefix match.
 */
import { boundedDamerauLevenshtein, foldQueryWords, foldWords, matchScore } from './fuzzy-match';
import { normalizeSearchInput } from './search-input';
import { collapseSynonymousWords } from './search-synonyms';
import { expandSearchAliases } from './search-aliases';
import { railLabel } from './rail-product';
import { authoredSearchShelf, autocompleteTypeAlternatives, productTypeIntent, productTypeMatchesName } from './product-search-relevance';

export type SuggestionType =
  | 'product'
  | 'brand'
  | 'category'
  | 'collection'
  | 'article'
  | 'comparison'
  | 'phrase'
  | 'query';

export interface Suggestion {
  type: SuggestionType;
  /** The text shown and highlighted. */
  label: string;
  /** Small line under the label: "Product · Muji", "Department", … */
  sublabel?: string;
  /** Where selecting it goes. Always a real, existing route. */
  href: string;
  /** Ranking score; higher is better. Exposed for tests and debugging. */
  score: number;
}

export interface SuggestProduct {
  name: string;
  slug: string;
  brand_name?: string | null;
  category_name?: string | null;
  category_slug?:string|null;
  category_parent_slug?:string|null;
  /** Department slug — used only to scope suggestions when the visitor narrowed the search. */
  department_slug?: string | null;
}

export interface SuggestCatalog {
  products: SuggestProduct[];
  brands: { name: string; slug: string }[];
  categories: { name: string; slug: string; parent_name?: string | null; parent_slug?: string | null; is_department?: boolean }[];
  collections: { name: string; slug: string }[];
  articles: { title: string; slug: string }[];
  /** Head-to-head pages (published only): "Beoplay H95 vs Beoplay EX". */
  comparisons?: { title: string; slug: string }[];
}

export interface SuggestResult {
  suggestions: Suggestion[];
  /** "Did you mean …?" — a corrected query, never applied silently. */
  didYouMean: string | null;
  /** The query as the engine understood it (trimmed, collapsed, capped). */
  query: string;
}

export interface SuggestOptions {
  limit?: number;
  /** Department slug from the header's scope dropdown. */
  dept?: string | null;
  /** Turn the fuzzy tier off entirely (used for the 1-character case). */
  fuzzy?: boolean;
}

const MAX_SUGGESTIONS = 8;
/** Below this length a typo-tolerant pass is meaningless and costly. */
const FUZZY_MIN_LENGTH = 4;

/** Lowercase, strip the apostrophes people actually type, collapse spaces. */
function fold(value: string): string {
  return String(value || '')
    .toLowerCase()
    .replace(/[\u2019']/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Does `text` contain `needle` at a word boundary (Amazon-style contains)? */
function containsAtWordStart(text: string, needle: string): boolean {
  if (!needle) return false;
  const folded = fold(text);
  let at = folded.indexOf(needle);
  while (at >= 0) {
    if (at === 0 || /[\s\-&/]/.test(folded[at - 1])) return true;
    at = folded.indexOf(needle, at + 1);
  }
  return false;
}

export function suggestionHref(type: SuggestionType, slugOrQuery: string): string {
  switch (type) {
    case 'product':
      return `/product/${slugOrQuery}`;
    case 'brand':
      return `/brand/${slugOrQuery}`;
    case 'category':
      return `/category/${slugOrQuery}`;
    case 'collection':
      return `/collections/${slugOrQuery}`;
    case 'article':
      return `/journal/${slugOrQuery}`;
    case 'comparison':
      return `/compare/${slugOrQuery}`;
    case 'phrase':
    case 'query':
      return `/search?q=${encodeURIComponent(slugOrQuery)}`;
  }
}

/**
 * The main entry point. `rawQuery` may be anything a browser can produce —
 * empty, spaces, 500 characters, emoji, SQL-looking text. It is normalised the
 * same way the search page normalises it, and the visitor's spelling is never
 * rewritten here (a correction is offered separately as `didYouMean`).
 */
export function buildSuggestions(
  catalog: SuggestCatalog,
  rawQuery: string,
  options: SuggestOptions = {},
): SuggestResult {
  const limit = Math.min(Math.max(options.limit ?? MAX_SUGGESTIONS, 1), MAX_SUGGESTIONS);
  const { query } = normalizeSearchInput(rawQuery);
  if (!query) return { suggestions: [], didYouMean: null, query: '' };

  if (parseBudget(query)) {
    const href = suggestionHref('query', query) + (options.dept ? '&dept=' + encodeURIComponent(options.dept) : '');
    return {query, suggestions:[{type:'query', label:query, sublabel:'Search by budget', href, score:5}], didYouMean:null};
  }
  const needle = fold(expandSearchAliases(query));
  const matchQuery = collapseSynonymousWords(expandSearchAliases(query));
  const productNeedle = fold(matchQuery);
  const exactShelf=authoredSearchShelf(matchQuery);
  const typeIntent = productTypeIntent(matchQuery);
  const fuzzyTypeIntent = productTypeIntent(matchQuery, true);
  // "Bang & Olufsen" must match the way people type it: "bang olufsen".
  const compactNeedle = foldWords(expandSearchAliases(query)).join(' ');
  const compact = (text: string) => foldWords(text).join(' ');
  const dept = (options.dept || '').trim();
  // The same exact department subtree as the SQL result grid. Do not
  // widen a real scoped query using similar category names ("travel" in a
  // homeware label) or products with an unknown parent.
  const bySlug = new Map(catalog.categories.map(c => [c.slug,c]));
  const byName = new Map(catalog.categories.map(c => [c.name,c]));
  const knowsDept = Boolean(dept && bySlug.get(dept)?.is_department !== false && bySlug.has(dept) && !bySlug.get(dept)?.parent_name);
  const inScope = (slug: string) => {
    let cat = bySlug.get(slug);
    const seen = new Set<string>();
    while (cat && !seen.has(cat.slug)) {
      if (cat.slug === dept) return true;
      seen.add(cat.slug);
      cat = cat.parent_slug ? bySlug.get(cat.parent_slug) : cat.parent_name ? byName.get(cat.parent_name) : undefined;
    }
    return false;
  };
  const departmentProducts = knowsDept ? catalog.products.filter(p => p.department_slug === dept) : catalog.products;
  const scopedProducts=exactShelf?departmentProducts.filter(p=>p.category_slug===exactShelf.slug&&p.category_name===exactShelf.name&&p.department_slug===exactShelf.departmentSlug):departmentProducts;
  const matches = (q: string, p: SuggestProduct, fuzzy = false) => productTypeMatchesName(q, p.name, p.brand_name, fuzzy, q, p.category_name,false,{categorySlug:p.category_slug,parentSlug:p.category_parent_slug,departmentSlug:p.department_slug});
  // An unfinished class is a different situation from a submitted query.
  // Verify every proposed class alternative against a published product in
  // scope. This turns "blue je" into a real, concise search phrase and
  // prevents jewellery headpieces monopolising "headp" when headphones exist.
  const alternatives = (exactShelf?[]:autocompleteTypeAlternatives(matchQuery)).filter(q => scopedProducts.some(p => matches(q,p)));
  const completedProduct = (p: SuggestProduct) => alternatives.some(q => matches(q,p));
  const products = scopedProducts.filter((p) => alternatives.length ? completedProduct(p) : matches(matchQuery,p));
  const fuzzyProducts = scopedProducts.filter((p) => alternatives.length ? completedProduct(p) : matches(matchQuery,p,true));
  const scopedBrands = knowsDept || typeIntent || exactShelf
    ? catalog.brands.filter(b => (!knowsDept && fold(b.name) === needle) || products.some(p => fold(p.brand_name || '') === fold(b.name)))
    : catalog.brands;
  const baseScopedCategories = knowsDept ? catalog.categories.filter(c => inScope(c.slug)) : catalog.categories;
  const scopedCategories = exactShelf?baseScopedCategories.filter(c=>c.slug===exactShelf.slug&&c.name===exactShelf.name&&c.parent_slug===exactShelf.parentSlug&&bySlug.get(exactShelf.parentSlug)?.parent_slug===exactShelf.departmentSlug):fuzzyTypeIntent?.excluded.length
    ? baseScopedCategories.filter(category => {
        // Broad category labels may name a compatibility use rather than the
        // requested class (Phone Protection & Charging is not a phone).
        const kind = fuzzyTypeIntent.type[0];
        if (['phone','camera','tablet','tv','laptop'].includes(kind) && /\b(protection|charging|accessories|bags|cases|mounts)\b/i.test(category.name)) return false;
        if (kind === 'dress' && /pretend play|dress[- ]up/i.test(category.name)) return false;
        return productTypeMatchesName(matchQuery, category.name, null, true, query, category.name, true);
      })
    : baseScopedCategories;

  const candidates: Suggestion[] = [];
  const push = (s: Suggestion) => candidates.push(s);
  for (const phrase of alternatives) {
    push({type:'phrase', label:phrase, sublabel:'Search', href:suggestionHref('phrase',phrase), score:105});
  }

  // ── 1 exact product name · 3 product prefix · 9 partial ──────────────────
  for (const product of products) {
    const name = fold(product.name);
    if (!name) continue;
    const cname = compact(product.name);
    const sublabel = product.brand_name ? `${product.brand_name}` : undefined;
    let score = 0;
    if (name === needle || (compactNeedle && cname === compactNeedle)) score = 100;
    else if (name.startsWith(needle) || (compactNeedle && cname.startsWith(compactNeedle))) score = 90 - Math.min(4, Math.abs(cname.length - compactNeedle.length)); // 86–90
    else if (containsAtWordStart(name, productNeedle)) score = 50;
    else if (exactShelf) score=54;
    else if (alternatives.length && completedProduct(product)) score = 54;
    else if (typeIntent && productTypeMatchesName(matchQuery, product.name, product.brand_name, false, query, product.category_name,false,{categorySlug:product.category_slug,parentSlug:product.category_parent_slug,departmentSlug:product.department_slug})) score = 53;
    else if (foldWords(matchQuery).length > 1 && foldWords(matchQuery).every((word) => foldWords(product.name).some((token) => token.startsWith(word)))) score = 52;
    else continue;
    push({
      type: 'product',
      label: railLabel(product.name),
      sublabel,
      href: suggestionHref('product', product.slug),
      score,
    });
  }

  // ── 2 exact brand · 4 brand prefix ───────────────────────────────────────
  for (const brand of scopedBrands) {
    const name = fold(brand.name);
    const cname = compact(brand.name);
    if (name === needle || (compactNeedle && cname === compactNeedle)) push({ type: 'brand', label: brand.name, sublabel: 'Brand', href: suggestionHref('brand', brand.slug), score: 95 });
    else if (name.startsWith(needle) || (compactNeedle && cname.startsWith(compactNeedle))) push({ type: 'brand', label: brand.name, sublabel: 'Brand', href: suggestionHref('brand', brand.slug), score: 84 - Math.min(4, Math.abs(cname.length - compactNeedle.length)) }); // 80–84
    else if (needle.length >= 3 && containsAtWordStart(name, needle)) push({ type: 'brand', label: brand.name, sublabel: 'Brand', href: suggestionHref('brand', brand.slug), score: 45 });
  }

  // ── 5 category prefix · 6 subcategory ────────────────────────────────────
  for (const category of scopedCategories) {
    const name = fold(category.name);
    const cname = compact(category.name);
    const isDepartment = category.is_department !== false && !category.parent_name;
    const prefixScore = isDepartment ? 78 : 74;
    if (name.startsWith(needle) || (compactNeedle && cname.startsWith(compactNeedle))) {
      push({
        type: 'category',
        label: category.name,
        sublabel: isDepartment ? 'Department' : 'Category',
        href: suggestionHref('category', category.slug),
        score: prefixScore - Math.min(4, name.length - needle.length),
      });
    } else if (needle.length >= 3 && containsAtWordStart(name, needle)) {
      push({
        type: 'category',
        label: category.name,
        sublabel: isDepartment ? 'Department' : 'Category',
        href: suggestionHref('category', category.slug),
        score: 44,
      });
    }
  }

  // ── 7 collection ─────────────────────────────────────────────────────────
  for (const collection of catalog.collections) {
    const name = fold(collection.name);
    if (name.startsWith(needle) || (needle.length >= 3 && containsAtWordStart(name, needle))) {
      push({
        type: 'collection',
        label: collection.name,
        sublabel: 'Collection',
        href: suggestionHref('collection', collection.slug),
        score: name.startsWith(needle) ? 66 : 42,
      });
    }
  }

  // ── 8 published article ──────────────────────────────────────────────────
  for (const article of catalog.articles) {
    const title = fold(article.title);
    if (title.startsWith(needle) || (needle.length >= 3 && containsAtWordStart(title, needle))) {
      push({
        type: 'article',
        label: article.title,
        sublabel: 'Guide',
        href: suggestionHref('article', article.slug),
        score: title.startsWith(needle) ? 60 : 40,
      });
    }
  }

  // ── 8b published comparison (a head-to-head page, not an article) ────────
  for (const comparison of catalog.comparisons ?? []) {
    const title = fold(comparison.title);
    if (title.startsWith(needle) || (needle.length >= 3 && containsAtWordStart(title, needle))) {
      push({
        type: 'comparison',
        label: comparison.title,
        sublabel: 'Comparison',
        href: suggestionHref('comparison', comparison.slug),
        score: title.startsWith(needle) ? 58 : 38,
      });
    }
  }

  const ranked = dedupe(candidates).sort((a, b) => b.score - a.score || a.label.localeCompare(b.label));
  // ── MIXED, LIKE A STOREFRONT (owner, 2026-11-27) ─────────────────────────
  //
  // "if user press B on search it should give some suggestions like beauty and
  // catagery name or sub catagery name … like a amazon but its not working."
  //
  // They were right: a bare `slice(0, limit)` on score handed all eight rows to
  // products — every product whose name starts with "b" scores 86, a department
  // scores 78 — so typing "B" showed eight Bang & Olufsen items and never
  // "Beauty & Personal Care". The ranking was fine; the LIST was the defect. A
  // single type could monopolise the whole dropdown.
  //
  // So the list is now mixed by construction: departments/categories and brands
  // are guaranteed slots, no type may fill every row, and on a one- or two-letter
  // query the groups are ordered the way a shopper reads them (department →
  // category → brand → product) instead of strictly by score.
  // Reserve the shopper's own search path even on a dense product query.
  const ownSlot = limit > 1 && !ranked.some(s => fold(s.label) === needle) ? 1 : 0;
  const room = limit - ownSlot;
  const alternativeRows = ranked.filter(s=>s.type==='phrase' && s.score===105).slice(0, Math.min(2,room));
  const top = [...alternativeRows, ...mixSuggestions(ranked.filter(s => !alternativeRows.includes(s) && !(s.type==='phrase' && s.score===105)), room-alternativeRows.length, needle.length<=2)];

  // ── 10 fuzzy spelling, only when nothing better exists ───────────────────
  let didYouMean: string | null = alternatives[0] && !fold(alternatives[0]).startsWith(needle) ? alternatives[0] : null;
  const fuzzyAllowed = !exactShelf && options.fuzzy !== false && needle.length >= FUZZY_MIN_LENGTH && top.filter((s) => s.score >= 40).length === 0;
  if (fuzzyAllowed) {
    const fuzzy = fuzzyTier({ ...catalog, brands: scopedBrands, categories: scopedCategories }, fuzzyProducts, matchQuery, Math.max(0,room-top.length));
    const seenHref = new Set(top.map((s) => s.href));
    const seenLabel = new Set(top.map((s) => fold(s.label)));
    for (const row of fuzzy.suggestions) {
      if (seenHref.has(row.href) || seenLabel.has(fold(row.label))) continue;
      seenHref.add(row.href);
      seenLabel.add(fold(row.label));
      top.push(row);
    }
    didYouMean = fuzzy.correction;
  }

  // ── Type 3: a real catalogue phrase, then the honest "search this" row ──
  if (top.length < room && !alternatives.length) {
    const phrase = phraseSuggestion({ ...catalog, products, categories: scopedCategories }, needle, top);
    if (phrase) top.push(phrase);
  }
  const labelsShown = new Set(top.map((s) => fold(s.label)));
  if (top.length < limit && !labelsShown.has(needle)) {
    // The visitor's own words, always reachable — nothing is silently rewritten.
    top.push({ type: 'query', label: query, sublabel: 'Search', href: suggestionHref('query', query), score: 5 });
  }

  return { suggestions: top.slice(0, limit), didYouMean, query };
}

/** Same destination or same visible text twice is a bug, not a feature. */
function dedupe(rows: Suggestion[]): Suggestion[] {
  const byHref = new Set<string>();
  const byLabel = new Set<string>();
  const out: Suggestion[] = [];
  for (const row of rows) {
    const label = fold(row.label);
    if (byHref.has(row.href) || byLabel.has(label)) continue;
    byHref.add(row.href);
    byLabel.add(label);
    out.push(row);
  }
  return out;
}

/**
 * GUARANTEED SLOTS PER TYPE, and a storefront reading order on short queries.
 *
 * Without this, one product prefix ("b") consumed the entire dropdown and the
 * department the visitor was actually looking for never appeared.
 */
const TYPE_QUOTA: Record<Suggestion['type'], number> = {
  category: 3,
  brand: 2,
  product: 4,
  collection: 1,
  article: 1,
  comparison: 1,
  phrase: 1,
  query: 1,
};

/** How a shopper reads a list: the shelf, then the brand, then the item. */
const TYPE_ORDER: Record<Suggestion['type'], number> = {
  category: 0,
  brand: 1,
  product: 2,
  collection: 3,
  article: 4,
  comparison: 5,
  phrase: 6,
  query: 7,
};

export function mixSuggestions(ranked: Suggestion[], limit: number, shortQuery: boolean): Suggestion[] {
  const queue = shortQuery
    ? [...ranked].sort(
        (a, b) => TYPE_ORDER[a.type] - TYPE_ORDER[b.type] || b.score - a.score || a.label.localeCompare(b.label),
      )
    : ranked;

  const picked: Suggestion[] = [];
  const counts = new Map<Suggestion['type'], number>();
  const deferred: Suggestion[] = [];

  for (const row of queue) {
    const cap = TYPE_QUOTA[row.type] ?? 1;
    const used = counts.get(row.type) ?? 0;
    if (picked.length < limit && used < cap) {
      picked.push(row);
      counts.set(row.type, used + 1);
    } else {
      deferred.push(row);
    }
  }
  // Spare slots go to the best remaining rows, whatever their type.
  for (const row of deferred) {
    if (picked.length >= limit) break;
    if (!shortQuery && row.type === 'product') continue;
    picked.push(row);
  }

  return shortQuery
    ? picked.sort((a, b) => TYPE_ORDER[a.type] - TYPE_ORDER[b.type] || b.score - a.score || a.label.localeCompare(b.label))
    : picked.sort((a, b) => b.score - a.score || a.label.localeCompare(b.label));
}

/** Typo tolerance over the same catalogue, reusing the shared matcher. */
/** How many edits a word of this length may carry and still be "the same word". */
function typoBudget(word: string): number {
  if (word.length >= 8) return 2;
  if (word.length >= 5) return 1;
  return 0; // three letters with a typo is a different word, not a correction
}

/**
 * Typo tier. Deliberately stricter than `matchScore`, which is tuned for the
 * results page and happily maps "Samung" onto "Gaming" (two edits on a six
 * letter word). A suggestion that proposes an unrelated record is worse than
 * no suggestion, so every token must land inside its own edit budget and the
 * word lengths have to agree with that budget too.
 */
function fuzzyTier(
  catalog: SuggestCatalog,
  products: SuggestProduct[],
  query: string,
  limit: number,
): { suggestions: Suggestion[]; correction: string | null } {
  const qtokens = foldWords(query).filter((t) => t.length > 0);
  if (!qtokens.length) return { suggestions: [], correction: null };
  const scored: { suggestion: Suggestion; score: number; correction: string }[] = [];

  const consider = (label: string, make: () => Suggestion, bonus: number) => {
    const ltokens = foldWords(label);
    if (!ltokens.length) return;
    // Original (unfolded) words, so a correction can be spelled the way the
    // catalogue spells it: "le cruset" -> "Le Creuset", not "le creuset".
    const rawWords = String(label).split(/\s+/).filter(Boolean);
    let edits = 0;
    let firstTokenHit = false;
    const corrected: string[] = [];
    let matchedWords = 0;
    for (const qt of qtokens) {
      const budget = typoBudget(qt);
      let best = Infinity;
      let hitIndex = -1;
      let bestFuzzy = false;
      for (let i = 0; i < ltokens.length; i++) {
        const lt = ltokens[i];
        // A prefix is a PARTIAL WORD, not a typo: "arom" is someone typing
        // "aroma", and a four-letter token has a typo budget of zero. Treating
        // prefixes as edits is what let "arom difuser" return nothing at all.
        if (qt.length >= 3 && lt.startsWith(qt)) {
          if (best > 0) {
            best = 0;
            hitIndex = i;
            bestFuzzy = lt !== qt;
          }
          continue;
        }
        if (Math.abs(lt.length - qt.length) > Math.max(budget, 1)) continue;
        const d = boundedDamerauLevenshtein(qt, lt, budget);
        // boundedDamerauLevenshtein returns budget + 1 when the bound is
        // exceeded, so "inside budget" means <= budget, not just < Infinity.
        if (Number.isFinite(d) && d <= budget && d < best) {
          best = d;
          hitIndex = i;
          bestFuzzy = d > 0;
        }
      }
      if (!Number.isFinite(best)) return; // this token is not in the label at all
      if (hitIndex === 0) firstTokenHit = true;
      if (bestFuzzy || best > 0) matchedWords += 1;
      // Rebuild the visitor's words the catalogue's way, dropping label words
      // they never typed ("arom difuser" -> "Aroma Diffuser", not the product).
      corrected.push(rawWords[hitIndex] ?? ltokens[hitIndex]);
      edits += best;
    }
    // A correction must actually correct something: either a real edit, or a
    // word the visitor left unfinished.
    if (edits === 0 && matchedWords === 0) return;
    if (edits === 0 && corrected.join(' ') === qtokens.join(' ')) return;
    // Tighter labels win ties: "kitchn" should mean Kitchen, not "Dining &\n    // Kitchen Furniture" — every extra unmatched word is a weaker correction.
    scored.push({
      suggestion: make(),
      score: 32 - edits * 3 + bonus + (firstTokenHit ? 2 : 0) - (ltokens.length - 1) * 1,
      correction: corrected.join(' '),
    });
  };

  for (const brand of catalog.brands) {
    consider(brand.name, () => ({ type: 'brand', label: brand.name, sublabel: 'Brand', href: suggestionHref('brand', brand.slug), score: 0 }), 1.5);
  }
  for (const category of catalog.categories) {
    // A top-level department is the canonical name for a misspelling, so it
    // outranks a subcategory that happens to contain the same typo.
    const isDept = !category.parent_name && category.is_department !== false;
    consider(category.name, () => ({ type: 'category', label: category.name, sublabel: isDept ? 'Department' : 'Category', href: suggestionHref('category', category.slug), score: 0 }), isDept ? 2.5 : 1);
  }
  for (const product of products) {
    consider(`${product.name} ${product.brand_name || ''}`, () => ({ type: 'product', label: railLabel(product.name), sublabel: product.brand_name || undefined, href: suggestionHref('product', product.slug), score: 0 }), 0.5);
  }

  // At most four correction rows: the visitor still needs room for the phrase
  // and their own query, and a wall of near-misses reads as noise.
  const best = scored.sort((a, b) => b.score - a.score).slice(0, Math.min(4, limit));
  const suggestions = best.map((row) => ({ ...row.suggestion, score: row.score }));
  const top = suggestions[0];
  const topCorrection = best[0]?.correction;
  // Prefer the visitor's own words repaired ("Aroma Diffuser"); fall back to the
  // catalogue label when the two say the same thing.
  const correction =
    topCorrection && fold(topCorrection) !== fold(query)
      ? topCorrection
      : top && fold(top.label) !== fold(query)
        ? top.label
        : null;
  return { suggestions, correction };
}

/**
 * Type 3 — a phrase that exists in the catalogue, completed from what was typed.
 * Sources are real published strings only (collection names, article titles,
 * department/category names, product names); nothing is generated.
 */
function phraseSuggestion(catalog: SuggestCatalog, needle: string, already: Suggestion[]): Suggestion | null {
  const shown = new Set(already.map((s) => fold(s.label)));
  const pool: string[] = [
    ...catalog.collections.map((c) => c.name),
    ...catalog.articles.map((a) => a.title),
    ...catalog.categories.filter((c) => c.is_department).map((c) => c.name),
    ...catalog.products.map((p) => p.name),
  ];
  for (const phrase of pool) {
    const folded = fold(phrase);
    if (folded.startsWith(needle) && folded !== needle && !shown.has(folded)) {
      return {
        type: 'phrase',
        label: phrase,
        sublabel: 'Search',
        href: suggestionHref('phrase', phrase),
        score: 39,
      };
    }
  }
  return null;
}

/**
 * What selecting a row should do (owner decision 2026-11-26).
 *
 * The owner's words: "when I click on [a suggestion], follow-up wordings should
 * display based on the suggestion as a keyword". So a brand or category row
 * refines the query — the words go into the box, the list keeps updating, and
 * Enter searches — while a product row still opens the product and a phrase or
 * the visitor's own query still runs the search.
 *
 * `currentValue` matters: the top row is usually the exact word just clicked, so
 * selecting it again can only mean "search for this", never "refine to the thing
 * already in the box".
 */
export function suggestionAction(
  row: Pick<Suggestion, 'type' | 'label'>,
  currentValue: string,
): 'refine' | 'search' | 'navigate' {
  if (row.type === 'product') return 'navigate';
  if (row.type === 'phrase' || row.type === 'query') return 'search';
  if (fold(row.label) === fold(currentValue)) return 'search';
  return 'refine';
}

/**
 * Split a label into matched and unmatched runs for highlighting, using the
 * same folding rules as the ranking so the highlight can never disagree with
 * the row that was ranked. Client-safe: no DOM, no regex escaping games.
 */
export function highlightSegments(label: string, rawQuery: string): { text: string; match: boolean }[] {
  const { query } = normalizeSearchInput(rawQuery);
  const needle = fold(query);
  if (!needle) return [{ text: label, match: false }];

  // Folding can remove apostrophes/collapse repeated spaces. Keep offsets
  // into the original label so highlighted text cannot drift after either.
  const words = foldQueryWords(query);
  const segments: { text: string; match: boolean }[] = [];
  const source = String(label);
  let lower = '';
  const offsets: { start:number; end:number }[] = [];
  let spaceStart = -1, spaceEnd = 0;
  for (let i=0;i<source.length;) {
    const char=String.fromCodePoint(source.codePointAt(i)!);
    const start=i; i+=char.length;
    if (/[’']/.test(char)) continue;
    if (/\s/.test(char)) {
      if (lower) { if(spaceStart < 0) spaceStart=start; spaceEnd=i; }
      continue;
    }
    if (spaceStart >= 0) { lower+=' '; offsets.push({start:spaceStart,end:spaceEnd}); spaceStart=-1; }
    const folded=char.toLowerCase();
    lower+=folded;
    for(let j=0;j<folded.length;j++) offsets.push({start,end:i});
  }

  const ranges: [number, number][] = [];
  const add = (at:number,length:number) => {
    const start=offsets[at]?.start, end=offsets[at+length-1]?.end;
    if(start!==undefined&&end!==undefined)ranges.push([start,end]);
  };
  const wholeAt = lower.indexOf(needle);
  if (wholeAt >= 0) add(wholeAt, needle.length);
  else {
    for (const word of words) {
      if (word.length < 2) continue;
      let from = 0;
      while (from <= lower.length) {
        const at = lower.indexOf(word, from);
        if (at < 0) break;
        add(at,word.length);
        from = at + word.length;
      }
    }
  }
  if (ranges.length === 0) return [{ text: source, match: false }];

  ranges.sort((a, b) => a[0] - b[0]);
  let cursor = 0;
  for (const [start, end] of ranges) {
    if (end <= cursor) continue;
    if (start > cursor) segments.push({ text: source.slice(cursor, start), match: false });
    segments.push({ text: source.slice(Math.max(start, cursor), end), match: true });
    cursor = end;
  }
  if (cursor < source.length) segments.push({ text: source.slice(cursor), match: false });
  return segments;
}
