/**
 * TYPO-TOLERANT SEARCH — the customer's spelling is not the catalogue's.
 *
 * The owner asked (2026-11-19): "what if customer enter any spellings wrongly?"
 * Until now every search surface ran `LIKE %q%`, so "difusor", "creusett" or
 * "bang olufsen" returned an empty grid — a real visitor, a real click, no
 * result. This module is the correction layer: no dependency, no index, no
 * schema change, and it only runs when the exact match found nothing.
 *
 * HOW IT DECIDES (deliberately narrow — a false "here's what you meant" is
 * worse than no suggestion):
 *   - Both sides are folded: lower-case, diacritics stripped, punctuation and
 *     digits-adjacent noise collapsed to spaces.
 *   - Each query word must MATCH some candidate word, either
 *     (a) as a prefix ("diff" → "diffuser"), or
 *     (b) within a length-scaled edit budget: ≤4 chars → 1 edit,
 *         5–7 → 2 edits, ≥8 → 3 edits. So "difusor"→"diffuser" (2 edits) and
 *         "creusett"→"creuset" (1) pass; "sofa"→"cream" cannot.
 *   - Words shorter than three characters are never fuzzy-matched; they must
 *     appear exactly. Three-letter noise matches everything otherwise.
 * The score is the share of query words that matched, with the best edit
 * distance and the position of the match breaking ties — enough to order
 * results, never used as a hard gate.
 */

const DIACRITICS = /[\u0300-\u036f]/g;

/** Fold to comparable words: "Bang & Olufsen's H95" → ["bang","olufsen","s","h95"]. */
export function foldWords(input: string | null | undefined): string[] {
  return (input || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(DIACRITICS, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

/** Levenshtein distance, abandoned as soon as it exceeds `max` (cheap guard). */
export function boundedLevenshtein(a: string, b: string, max: number): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prev = new Array<number>(b.length + 1);
  const cur = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i;
    let rowMin = cur[0];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (cur[j] < rowMin) rowMin = cur[j];
    }
    if (rowMin > max) return max + 1; // whole row already too expensive
    for (let j = 0; j <= b.length; j++) prev[j] = cur[j];
  }
  return prev[b.length];
}

/** Edit budget by word length — long words tolerate more, tiny words none. */
export function editBudget(word: string): number {
  if (word.length <= 4) return 1;
  if (word.length <= 7) return 2;
  return 3;
}

/** Does one query word match one candidate word (exactly, by prefix, or near)? */
export function wordMatches(queryWord: string, candidateWord: string): boolean {
  if (!queryWord || !candidateWord) return false;
  if (candidateWord === queryWord) return true;
  // Singular/plural: "mug" ↔ "mugs", "box" ↔ "boxes". English-only and
  // deliberately naive — a wrong pluralisation can only ADD a candidate that
  // still has to pass the ranking, never hide a real one.
  if (sameWithPlural(queryWord, candidateWord)) return true;
  if (candidateWord.startsWith(queryWord) && queryWord.length >= 3) return true;
  // The tail of a joined word: "hand wash" must reach "Handwash". Prefix
  // matching already covers the head; this covers the other half. Four
  // characters minimum so short fragments cannot match half the catalogue.
  if (candidateWord.endsWith(queryWord) && queryWord.length >= 4) return true;
  // Four characters minimum for an EDIT-DISTANCE match. Three-letter words are
  // still matched exactly or by prefix above, but "cat" must not reach "cast"
  // just because it is one deletion away — owner rule: never show a product
  // because it shares a character.
  if (queryWord.length < 4) return false;
  /**
   * A TYPO IS A SLIP, NOT A TRUNCATION.
   *
   * MEASURED DEFECT (2026-11-19 deep search audit): searching `levi's` also
   * returned Le Creuset Stoneware Mug. The query word is "levi" (4 letters, so a
   * 2-edit budget when the first letter agrees); the candidate word "Le" is two
   * letters DELETED from it, which costs exactly 2 — so a two-letter brand
   * fragment scored as a near-match for a four-letter one and dragged an
   * unrelated brand into the results. The same hole let "ninja" reach "in",
   * "aesop" reach "ae", and any four-letter word reach its first two letters.
   *
   * Two guards, both obvious to a shopper:
   *   - a candidate must have at least 3 letters to be a typo of anything
   *     (two-letter candidates still match exactly or by plural, above);
   *   - a candidate may not lose more than a third of the query's letters —
   *     beyond that it is a different word, not a misspelling.
   */
  if (candidateWord.length < 3) return false;
  if (candidateWord.length * 3 < queryWord.length * 2) return false;
  const budget = matchBudget(queryWord, candidateWord);
  return boundedDamerauLevenshtein(queryWord, candidateWord, budget) <= budget;
}


