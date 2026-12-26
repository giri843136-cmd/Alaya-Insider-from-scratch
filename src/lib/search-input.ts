/**
 * SEARCH INPUT NORMALIZATION — one door for every free-text query.
 *
 * MEASURED DEFECT (2026-11-19 audit): `/api/search?q=%20%20muji%20%20` (muji
 * with leading/trailing spaces) returned NO exact results and fell through to
 * the fuzzy pass, because the raw string was pasted into `LIKE '%  muji  %'`.
 * A visitor who types a trailing space after a word — which phones add
 * constantly — got "close matches" for a word they spelled correctly.
 *
 * Also measured: a 300-character query was accepted and scanned; the response
 * shape for a 1-character query omitted `fuzzy`/`suggestion`, so the UI had to
 * guess. Both are contract bugs at the same boundary, so they are fixed here:
 *
 *   - trim, collapse internal runs of whitespace (including NBSP), drop control
 *     characters, keep the visitor's own words intact (never rewrite spelling);
 *   - cap the length (a search string, not a document);
 *   - treat < 2 meaningful characters as "no query".
 *
 * Nothing here changes what the visitor typed in the box — the UI keeps showing
 * the original text. This only decides what the database is asked for.
 */

export const MAX_SEARCH_LENGTH = 100;

export interface NormalizedSearch {
  /** What the visitor typed, trimmed of outer noise — used for display. */
  display: string;
  /** What the query is run on: whitespace-collapsed, capped, control-free. */
  query: string;
  /** False when there is nothing worth searching for (< 2 characters). */
  usable: boolean;
}

export function normalizeSearchInput(raw: string | null | undefined): NormalizedSearch {
  const original = typeof raw === 'string' ? raw : '';
  const cleaned = original
    // NBSP and other unicode spaces → plain space
    .replace(/[\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]/g, ' ')
    // control characters (including newlines/tabs from a pasted block)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_SEARCH_LENGTH)
    .trim();

  return {
    display: cleaned,
    query: cleaned,
    // One character is not a search: it matches nearly everything and says
    // nothing. Two is the existing app-wide threshold — kept.
    usable: cleaned.length >= 2,
  };
}

/**
 * Does a query still contain anything searchable? Used by surfaces that must
 * decide between "no query yet" and "no results".
 */
export function hasSearchableText(raw: string | null | undefined): boolean {
  return normalizeSearchInput(raw).usable;
}

/** Bind literal visitor text, never allow LIKE's wildcard syntax to broaden it. */
export function literalSearchPattern(query: string): string {
  return '%' + query.replace(/[!%_]/g, (symbol) => '!' + symbol) + '%';
}
