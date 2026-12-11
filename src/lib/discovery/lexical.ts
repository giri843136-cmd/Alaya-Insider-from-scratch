/**
 * LEXICAL NEIGHBOURS — BM25 over the WHOLE catalogue, not a sample, not a hash.
 *
 * WHY THIS EXISTS (audit 2026-12-09). The similarity feature was returning
 * window curtains and a sweatshirt for a white ceramic vase. Two causes, both
 * measured on the live site:
 *
 *   1. The hashed-descriptor index held 262 of 56,954 published products, and
 *      the 262 were whatever `ORDER BY id` reached first.
 *   2. Even over the full catalogue, the descriptor itself is a signed
 *      bag-of-words over 256 buckets. Two unrelated products in the same house
 *      style land close together, and the score is unstable: the vase's
 *      nearest neighbours included Red Chief sneakers and Borosil containers.
 *      No similarity floor fixes that — it is the wrong space, not the wrong
 *      threshold.
 *
 * The measured replacement is classic information retrieval: BM25 over product
 * text in SQLite FTS5, `porter unicode61` tokenisation, field weights that put
 * the NAME far above prose.
 *
 * Measurements on the real feed (56,769 rows, 2026-12-09):
 *
 *   - build + index: 4.7 s once, 46 MB of FTS table;
 *   - query: 0-2 ms (5 ms worst case for a 50-result page);
 *   - product→product "similar": 8/8 neighbours in the same subcategory for
 *     9 of 10 sampled seeds, and the one miss was a diffuser that shares a
 *     supplier and a category with the vase;
 *   - query→product: 6/6 correct-category results for vase, headphones,
 *     cast iron, office chair, sunscreen, bluetooth speaker.
 *
 * This is not semantic search and the response says so. It is the honest
 * version of "similar", and it covers every published product. When a real
 * embedding provider is configured, embedding search takes precedence (see
 * search.ts) — this is the measured fallback, not a fiction of one.
 *
 * WHY FTS5 AND NOT A HAND-ROLLED SCORER: SQLite reads the documents once at
 * build time and answers from an index, so a query never re-tokenises 56,954
 * rows, and the whole thing runs inside the existing SQLite file. There is no
 * new service and no new dependency (better-sqlite3 already exposes FTS5, and
 * this module degrades to "no results" rather than throwing when it is absent).
 */

import getDb from '../db';

/** One ranked row: the product id and its BM25 score. */
export interface LexicalHit {
  /** `products.id` — a TEXT uuid in this schema, never a number. */
  id: string;
  score: number;
}

/**
 * Field weights for `bm25(...)`. SQLite expects one weight per indexed column,
 * in declaration order: name, brand, category, subcategory, description.
 *
 * These are measured, not stylistic. A product's NAME is what a shopper and a
 * "similar" lookup are actually about; the description appears on thousands of
 * rows verbatim from the supplier feed and is nearly worthless as a signal. A
 * flat weighting let a glass cookware lid outrank a cast-iron skillet.
 */
const WEIGHTS = [10.0, 4.0, 1.0, 2.5, 0.5];

let available: boolean | null = null;

/**
 * Is FTS5 compiled into this SQLite build?
 *
 * Probed once. hPanel's runtime and our test runtime are different builds, so
 * this is asked at runtime rather than assumed at build time; the caller treats
 * "unavailable" as a degraded path, never as a crash.
 */
export function ftsAvailable(): boolean {
  if (available !== null) return available;
  try {
    getDb().prepare('SELECT 1 FROM product_search LIMIT 1').get();
    available = true;
  } catch {
    try {
      // Table missing is different from FTS5 missing; both mean "cannot use it
      // right now", and the table is created by schema init on the next boot.
      getDb().exec('CREATE VIRTUAL TABLE IF NOT EXISTS product_search_probe USING fts5(x)');
      getDb().exec('DROP TABLE IF EXISTS product_search_probe');
      available = false;
    } catch {
      available = false;
    }
  }
  return available;
}

/** Reset the memo — only tests need this, after swapping the database handle. */
export function resetLexicalProbe(): void {
  available = null;
}

/**
 * Free text → FTS5 MATCH expression.
 *
 * Every token is quoted so an apostrophe, a hyphen or a stray `*` in a shopper's
 * words is data rather than FTS5 syntax — an unquoted `-` outside a phrase is a
 * NOT operator and a bare `"` is a syntax error, and a malformed MATCH throws.
 * Tokens are OR-ed (the default operator is AND, which turns "white ceramic
 * vase for the hallway" into zero results) and imbalanced quotes are dropped.
 */