/**
 * The edit budget for one comparison.
 *
 * A four-letter word gets one edit — a quarter of it — which is right for
 * "muji"/"mjus". It is too tight for the very common "same first letter, two
 * letters out of place" slip ("miju" → "muji", a rotation, which is two edits and
 * not a transposition). Requiring the SAME FIRST LETTER keeps that allowance from
 * turning into noise: "cat"/"cow" stays a non-match, "miju"/"muji" does not.
 */
function matchBudget(queryWord: string, candidateWord: string): number {
  const base = editBudget(queryWord);
  const sameFirst = queryWord[0] === candidateWord[0];
  if (queryWord.length === 4 && sameFirst) return base + 1;
  return base;
}

/** "mug"/"mugs" and "box"/"boxes" are the same word for a shopper. */
function sameWithPlural(a: string, b: string): boolean {
  const strip = (w: string) => (w.length > 3 && w.endsWith('s') ? w.replace(/e?s$/, '') : w);
  return strip(a) === strip(b) && strip(a).length > 2;
}


/**
 * Damerau (adjacent-transposition) distance, bounded like the Levenshtein one.
 *
 * MEASURED DEFECT (2026-11-26): transposing two adjacent keys is the most common
 * phone-keyboard slip there is ("samsnug" for "samsung"), yet plain Levenshtein
 * charges 2 for it — outside the budget of short words, so the search stayed
 * silent. Adjacent swaps now cost one edit.
 */
export function boundedDamerauLevenshtein(a: string, b: string, max: number): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[][] = Array.from({ length: rows }, (_, i) =>
    Array.from({ length: cols }, (_, j) => (i === 0 ? j : j === 0 ? i : 0))
  );
  for (let i = 1; i < rows; i++) {
    let rowMin = Infinity;
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
      if (d[i][j] < rowMin) rowMin = d[i][j];
    }
    if (rowMin > max) return max + 1;
  }
  return d[a.length][b.length];
}

/**
 * Fold a QUERY to comparable words, with the visitor's apostrophes removed.
 *
 * MEASURED DEFECT (2026-11-26): "le creuset's" returned nothing. Folding kept the
 * possessive as its own one-letter word ("s"), which no product contains, and
 * every-word-must-match then failed the whole query. `foldWords` is left alone —
 * it is the display/index folder and its contract is pinned by tests.
 */
