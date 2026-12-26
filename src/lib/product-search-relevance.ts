/**
 * Product type and shopper qualifiers are stronger evidence than marketing prose.
 * A query for socks must not return a cap whose brand is SocksXpress; "jeans"
 * must not return a shirt branded Pepe Jeans; a colour cannot silently disappear.
 *
 * This narrow, shared guard handles unambiguous catalogue nouns. Unknown words
 * keep the existing search behaviour. Titles are tested at word boundaries,
 * after removing the leading brand only when it matches the stored brand.
 * An explicitly typed full brand name still returns that brand's products.
 */
import { foldWords, parseQuery } from './fuzzy-match';

const TYPES: readonly (readonly string[])[] = [
  ['jean', 'jeans'], ['pant', 'pants', 'trouser', 'trousers'], ['sock', 'socks'],
  ['shirt', 'shirts'], ['saree', 'sarees', 'sari', 'saris'], ['kurta', 'kurtas', 'kurti', 'kurtis'],
  ['dress', 'dresses'], ['bikini', 'bikinis'], ['swimsuit', 'swimsuits', 'swimwear'],
  ['vest', 'vests'], ['sandals', 'sandal'], ['sneakers', 'sneaker'], ['boots', 'boot'],
  ['skirt', 'skirts'], ['shorts'], ['sweatshirt', 'sweatshirts'], ['hoodie', 'hoodies'],
  ['cap', 'caps'], ['hat', 'hats'], ['jacket', 'jackets'], ['coat', 'coats'],
  ['blouse', 'blouses'], ['handbag', 'handbags'], ['backpack', 'backpacks'], ['shoe', 'shoes'],
  ['slipper', 'slippers'], ['legging', 'leggings'], ['wallet', 'wallets'], ['belt', 'belts'],
];
const STOP = new Set(['for', 'with', 'and', 'the', 'of', 'in', 'a']);
const MODIFIERS: readonly (readonly string[])[] = [
  ['men', 'mens', 'male'], ['women', 'womens', 'female'], ['boy', 'boys'], ['girl', 'girls'],
  ['grey', 'gray'], ['color', 'colour'],
];
const FIXED_QUALIFIERS = new Set([
  'black','white','red','blue','green','pink','grey','gray','brown','beige','navy','purple','yellow',
  'orange','maroon','cream','ivory','burgundy','men','mens','male','women','womens','female',
  'boy','boys','girl','girls',
]);

export interface ProductTextFilter { sql: string; params: string[] }
export interface ProductTypeIntent { type: readonly string[]; modifiers: string[] }

function isAdjacentTypo(word: string, target: string): boolean {
  // Recognise a keyboard transposition, not an arbitrary edit-distance neighbour
  // (e.g. 'shock' is a different product from 'sock').
  if (word.length < 4 || word.length !== target.length || word === target) return false;
  const index = [...word].findIndex((letter, i) => letter !== target[i]);
  if (index < 0 || index + 1 >= word.length) return false;
  return word.slice(0, index) + word[index + 1] + word[index] + word.slice(index + 2) === target;
}

export function productTypeIntent(query: string, allowAdjacentTypo = false): ProductTypeIntent | null {
  const words = parseQuery(query).content.filter((word) => !STOP.has(word));
  // Last explicit type wins (Pepe Jeans polo shirt means a shirt). Earlier
  // type-looking words can still qualify the title/brand.
  const typeFor = (word: string) => TYPES.find((group) => group.includes(word))
    ?? (allowAdjacentTypo ? TYPES.find((group) => group.some((term) => isAdjacentTypo(word, term))) : undefined);
  let typeIndex = words.length - 1;
  while (typeIndex >= 0 && !typeFor(words[typeIndex])) typeIndex--;
  if (typeIndex < 0) return null;
  const type = typeFor(words[typeIndex]);
  if (!type) return null;
  return { type, modifiers: words.filter((word, index) => index !== typeIndex && !type.includes(word)) };
}

// SQL shared by SQLite and the PostgreSQL adapter. Every query value is bound.
const NAME = "LOWER(COALESCE(p.name, ''))";
const BRAND = "LOWER(TRIM(COALESCE(b.name, '')))";
const TITLE = "(CASE WHEN " + BRAND + " <> '' AND SUBSTR(" + NAME + ", 1, LENGTH(" + BRAND + ") + 1) = " + BRAND + " || ' ' THEN SUBSTR(" + NAME + ", LENGTH(" + BRAND + ") + 2) ELSE " + NAME + " END)";
function wordsSql(column: string): string {
  let sql = column;
  for (const symbol of ['-', '/', '.', ',', '(', ')', '&', '_', ':', '+', "'"]) {
    sql = "REPLACE(" + sql + ", '" + symbol.replace(/'/g, "''") + "', ' ')";
  }
  return "(' ' || " + sql + " || ' ')";
}

function tokenFilter(column: string, words: readonly string[]): ProductTextFilter {
  const text = wordsSql(column);
  return { sql: "(" + words.map(() => text + " LIKE ?").join(' OR ') + ")", params: words.map((word) => "% " + word + " %") };
}

function modifierFilter(word: string): ProductTextFilter {
  const terms = MODIFIERS.find((group) => group.includes(word)) ?? [word];
  const title = tokenFilter(NAME, terms);
  const brand = tokenFilter(BRAND, terms);
  return { sql: "(" + title.sql + " OR " + brand.sql + ")", params: [...title.params, ...brand.params] };
}

/** The exact shelf must match the class plus every shopper qualifier. */
export function productTypeFilter(query: string, fuzzy = false, original = query): ProductTextFilter | null {
  const intent = productTypeIntent(query, fuzzy);
  if (!intent) return null;
  const type = tokenFilter(TITLE, intent.type);
  const qualified = intent.modifiers.filter((word) => !fuzzy || FIXED_QUALIFIERS.has(word))
    .map(modifierFilter);
  const conditions = [type, ...qualified];
  const sql = "(" + conditions.map((f) => f.sql).join(" AND ") + ")";
  const params = conditions.flatMap((f) => f.params);
  // The exact full brand query is legitimate, e.g. Pepe Jeans or Calvin Klein
  // Jeans. It cannot accidentally admit a mere brand substring ('jeans').
  return fuzzy ? { sql, params } : {
    sql: "(" + sql + " OR " + BRAND + " = LOWER(?) OR " + NAME + " = LOWER(?))",
    params: [...params, original, original],
  };
}

/** Client-side counterpart of productTypeFilter for the prefetched suggest list. */
export function productTypeMatchesName(
  query: string, name: string, brand: string | null | undefined, fuzzy = false, original = query,
): boolean {
  const intent = productTypeIntent(query, fuzzy);
  if (!intent) return true;
  const fullBrand = String(brand || '').trim().toLowerCase();
  const fullName = name.toLowerCase();
  if (!fuzzy && (fullName === original.trim().toLowerCase() || (fullBrand && fullBrand === original.trim().toLowerCase()))) return true;
  const title = fullBrand && fullName.startsWith(fullBrand + ' ') ? fullName.slice(fullBrand.length + 1) : fullName;
  const titleWords = new Set(foldWords(title));
  if (!intent.type.some((term) => titleWords.has(term))) return false;
  const qualifiers = new Set([...foldWords(fullName), ...foldWords(fullBrand)]);
  return intent.modifiers.filter((word) => !fuzzy || FIXED_QUALIFIERS.has(word)).every((word) => {
    const variants = MODIFIERS.find((group) => group.includes(word)) ?? [word];
    return variants.some((term) => qualifiers.has(term));
  });
}
