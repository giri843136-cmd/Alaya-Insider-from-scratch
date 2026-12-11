/**
 * FILL A CURATED COLLECTION FROM THE LIVE CATALOGUE.
 *
 * Owner (2026-12-11): his collections read "0 products" on the live site because
 * they pointed at the 21 demo rows. This module is the server half of
 * `collection-rules.ts`: it reads the rule stored on the collection, scans the
 * live catalogue, and REPLACES the membership with what the rule selected.
 *
 * Decisions that matter:
 *
 *   - REPLACE, NOT APPEND. A rule owns its collection. Appending would let a
 *     product that no longer qualifies linger forever, so the member set is
 *     rebuilt on every run and ends up exactly equal to the current selection.
 *   - A HAND-STOCKED COLLECTION IS NEVER TOUCHED. No rule means no run; the
 *     owner's manual picks are his.
 *   - IT CANNOT EMPTY A COLLECTION BY ACCIDENT. If the catalogue read fails, or
 *     the rule selects nothing at all, the existing members are LEFT ALONE and
 *     the run reports why. An empty result is legitimate, but it is reported
 *     rather than silently written over a good rail.
 *   - THE COUNT AND TIMESTAMP ARE WRITTEN EVERY RUN, so "0 products because the
 *     rule found none" is distinguishable from "0 products because it has never
 *     run" — the exact ambiguity that hid this bug for weeks.
 */
import getDb from './db';
import { COLLECTION_SELECTORS, selectCollection, type Candidate, type CollectionSelector } from './collection-rules';

export type FillReport = {
  slug: string;
  /** 'filled' = membership replaced; the rest are honest non-actions. */
  outcome: 'filled' | 'no-rule' | 'empty-selection' | 'error';
  selected: number;
  note?: string;
};

/** Every ancestor name for a category, so a rule can match a department from a leaf. */
function categoryPath(db: ReturnType<typeof getDb>): Map<string, string> {
  const rows = db.prepare('SELECT id, name, parent_id FROM categories').all() as Array<{
    id: string;
    name: string;
    parent_id: string | null;
  }>;
  const byId = new Map(rows.map((r) => [r.id, r]));
  const pathOf = new Map<string, string>();
  for (const r of rows) {
    const parts: string[] = [];
    let cursor: typeof r | undefined = r;
    const guard = new Set<string>();
    while (cursor && !guard.has(cursor.id)) {
      guard.add(cursor.id);
      parts.unshift(cursor.name);
      cursor = cursor.parent_id ? byId.get(cursor.parent_id) : undefined;
    }
    pathOf.set(r.id, parts.join(' > '));
  }
  return pathOf;
}

/**
 * Read candidates with a bounded scan. `LIMIT` exists so a 57k-row catalogue
 * cannot be loaded into memory by a page render; the ordering is stable so the
 * same catalogue always produces the same selection.
 */
export function readCandidates(limit = 20000): Candidate[] {
  const db = getDb();
  const paths = categoryPath(db);
  const rows = db
    .prepare(
      `SELECT p.id, p.name, p.slug, p.status, p.deleted_at, p.current_price, p.price,
              b.name AS brand_name, c.name AS category_name, p.category_id
         FROM products p
         LEFT JOIN brands b ON p.brand_id = b.id
         LEFT JOIN categories c ON p.category_id = c.id
        WHERE p.deleted_at IS NULL AND p.status = 'published'
        ORDER BY p.id
        LIMIT ?`,
    )
    .all(limit) as Array<Candidate & { category_id: string | null }>;

  return rows.map((r) => ({
    ...r,
    category_path: (r.category_id && paths.get(r.category_id)) || r.category_name || '',
  }));
}

/** Fill one collection by slug. Returns what it did, never throws for a normal case. */
export function fillCollection(slug: string): FillReport {
  const db = getDb();
  const collection = db.prepare('SELECT * FROM collections WHERE slug = ?').get(slug) as
    | { id: string; slug: string; rule_json: string | null }
    | undefined;
  if (!collection) return { slug, outcome: 'error', selected: 0, note: 'no such collection' };

  // A hand-stocked collection is the owner's; this never runs for it.
  let selector: CollectionSelector | null = null;
  const stored = (collection.rule_json ?? '').trim();
  if (stored) {
    try {
      selector = JSON.parse(stored) as CollectionSelector;
    } catch {
      return { slug, outcome: 'error', selected: 0, note: 'the stored rule is not valid JSON' };
    }
  } else if (COLLECTION_SELECTORS[slug]) {
    // No rule saved yet: the built-in editorial rule for this slug is the
    // starting point, and is persisted so the panel can edit it from there.
    selector = COLLECTION_SELECTORS[slug];
    db.prepare('UPDATE collections SET rule_json = ? WHERE id = ?').run(JSON.stringify(selector), collection.id);
  }

  if (!selector) return { slug, outcome: 'no-rule', selected: 0, note: 'this collection is stocked by hand' };

  let picked: Array<{ id: string }>;
  try {
    picked = selectCollection(readCandidates(), selector, 24);
  } catch (error: any) {
    return { slug, outcome: 'error', selected: 0, note: String(error?.message ?? error).slice(0, 200) };
  }

  if (picked.length === 0) {
    // Reported, not written: an empty selection leaves the current rail intact so
    // a bad rule cannot silently blank a live collection.
    db.prepare('UPDATE collections SET last_filled_at = datetime(\'now\'), last_filled_count = 0 WHERE id = ?').run(
      collection.id,
    );
    return {
      slug,
      outcome: 'empty-selection',
      selected: 0,
      note: 'the rule matched nothing in the catalogue; existing members were left alone',
    };
  }

  db.transaction(() => {
    db.prepare('DELETE FROM collection_products WHERE collection_id = ?').run(collection.id);
    const insert = db.prepare(
      'INSERT INTO collection_products (collection_id, product_id, sort_order) VALUES (?, ?, ?)',
    );
    picked.forEach((p, i) => insert.run(collection.id, p.id, i));
    db.prepare(
      "UPDATE collections SET last_filled_at = datetime('now'), last_filled_count = ?, updated_at = datetime('now') WHERE id = ?",
    ).run(picked.length, collection.id);
  })();

  return { slug, outcome: 'filled', selected: picked.length };
}

/** Fill every rule-driven collection. Used by the cron and the admin button. */
export function fillAllCollections(): FillReport[] {
  const db = getDb();
  // EVERY active collection is reported, including the hand-stocked ones: the
  // panel must be able to say "editor-picks is stocked by hand" rather than
  // leaving it out of the list and letting it look like a bug. A hand-stocked
  // collection still returns 'no-rule' and is still never written to.
  const rows = db
    .prepare('SELECT slug FROM collections WHERE is_active = 1 ORDER BY sort_order, slug')
    .all() as Array<{ slug: string }>;
  // Slugs with a built-in rule are included even if the row is missing a rule,
  // so a fresh install fills itself without anyone pressing anything.
  const slugs = new Set([...rows.map((r) => r.slug), ...Object.keys(COLLECTION_SELECTORS)]);
  return [...slugs].map((slug) => fillCollection(slug));
}
