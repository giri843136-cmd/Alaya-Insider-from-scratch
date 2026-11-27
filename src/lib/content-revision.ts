import crypto from 'crypto';
import type Database from 'better-sqlite3';

/**
 * A fingerprint of everything an operator can change from the admin panel.
 *
 * Owner report (2026-11-26): "details are not sinking each other. some times
 * product is vesibling some times its not vesibling on other devices … what
 * ever the changes i will make on admin pannel it as to sink all over at once."
 *
 * Two very different faults produce exactly that sentence, and they need
 * opposite repairs:
 *
 *   1. DELIVERY — one device is being served from a cache (an edge, a proxy, a
 *      carrier) that still holds the pre-edit HTML. Fix: never share-cache
 *      catalogue HTML (middleware), and invalidate on write.
 *   2. STORAGE — the devices are talking to two different servers, each with
 *      its own copy of the SQLite file. Nothing about caching will ever make
 *      them agree: a write lands in one file and simply is not in the other.
 *
 * `contentSnapshot()` is what tells them apart. It hashes the catalogue as the
 * *server answering the request* actually sees it. Open /api/version on two
 * devices:
 *
 *   same fingerprint, pages differ  → cache (now impossible for HTML)
 *   different fingerprint           → two stores, and the edit never reached one
 *                                     of them
 *
 * Deliberately built from the columns an operator edits — name, price, status,
 * slug, category/brand names and the per-row updated_at — so any admin save
 * moves the hash, and a no-op re-save (same values) does not.
 */
export type ContentSnapshot = {
  /** 12 hex chars over the catalogue's editable state. */
  fingerprint: string;
  products: number;
  published: number;
  categories: number;
  brands: number;
  /** Newest updated_at across the operator-editable tables, ISO or null. */
  latestWrite: string | null;
};

/**
 * SQLite stores these as `YYYY-MM-DD HH:MM:SS`; the rest of the site speaks
 * ISO-8601. Normalise so an operator comparing two /api/version answers is not
 * tripped by a missing `T`/`Z`.
 */
function toIso(value: string): string {
  const v = value.trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(v)) {
    return `${v.replace(' ', 'T')}${v.endsWith('Z') ? '' : 'Z'}`;
  }
  return v;
}

function maxIso(values: (string | null | undefined)[]): string | null {
  let max: string | null = null;
  for (const v of values) {
    if (!v) continue;
    if (max === null || v > max) max = v;
  }
  return max === null ? null : toIso(max);
}

/**
 * @param db an open better-sqlite3 handle (the caller owns readiness).
 * Throws if the catalogue tables cannot be read — the caller decides what an
 * unreadable database means for its own answer.
 */
export function contentSnapshot(db: Database.Database): ContentSnapshot {
  // CAPACITY (owner, 2026-11-27): "in future we will add products upto 2L".
  //
  // This used to build three arrays of every row, then JSON.stringify them —
  // at 200,000 products that is ~200 MB of intermediate objects per call, on an
  // endpoint a phone polls. The hash is now fed ROW BY ROW with an explicit
  // delimiter, so memory stays flat, and the counts come from SQL instead of
  // array lengths. Same twelve hex characters for the same catalogue: it hashes
  // the same fields in the same order.
  const hash = crypto.createHash('sha256');
  const counts = db
    .prepare(
      `SELECT
         COUNT(*) AS total,
         SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) AS published,
         MAX(updated_at) AS latest
       FROM products WHERE deleted_at IS NULL`,
    )
    .get() as { total: number; published: number | null; latest: string | null };

  let latestWrite: string | null = counts?.latest ?? null;

  const bumpLatest = (v: string | null | undefined) => {
    if (!v) return;
    if (latestWrite === null || v > latestWrite) latestWrite = v;
  };

  // Products: streamed, one row at a time.
  const productRows = db
    .prepare(
      `SELECT slug, name, current_price, status, category_id, brand_id, updated_at
         FROM products WHERE deleted_at IS NULL ORDER BY slug`,
    )
    .iterate() as IterableIterator<any>;
  hash.update('[products]');
  for (const p of productRows) {
    hash.update(
      `${p.slug}\u001f${p.name}\u001f${p.current_price}\u001f${p.status}\u001f${p.category_id}\u001f${p.brand_id}\u001f${p.updated_at ?? ''}\u001e`,
    );
    bumpLatest(p.updated_at);
  }

  const categoryRows = db
    .prepare('SELECT id, name, slug, updated_at FROM categories ORDER BY id')
    .all() as any[];
  hash.update('[categories]');
  for (const c of categoryRows) {
    hash.update(`${c.id}\u001f${c.name}\u001f${c.slug}\u001f${c.updated_at ?? ''}\u001e`);
    bumpLatest(c.updated_at);
  }

  const brandRows = db
    .prepare('SELECT id, name, slug, updated_at FROM brands ORDER BY id')
    .all() as any[];
  hash.update('[brands]');
  for (const b of brandRows) {
    hash.update(`${b.id}\u001f${b.name}\u001f${b.slug}\u001f${b.updated_at ?? ''}\u001e`);
    bumpLatest(b.updated_at);
  }

  return {
    fingerprint: hash.digest('hex').slice(0, 12),
    products: Number(counts?.total ?? 0),
    published: Number(counts?.published ?? 0),
    categories: categoryRows.length,
    brands: brandRows.length,
    latestWrite: latestWrite ? toIso(latestWrite) : null,
  };
}

/** Kept for callers that only want the hash (e.g. a future ETag). */
export function contentFingerprint(db: Database.Database): string {
  return contentSnapshot(db).fingerprint;
}
