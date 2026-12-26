/**
 * WHICH ROWS THE TYPO-TOLERANT PASS IS ALLOWED TO SEE.
 *
 * MEASURED DEFECT (2026-11-19 deep search audit, 200,000 synthetic products):
 * the fuzzy fallback loaded `LIMIT 500` published rows with NO ordering and
 * ranked them in JavaScript. On a small catalogue that is fine — 500 is more
 * rows than exist. At scale it is not: SQLite returned the first 500 by rowid,
 * an arbitrary slice, and a product ranked at row 150,000 was invisible to the
 * typo pass. Measured: `needle=false` — the query could not reach the product at
 * all, while a full scan of 200,002 rows found it (90 ms) and a 3-character
 * prefilter found it in 61 ms.
 *
 * So the pool is chosen by RELEVANCE instead of row order:
 *
 *   - a catalogue small enough that the cap covers it (≤ 500 published rows)
 *     scans everything — exactly today's behaviour, and cheapest;
 *   - a larger catalogue is filtered by a 3-character prefix of each meaningful
 *     query word. A typo in the tail of a word ("creusett") still shares its
 *     first three letters; a typo in the head is caught by the retry pass
 *     instead (drop the first letter, swap the first two).
 *
 * The LIKE prefilter is a scan, but a cheap one on an indexed-by-nothing reader:
 * measured 58–75 ms at 200k rows, against 90 ms for the full scan it replaces and
 * the certainty of hiding real products for 1 ms. Cheap and wrong is still wrong.
 */

/** Most rows the JavaScript ranker will ever see in one request. */
export const FUZZY_POOL_LIMIT = 500;

/** At or below this many published rows, scan everything — the pool covers it. */
export const SMALL_CATALOGUE_ROWS = FUZZY_POOL_LIMIT;

/** Columns a typo pass ranks on. Kept in one place so SQL and ranker agree. */
export const FUZZY_COLUMNS = ['p.name', 'b.name', 'p.tags', 'p.short_description'] as const;

const MIN_PREFIX = 3;

/**
 * Prefixes to try, in order. Attempt 0 is the cheap common case; attempt 1 is
 * the retry used only when attempt 0 found nothing, for head typos and adjacent
 * transpositions in the first three characters.
 */
export function prefixVariants(word: string): string[] {
  const w = String(word || '').toLowerCase();
  if (w.length < MIN_PREFIX) return [];
  const primary = w.slice(0, MIN_PREFIX);
  const tail = w.slice(1, MIN_PREFIX + 1);
  const swapped = w.length >= 2 ? `${w[1]}${w[0]}${w.slice(2, MIN_PREFIX)}` : primary;
  return [primary, tail, swapped];
}

/**
 * The SQL predicate for one attempt, plus the parameters to bind with it.
 * Returns null when no word is long enough to constrain anything.
 */
export function candidatePredicate(
  words: string[],
  attempt: 0 | 1,
): { sql: string; params: string[] } | null {
  const variants = words
    .flatMap((word) => {
      const all = prefixVariants(word);
      if (!all.length) return [];
      return attempt === 0 ? [all[0]] : all.slice(1).filter(Boolean);
    })
    .filter((value, index, list) => value && list.indexOf(value) === index);

  if (!variants.length) return null;

  const clauses: string[] = [];
  const params: string[] = [];
  for (const variant of variants) {
    for (const column of FUZZY_COLUMNS) {
      clauses.push(`${column} LIKE ?`);
      params.push(`%${variant}%`);
    }
  }
  return { sql: `(${clauses.join(' OR ')})`, params };
}

/** Does this catalogue need a prefilter, or does the pool already cover it? */
export function needsPrefilter(publishedRows: number): boolean {
  return Number.isFinite(publishedRows) ? publishedRows > SMALL_CATALOGUE_ROWS : true;
}

/**
 * WHY NOT FTS5 (measured 2026-11-19, 200,000 rows, better-sqlite3 with FTS5)
 *
 * A `tokenize='trigram'` virtual table is available in this build and is fast:
 * index build 1,186 ms, `MATCH` queries 0–5 ms. It is nonetheless the wrong tool
 * here, because a trigram index matches SUBSTRINGS and this pass exists to match
 * MISSPELLINGS:
 *
 *   MATCH "creusett"  → 0 rows      (the product is "Le Creuset Stoneware Mug")
 *   MATCH "chargr"    → 0 rows      (the product is a charger)
 *   MATCH "stoneware" → 1 row, 1 ms
 *
 * So FTS5 could only accelerate the exact pass, while the typo pass would still
 * need this prefix prefilter (58–75 ms at 200k) — in exchange for a schema
 * migration on the live external database, triggers to keep the index in sync,
 * a rebuild at boot that grows with the catalogue, and a new way for the index to
 * drift out of step with the rows. Measured total search latency at 200k is
 * ~200 ms end to end; the migration would risk correctness to save part of that.
 *
 * Revisit if: the catalogue passes ~500k AND a profile shows the exact pass is
 * the bottleneck AND the fuzzy path has been replaced by something that also
 * benefits from an index.
 */

/** Minimal shape of the SQLite handle. Matches better-sqlite3's prepare/all. */
export interface PoolDb {
  prepare: (sql: string) => { all: (...params: unknown[]) => unknown[] };
}

/**
 * The ONE candidate pool the typo-tolerant pass is allowed to see — shared by
 * /api/search and the /products grid so a small catalogue scans everything and
 * a large one scans a relevance-filtered slice, never an arbitrary LIMIT 500.
 *
 * The caller supplies `runPool`: the SQL is surface-specific (narrow `id,name,
 * tags,short_description,brand_name` column list for the grid; the wide
 * PRODUCT_COLUMNS projection for /api/search) and carries any department CTE /
 * filter. Everything else — the small-catalogue rule, the attempt 0 → 1 retry,
 * the 500-row cap — lives here, once.
 *
 * @param publishedRows  total published, not-deleted products (the caller queries it once)
 * @param words          content words from parseQuery — the prefilter constrains on these
 * @param runPool        (predicate) => rows: null predicate = unfiltered small-catalogue scan
 */
export function buildFuzzyPool(
  db: PoolDb,
  publishedRows: number,
  words: string[],
  runPool: (predicate: { sql: string; params: string[] } | null) => unknown[],
): unknown[] {
  if (!needsPrefilter(publishedRows)) {
    return runPool(null).slice(0, FUZZY_POOL_LIMIT);
  }
  for (const attempt of [0, 1] as const) {
    const predicate = candidatePredicate(words, attempt);
    if (!predicate) return [];
    const rows = runPool(predicate);
    if (rows.length) return rows.slice(0, FUZZY_POOL_LIMIT);
  }
  return [];
}
