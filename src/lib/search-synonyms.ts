/**
 * SEARCH SYNONYMS — the same garment, typed two ways.
 *
 * MEASURED DEFECT (2026-12-25 audit, owner: "when i search for jeans pant its
 * showing night pant and kurtas, sarys"): the exact pass requires the literal
 * substring "jeans pant", which no product is named, and the fuzzy fallback
 * requires every content word to match — no jeans product contains the word
 * "pant". So a jeans shopper gets night-pants / kurtas / sarees, or nothing.
 *
 * "jeans", "denim", "pants", "trouser" are the same garment, and a shopper who
 * types any two of them expects the same shelf. This module is the smallest
 * honest fix: it collapses a query whose content words all belong to ONE
 * garment family into the most specific word that appeared. Collapsing is not
 * a fuzzy inference — it is an explicit, reviewable table (same discipline as
 * the whole-query alias table in search-aliases.ts), and it changes nothing
 * for a query that mixes families (brand, colour, type) or a lone word.
 *
 * The collapse is applied to the MATCH query, never to the displayed query:
 * the UI still shows what the visitor typed.
 *
 * Precedence inside a family is the array order — most specific first. Keep
 * the table tiny; it is a garment vocabulary, not a junk drawer. If the family
 * grows, the table can grow with it; the collapse rule cannot.
 */

// Family: denim/trouser/pants category. Array order = precedence (specific → generic).
const FAMILIES: readonly string[][] = [
  ['jeans', 'denim', 'trouser', 'trousers', 'pant', 'pants', 'bottoms'],
];

/** word → family index, most-specific-first via family index. */
const WORD_TO_FAMILY = new Map<string, number>();
FAMILIES.forEach((family, index) => {
  family.forEach((word) => WORD_TO_FAMILY.set(word, index));
});

function fold(word: string): string {
  return String(word || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function isNoise(word: string): boolean {
  if (!word) return true;
  if (word.length <= 1) return true;
  const digits = word.match(/^(\d+(?:[.,]\d+)?)([a-z]*)$/);
  return digits ? digits[2] === '' || UNIT_SUFFIXES.has(digits[2]) : false;
}

const UNIT_SUFFIXES = new Set([
  'ml', 'cl', 'kg', 'mg', 'lb', 'lbs', 'oz', 'qt', 'pt', 'cm', 'mm',
  'ft', 'in', 'inch', 'inches', 'pcs', 'pc', 'pack', 'packs', 'count',
  'ltr', 'litre', 'litres', 'gram', 'grams', 'kw', 'mah', 'gb', 'tb',
]);

/**
 * Collapse a query whose content words all belong to one garment family.
 *
 *   "jeans pant"  → "jeans"
 *   "denim pants" → "denim"
 *   "pants jeans" → "jeans"
 *
 * The most specific listed word that survives wins (jeans > denim > trouser >
 * trousers > pant > pants > bottoms), independent of the order the words were
 * typed. Queries mixing families, or containing fewer than two words, are
 * returned unchanged.
 */
export function collapseSynonymousWords(query: string): string {
  const words = String(query || '')
    .split(/[^a-z0-9]+/i)
    .filter(Boolean)
    .map((w) => fold(w))
    .filter((w) => !isNoise(w));
  if (words.length < 2) return query;

  const families = words
    .map((w) => WORD_TO_FAMILY.get(w))
    .filter((f): f is number => f !== undefined);
  if (families.length < 2) return query;
  const familyId = families[0];
  if (!families.every((f) => f === familyId)) return query;

  // Among the surviving words, take the one with the highest precedence in the
  // family — the first match in the family's precedence array.
  const family = FAMILIES[familyId];
  for (const member of family) {
    if (words.includes(member)) return member;
  }
  // No word in the family survived (unreachable); leave the query alone.
  return query;
}