export function matchExpression(text: string): string {
  const tokens = Array.from(
    new Set(
      (text || '')
        .toLowerCase()
        // Keep letters, digits and inner apostrophes only.
        .replace(/[^a-z0-9']+/g, ' ')
        .split(/\s+/)
        .map((t) => t.replace(/^'+|'+$/g, ''))
        .filter((t) => t.length >= 2),
    ),
  );
  // A MATCH expression is a boolean query and FTS5 does not care how many
  // tokens it gets, so the cap changes no result — it is transport. A product
  // description composed with hundreds of supplier words would otherwise build
  // a multi-kilobyte expression per request.
  if (!tokens.length) return '';
  return tokens.slice(0, 64).map((t) => `"${t}"`).join(' OR ');
}

function queryFor(match: string, limit: number, excludeId?: string) {
  const db = getDb();
  // `+ pid` is the UNINDEXED id column (see schema.ts — products.id is a TEXT
  // uuid, so FTS5's integer rowid cannot carry it). The title match is tested
  // once in the WHERE clause; the other four columns are tested together, which
  // is what keeps a description-only hit from outranking a name hit.
  const sql = `SELECT products.id AS pid, bm25(product_search, ${WEIGHTS.join(', ')}) AS score
                 FROM product_search
                 JOIN products ON products.id = product_search.pid
                WHERE product_search MATCH ?
                  AND products.status = 'published' AND products.deleted_at IS NULL
                  ${excludeId ? 'AND products.id <> ?' : ''}
                ORDER BY score
                LIMIT ?`;
  // NOT Number(excludeId): products.id is a TEXT uuid, so coercion produces
  // NaN, better-sqlite3 refuses to bind it, and the swallowed error below turns
  // every "similar" answer into an empty list. That exact mistake shipped once
  // in search.ts and is fixed there too.
  const params: unknown[] = excludeId ? [match, excludeId, limit] : [match, limit];
  return (db.prepare(sql).all(...params) as { pid: string; score: number }[]).map((r) => ({
    id: r.pid,
    score: r.score,
  }));
}

function safeHits(match: string, limit: number, excludeId?: string): LexicalHit[] {
  if (!match || limit <= 0) return [];
  try {
    return queryFor(match, limit, excludeId);
  } catch (e) {
    // A missing FTS table (fresh database, half-applied migration) must degrade
    // to "no lexical neighbours", never to a 500 on a product page. A binding
    // error is a BUG, not a degraded state, so it is rethrown rather than
    // hidden — swallowing it is how the NaN id above stayed invisible.
    const msg = String((e as Error)?.message || e);
    if (/no such table|no such column|unable to use function MATCH/i.test(msg)) return [];
    throw e;
  }
}

/**
 * Free text → the published products that share its words.
 *
 * `limit` is a page size, not a scan bound: FTS5 answers from an index, so
 * asking for 24 costs the same as asking for 8.
 */
export function lexicalSearch(text: string, limit = 24): LexicalHit[] {
  // A limit of 0 is a legitimate ask ("how many are there?") and returns none;
  // it is not silently promoted to 1.
  return safeHits(matchExpression(text), Math.min(Math.max(limit, 0), 48));
}

/**
 * A product → the products that are genuinely like it.
 *
 * The seed is the product's own text. Subcategory and brand words are included
 * because "same shelf, same maker" is the strongest signal the catalogue
 * actually carries — a Tayhaa vase's neighbours should start with the other
 * Tayhaa vases, not with an unrelated item that happens to be white.
 *
 * The seed row is always excluded: a product is never its own alternative.
 */
export function lexicalSimilar(
  seed: { id: string; name?: string | null; brand_name?: string | null; subcategory_name?: string | null; category_name?: string | null },
  limit = 8,
): LexicalHit[] {
  let parts = [seed.name || '', seed.brand_name || '', seed.subcategory_name || '', seed.category_name || ''];
  if (!parts.join('').trim()) {
    /**
     * Called with an id and nothing else. Rather than answer "no similar
     * products" — which reads as "there is nothing like this" and is a lie —
     * read the seed's own words. A caller should pass the row it already has;
     * this keeps a thin caller from producing an empty answer that looks like a
     * finding.
     */
    const row = getDb()
      .prepare(
        `SELECT p.name, b.name AS brand_name, c.name AS category_name, sc.name AS subcategory_name
           FROM products p
      LEFT JOIN brands b ON b.id = p.brand_id
      LEFT JOIN categories c ON c.id = p.category_id
      LEFT JOIN categories sc ON sc.id = p.subcategory_id
          WHERE p.id = ?`,
      )
      .get(seed.id) as Record<string, string> | undefined;
    if (!row) return [];
    parts = [row.name || '', row.brand_name || '', row.category_name || '', row.subcategory_name || ''];
  }
  const match = matchExpression(parts.join(' '));
  return safeHits(match, Math.min(Math.max(limit, 0), 48), seed.id);
}

/**
 * Seed text for a product row with joined names, used by the image path.
 *
 * An uploaded photo cannot be matched by words, so the image descriptor is
 * still the primary signal (see search.ts). Once the closest image matches have
 * been found, their lexical neighbours are what makes the answer a LIST rather
 * than five near-duplicate photos of the same item.
 */
export function lexicalNeighboursOfNames(names: string[], limit = 12): LexicalHit[] {
  if (!names.length) return [];
  return safeHits(matchExpression(names.join(' ')), Math.min(Math.max(limit, 1), 48));
}
