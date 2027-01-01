import type Database from 'better-sqlite3';
import { createHash } from 'node:crypto';
import { mpIdFromSlug } from './mp-id';
import { supplierPhotoId } from './supplier-photo-lookup';
import { getCatalogueRevision } from './catalogue-revision';

export const PHOTO_EVIDENCE_PAGE_LIMIT = 1500;
export const PHOTO_EVIDENCE_SNAPSHOT_LIMIT = 75000;
const sha = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');
const str = (value: unknown) => typeof value === 'string' ? value : '';

// Same field order as the offline verifier. No affiliate links, accounts,
// tracking IDs, prices or descriptions are part of an evidence snapshot.
export const PHOTO_EVIDENCE_STATE_FIELDS = [
  'product_id', 'slug', 'sku', 'name', 'brand', 'category_id',
  'subcategory_id', 'category', 'subcategory', 'colour',
  'sync_source', 'image_source', 'primary_image', 'gallery_sha256', 'updated_at',
  'expected_mp_id', 'recorded_photo_id', 'live_sku_count',
] as const;
type EvidenceField = typeof PHOTO_EVIDENCE_STATE_FIELDS[number];
export type PhotoEvidenceRow = Record<EvidenceField, string> & { state_sha256: string };
export class PhotoEvidenceSnapshotChanged extends Error {}

function colour(value: unknown): string {
  try {
    const specs = JSON.parse(str(value));
    if (!specs || typeof specs !== 'object' || Array.isArray(specs)) return '';
    const matches = Object.entries(specs).filter(([key]) => /^(colou?r)$/i.test(key.trim()));
    const values = [...new Set(matches.map(([, v]) => str(v).trim()).filter(Boolean))];
    return values.length === 1 ? values[0] : '';
  } catch { return ''; }
}

export type PhotoEvidencePageOptions = {
  after?: string;
  limit?: number;
  revision?: number;
  capturedAt?: string;
};

/**
 * Bound the number of raw rows scanned before filtering. Build SKU counts in
 * one grouped pass and use a Map instead of LEFT JOINing the materialized CTE:
 * SQLite planned the old query as SCAN sku_counts for every product (quadratic).
 * Every page is a fresh read transaction against the same catalogue revision.
 */
export function buildPhotoEvidencePage(db: Database.Database, options: PhotoEvidencePageOptions = {}) {
  const limit = options.limit ?? PHOTO_EVIDENCE_PAGE_LIMIT;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > PHOTO_EVIDENCE_PAGE_LIMIT)
    throw new Error('Invalid evidence page limit');
  return db.transaction(() => {
    const revision = getCatalogueRevision(db);
    if (revision === null) throw new Error('Catalogue revision unavailable');
    const now = Date.now();
    const captured_at = options.capturedAt ?? new Date(now).toISOString();
    const age = now - Date.parse(captured_at);
    if (options.revision !== undefined && options.revision !== revision ||
      !Number.isFinite(age) || age < 0 || age > 15 * 60_000)
      throw new PhotoEvidenceSnapshotChanged('Catalogue revision changed or evidence snapshot expired');

    // Take the bounded keyset from the primary ID index first, avoiding a
    // repeat scan/sort of the entire published catalogue for every page.
    // Non-supplier/deleted/draft rows supply only the private cursor ID; no
    // other fields leave the query for those rows. Filter exact IDs below.
    const query = db.prepare(`WITH page_ids AS (
      SELECT id FROM products WHERE id > ? ORDER BY id LIMIT ?
    )
    SELECT page_ids.id AS cursor_id,p.id AS product_id,p.slug,p.sku,p.name,
      b.name AS brand,p.category_id,p.subcategory_id,
      c.name AS category,sc.name AS subcategory,p.specifications,p.sync_source,
      p.image_source,p.primary_image,p.gallery_images,p.updated_at
      FROM page_ids
      LEFT JOIN products p ON p.id=page_ids.id AND p.status='published' AND p.deleted_at IS NULL
        AND p.primary_image LIKE 'https://img.tatacliq.com/%'
      LEFT JOIN brands b ON b.id=p.brand_id
      LEFT JOIN categories c ON c.id=p.category_id
      LEFT JOIN categories sc ON sc.id=p.subcategory_id
      ORDER BY page_ids.id`);
    const rawPage = query.all(options.after ?? '', limit + 1) as Record<string, unknown>[];
    const hasMore = rawPage.length > limit;
    const scanned = rawPage.slice(0, limit);
    const candidates = scanned.flatMap(raw => {
      const expected = mpIdFromSlug(str(raw.slug));
      const actual = supplierPhotoId(str(raw.primary_image));
      if (!expected || !actual || expected === actual ||
        !/^\d{15}$/.test(expected) || !/^\d{15}$/.test(actual)) return [];
      return [{ raw, expected, actual }];
    });

    // Group the entire live SKU namespace once within this read transaction.
    // This includes exact/local/non-supplier images so duplicate SKUs cannot
    // escape the verifier. ASCII MP IDs use SQLite's same uppercase semantics.
    const wanted = new Set(candidates.map(({raw}) => str(raw.sku).trim().toUpperCase()));
    const counts = new Map<string, string>();
    if (wanted.size) {
      const countQuery = db.prepare(`SELECT UPPER(TRIM(sku)) AS sku_key,COUNT(*) AS n
        FROM products WHERE status='published' AND deleted_at IS NULL
        AND TRIM(COALESCE(sku,''))<>'' GROUP BY UPPER(TRIM(sku))`);
      for (const count of countQuery.iterate() as Iterable<{ sku_key: string; n: number }>)
        if (wanted.has(count.sku_key)) counts.set(count.sku_key, String(count.n));
    }

    const rows: PhotoEvidenceRow[] = candidates.map(({raw, expected, actual}) => {
      return makePhotoEvidenceRow(raw, expected, actual, counts.get(str(raw.sku).trim().toUpperCase()) ?? '');
    });
    return { schema: 'alaya-supplier-photo-evidence-page-v1', captured_at, revision,
      count: rows.length, scanned: scanned.length,
      next_cursor: hasMore ? str(scanned[scanned.length-1].cursor_id) : null, rows };
  })();
}

/** The snapshot and authenticated restore path must use the identical digest. */
export function makePhotoEvidenceRow(raw: Record<string, unknown>, expected: string, actual: string, liveSkuCount: string): PhotoEvidenceRow {
  const row = {
    product_id: str(raw.product_id), slug: str(raw.slug), sku: str(raw.sku),
    name: str(raw.name), brand: str(raw.brand), category_id: str(raw.category_id),
    subcategory_id: str(raw.subcategory_id), category: str(raw.category),
    subcategory: str(raw.subcategory), colour: colour(raw.specifications),
    sync_source: str(raw.sync_source), image_source: str(raw.image_source),
    primary_image: str(raw.primary_image), gallery_sha256: sha(str(raw.gallery_images)),
    updated_at: str(raw.updated_at), expected_mp_id: 'MP'+expected,
    recorded_photo_id: 'MP'+actual,
    live_sku_count: liveSkuCount,
  };
  return { ...row, state_sha256: sha(JSON.stringify(PHOTO_EVIDENCE_STATE_FIELDS.map(field => row[field]))) };
}

