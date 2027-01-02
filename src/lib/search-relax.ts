/**
 * WHEN A REAL SHOPPER SENTENCE FINDS NOTHING (2027-01-02).
 *
 * Measured on the live site: "mens shoes size 9", "laptop bag 15.6 inch" and
 * "face serum for dry skin" each returned zero products while the shelf held
 * plenty, because every typed word had to be present in the product title.
 *
 * This module only proposes a SHORTER version of what was typed, and reports
 * the words it left out, so the page can say exactly what was not matched. It
 * never adds a product word the shopper did not write, and it runs only after
 * the exact and the typo-tolerant passes both found nothing.
 */
export interface RelaxedQuery { term: string; dropped: string }

const SIZE = /\b(?:(?:size|uk|us|eu)\s*\d{1,2}(?:\.\d)?|\d+(?:\.\d+)?\s*-?\s*(?:inch(?:es)?|in|cm|mm|ml|ltr|litres?|liters?|l|kg|g|gm|w|watts?)|size\s+(?:xs|s|m|l|xl|xxl|xxxl)|xxs|xs|xl|xxl|xxxl|(?:king|queen|double|single|plus|free)(?:\s+bed)?\s+size|size\s+(?:king|queen|double|single))\b/gi;
const AGE = /\b(?:for\s+)?\d{1,2}\s*(?:-|to)?\s*\d{0,2}\s*(?:years?|yrs?|months?)(?:\s*olds?)?\b/gi;
const FILLER = /\b(?:best|good|nice|cheap|cheapest|affordable|latest|new|trendy|stylish|top|popular|branded|buy|shop|online|india|price|prices|with price|offer|offers|sale)\b/gi;
const CLAUSE = /\s+(?:for|with|without|that|which|to|in)\s+.+$/i;
const AUDIENCE = /\b(?:kids?|childrens?|baby|men'?s?|women'?s?|ladies|gents|girls?|boys?)\b/gi;

/** Different everyday names for the same kind of item. */
const NEAREST: [RegExp, string[]][] = [
  [/\b(?:ear\s?phones?|ear\s?pods?|tws)\b/i, ['earbuds', 'headphones']],
  [/\b(?:juttis?|mojaris?|heels?|footwear)\b/i, ['sandals', 'shoes']],
  [/\b(?:jogger|joggers|track\s?pants?)\b/i, ['track pants', 'pants']],
  [/\b(?:goggles?|shades)\b/i, ['sunglasses']],
];

const tidy = (s: string) => s.replace(/\s+/g, ' ').replace(/^[\s,.-]+|[\s,.-]+$/g, '').replace(/\s+(?:for|with|in|and|of)$/i, '').trim();

/** Shorter versions of the query, closest to the original first. */
export function relaxedQueries(query: string): RelaxedQuery[] {
  const base = tidy(query);
  const out: RelaxedQuery[] = [];
  const seen = new Set([base.toLowerCase()]);
  const offer = (value: string) => {
    const term = tidy(value);
    if (term.length < 3 || !/[a-z]{3}/i.test(term) || seen.has(term.toLowerCase())) return;
    seen.add(term.toLowerCase());
    const kept = new Set(term.toLowerCase().split(' '));
    const dropped = base.split(' ').filter((w) => !kept.has(w.toLowerCase())).join(' ');
    out.push({ term, dropped });
  };
  const noFacts = base.replace(AGE, ' ').replace(SIZE, ' ');
  offer(noFacts);
  const plain = tidy(noFacts).replace(FILLER, ' ');
  offer(plain);
  const noClause = tidy(plain).replace(CLAUSE, '');
  offer(noClause);
  offer(tidy(noClause).replace(AUDIENCE, ' '));
  const close = NEAREST.find(([pattern]) => pattern.test(noClause));
  if (close) for (const term of close[1]) if (!seen.has(term)) { seen.add(term); out.push({ term, dropped: '' }); }
  return out.slice(0, 6);
}

export interface GiftIdeas { recipient: string; terms: string[] }

const GIFT = /\b(?:gifts?|gifting|presents?)\b/i;
const RECIPIENTS: [RegExp, string, string[]][] = [
  [/\b(?:kids?|child(?:ren)?|boys?|girls?|son|daughter|baby|toddler|nephew|niece)\b/i, 'children', ['soft toy', 'kids backpack', 'crokinole']],
  [/\b(?:mom|mum|mother|wife|girlfriend|sister|her|women|woman|ladies|grandma|aunt)\b/i, 'her', ['handbag', 'earrings', 'perfume women', 'saree']],
  [/\b(?:dad|father|husband|boyfriend|brother|him|men|man|gents|grandpa|uncle)\b/i, 'him', ['wallet men', 'watch men', 'perfume men', 'shirt men']],
  [/\b(?:house\s?warming|home|couples?|wedding|anniversary|parents)\b/i, 'the home', ['dinner set', 'candle', 'coffee machine', 'vase']],
];

/**
 * A gift query names a person, not a product. Answer it with ordinary product
 * searches the page shows by name, so the shopper sees how the list was made.
 * Returns null for a real product phrase such as "perfume gift set".
 */
export function giftIdeas(query: string): GiftIdeas | null {
  if (!GIFT.test(query) || /\b(?:set|sets|box|boxes|bag|bags|wrap|wrapping|paper|card|cards|hamper|hampers)\b/i.test(query)) return null;
  const rest = query.replace(GIFT, ' ').replace(/\b(?:for|ideas?|a|an|my|the|best|good|nice|unique|birthday|to|give|of)\b/gi, ' ').trim();
  const match = RECIPIENTS.find(([pattern]) => pattern.test(query));
  if (match && !tidy(rest.replace(new RegExp(match[0].source, 'gi'), ' '))) return { recipient: match[1], terms: match[2] };
  if (!rest) return { recipient: 'anyone', terms: ['perfume', 'wallet', 'handbag', 'candle'] };
  return null;
}
