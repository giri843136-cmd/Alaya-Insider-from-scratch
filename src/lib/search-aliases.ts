/**
 * SEARCH ALIASES — shorthand a shopper types for a brand or product line.
 *
 * MEASURED DEFECT (2026-11-19 deep search audit): `b&o` returned nothing at all.
 * Folding turns it into the single-letter tokens ["b", "o"]; every content word
 * must match, and a one-letter word is (correctly) treated as noise, so the
 * query had no meaningful tokens left to search with. "b&o" is the standard way
 * people refer to Bang & Olufsen, so the storefront went silent on a brand it
 * sells.
 *
 * WHY AN EXPLICIT TABLE AND NOT CLEVER INFERENCE
 * An acronym index would fix "b&o" and immediately break something else: the
 * initials of "Bang & Olufsen" are also "bo", so a bare `bo` — which could be
 * anything — would start returning a luxury audio brand. Substring/compact-key
 * matching has the same failure. So this table matches WHOLE queries only, after
 * whitespace collapse and lower-casing, and every entry is a phrase nobody types
 * by accident. Adding an alias is a one-line, reviewable change with a test.
 *
 * The brand alias table does not guess spelling or expand categories. A separate,
 * exact observed-spelling table supports explicitly verified product typos.
 */

/**
 * Whole-query, case-insensitive. Every form maps to the brand string the
 * catalogue actually stores, so the expansion hits the SQL pass directly instead
 * of relying on the fuzzy fallback to put the words back together.
 */
const SEARCH_ALIASES: Record<string, string> = {
  'b&o': 'bang & olufsen',
  'b & o': 'bang & olufsen',
  'b and o': 'bang & olufsen',
};

// The GA4 on-site query "bangels" had only fuzzy matches, several without
// photos; the verified spelling "bangles" returns the actual product shelf.
const OBSERVED_PRODUCT_SPELLINGS: Readonly<Record<string,string>> = {
  bangels: 'bangles',
};

export function knownSearchCorrection(query: string): string | null {
  const key = aliasKey(query);
  return Object.hasOwn(OBSERVED_PRODUCT_SPELLINGS, key) ? OBSERVED_PRODUCT_SPELLINGS[key] : null;
}

/** Collapse whitespace and lower-case so " B &  O " and "b & o" are one key. */
export function aliasKey(query: string | null | undefined): string {
  return String(query || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * The query to actually search for. Unlisted queries come back unchanged —
 * callers must show the visitor what THEY typed, never this string.
 */
export function expandSearchAliases(query: string | null | undefined): string {
  const original = String(query || '');
  const key = aliasKey(original);
  return knownSearchCorrection(original) ?? (key && Object.hasOwn(SEARCH_ALIASES,key) ? SEARCH_ALIASES[key] : original);
}

/** Exposed for tests and for the admin-facing list of supported shorthand. */
export function searchAliasTable(): Readonly<Record<string, string>> {
  return SEARCH_ALIASES;
}
