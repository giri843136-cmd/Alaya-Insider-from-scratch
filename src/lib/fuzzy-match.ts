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
  if (queryWord.length < 3) return false; // too short to be fuzzy
  return boundedLevenshtein(queryWord, candidateWord, editBudget(queryWord)) <= editBudget(queryWord);
}

/** "mug"/"mugs" and "box"/"boxes" are the same word for a shopper. */
function sameWithPlural(a: string, b: string): boolean {
  const strip = (w: string) => (w.length > 3 && w.endsWith('s') ? w.replace(/e?s$/, '') : w);
  return strip(a) === strip(b) && strip(a).length > 2;
}

/**
 * Score a candidate text against the query, 0..1. 0 means "not a match".
 * Every query word must match something — a partial match is not a result.
 */
export function matchScore(query: string, text: string): number {
  const qWords = foldWords(query);
  if (!qWords.length) return 0;
  const cWords = foldWords(text);
  if (!cWords.length) return 0;

  let matched = 0;
  let penalty = 0;
  for (const qw of qWords) {
    let best = Infinity;
    let bestIndex = -1;
    for (let i = 0; i < cWords.length; i++) {
      if (!wordMatches(qw, cWords[i])) continue;
      const d = qw === cWords[i] ? 0 : boundedLevenshtein(qw, cWords[i], editBudget(qw));
      const score = Number.isFinite(d) ? d : editBudget(qw);
      if (score < best) {
        best = score;
        bestIndex = i;
      }
    }
    if (bestIndex === -1) return 0; // one unmatched word fails the candidate
    matched++;
    penalty += best + bestIndex * 0.05;
  }
  const coverage = matched / qWords.length;
  const quality = 1 / (1 + penalty / qWords.length);
  return coverage * (0.7 + 0.3 * quality);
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
  limit = 8
): FuzzyHit<T>[] {
  if (foldWords(query).length === 0) return [];
  const scored: FuzzyHit<T>[] = [];
  for (const item of items) {
    const score = matchScore(query, text(item));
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