export function foldQueryWords(input: string | null | undefined): string[] {
  return (input || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(DIACRITICS, '')
    .replace(/['\u2019]s\b/g, '')   // possessive: "creuset's" → "creuset"
    .replace(/['\u2019]/g, '')      // other apostrophes: "don't" → "dont"
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Words that describe a PACK, not a product: "muji aroma diffuser 200ml" must not
 * fail because the shelf label carries "200ml".
 *
 * MEASURED DEFECT (2026-11-26): "muji aroma diffuser 200ml" and "aesop hand wash
 * 500" both returned nothing; the number token had to appear in the title.
 * A brand token is never noise ("3M", "h95"), so digits only count as noise on
 * their own or with a recognised unit suffix.
 */
// Two letters and up: a bare "m"/"l"/"g"/"w"/"v" suffix is as likely to be a
// brand as a unit — "3M" must never be discarded as packaging.
const UNIT_SUFFIXES = new Set([
  'ml', 'cl', 'kg', 'mg', 'lb', 'lbs', 'oz', 'qt', 'pt', 'cm', 'mm',
  'ft', 'in', 'inch', 'inches', 'pcs', 'pc', 'pack', 'packs', 'count',
  'ltr', 'litre', 'litres', 'gram', 'grams', 'kw', 'mah', 'gb', 'tb',
]);

export function isNoiseToken(word: string): boolean {
  if (!word) return true;
  if (word.length <= 1) return true;
  const digits = word.match(/^(\d+(?:[.,]\d+)?)([a-z]*)$/);
  if (!digits) return false;
  return digits[2] === '' || UNIT_SUFFIXES.has(digits[2]);
}

/** Query words split into the ones that carry meaning and the ones that do not. */
export function parseQuery(query: string): { all: string[]; content: string[] } {
  const all = foldQueryWords(query);
  const content = all.filter((w) => !isNoiseToken(w));
  return { all, content: content.length ? content : all };
}

/**
 * Score a candidate text against the query, 0..1. 0 means "not a match".
 *
 * Rules, in order of how much they matter to a real shopper:
 *   - pack/measure tokens ("200ml", "500", "5.5qt") never gate a match — they
 *     describe the shelf label, not the product;
 *   - a word may match exactly, by plural, by prefix, by suffix of a joined
 *     word, by one transposition, or within the length-scaled edit budget;
 *   - STRICT mode needs every content word: a partial match is not a result;
 *   - RELAXED mode (opts.relax, used only after strict found nothing) accepts
 *     ≥2 content words covering ≥60% of the query, and scores those hits at
 *     half weight so they can never outrank a strict match.
 */
export function matchScore(query: string, text: string, opts: { relax?: boolean } = {}): number {
  const { content } = parseQuery(query);
  if (!content.length) return 0;
  const cWords = foldWords(text);
  if (!cWords.length) return 0;
  const compact = cWords.join('');

  let matched = 0;
  let penalty = 0;
  for (const qw of content) {
    let best = Infinity;
    let bestIndex = -1;
    for (let i = 0; i < cWords.length; i++) {
      if (!wordMatches(qw, cWords[i])) continue;
      const d = qw === cWords[i] ? 0 : boundedDamerauLevenshtein(qw, cWords[i], matchBudget(qw, cWords[i]));
      const score = Number.isFinite(d) ? d : editBudget(qw);
      if (score < best) {
        best = score;
        bestIndex = i;
      }
    }
    // A hyphen/solid spelling the catalogue stores as two words: "hand-balm"
    // and "handbalm" both reach "Hand Balm".
    if (bestIndex === -1 && qw.length >= 5 && compact.includes(qw)) {
      best = 1;
      bestIndex = 0;
    }
    if (bestIndex === -1) continue;
    matched++;
    penalty += best + bestIndex * 0.05;
  }

  const coverage = matched / content.length;
  const strict = matched === content.length;
  if (!strict && !(opts.relax && matched >= 2 && coverage >= 0.6)) return 0;
  const quality = 1 / (1 + penalty / Math.max(matched, 1));
  const base = coverage * (0.7 + 0.3 * quality);
  return strict ? base : base * 0.5;
}

export interface FuzzyHit<T> {
  item: T;
  score: number;
}

/**
 * Rank candidates by fuzzy score. `text` extracts the searchable string; a
 * candidate whose score is 0 is dropped. Ties keep the caller's order, so the
 * caller can pre-sort by its own relevance (clicks, recency).
 */
export function rankByFuzzy<T>(
  query: string,
  items: T[],
  text: (item: T) => string,
  limit = 8,
  opts: { relax?: boolean } = {}
): FuzzyHit<T>[] {
  if (foldQueryWords(query).length === 0) return [];
  const scored: FuzzyHit<T>[] = [];
  for (const item of items) {
    const score = matchScore(query, text(item), opts);
    if (score > 0) scored.push({ item, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}

/**
 * The word the visitor most likely meant — used for "Did you mean …?".
 * Returns null when nothing matches well enough to say out loud.
 */
export function suggestTerm(query: string, vocabulary: string[]): string | null {
  const qWords = foldWords(query);
  if (!qWords.length) return null;
  let best: { term: string; score: number } | null = null;
  for (const term of vocabulary) {
    for (const word of foldWords(term)) {
      if (word.length < 4) continue;
      // A word the visitor already spelled CORRECTLY is not a suggestion —
      // "did you mean muji?" for "muji difusor" is noise. Only a word they got
      // wrong can be the answer, so exact hits are skipped.
      if (qWords.includes(word)) continue;
      let total = 0;
      for (const qw of qWords) {
        if (qw === word) continue;
        if (wordMatches(qw, word)) total += matchScore(qw, word);
      }
      if (total <= 0) continue;
      if (!best || total > best.score) best = { term: word, score: total };
    }
  }
  return best && best.score > 0 ? best.term : null;
}

/**
 * Rebuild the visitor's phrase with only the misspelled words corrected.
 *
 * MEASURED DEFECT (2026-11-26): "did you mean" for "aroma difuser" answered
 * "diffuser" — the single word — throwing away the half of the query the visitor
 * got right. A suggestion should read like their search, fixed.
 *
 * Words that are already correct, too short to correct safely, or pack/measure
 * tokens are returned exactly as typed. Returns null when nothing needed fixing.
 */
export function suggestQuery(query: string, vocabulary: string[]): string | null {
  const tokens = (query || '').trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return null;

  const vocab: string[] = [];
  const seen = new Set<string>();
  for (const term of vocabulary) {
    for (const word of foldWords(term)) {
      if (word.length < 4 || seen.has(word)) continue;
      seen.add(word);
      vocab.push(word);
    }
  }

  let changed = false;
  const corrected = tokens.map((token) => {
    const folded = foldQueryWords(token)[0];
    if (!folded || folded.length < 4) return token; // short words: leave alone
    if (isNoiseToken(folded)) return token;
    if (seen.has(folded)) return token;             // already spelled right

    const budget = editBudget(folded);
    let best: { word: string; distance: number } | null = null;
    for (const candidate of vocab) {
      const distance = boundedDamerauLevenshtein(folded, candidate, budget);
      if (distance === 0 || distance > budget) continue;
      if (!best || distance < best.distance) best = { word: candidate, distance };
    }
    if (!best) return token;
    changed = true;
    return best.word;
  });

  return changed ? corrected.join(' ') : null;
}
