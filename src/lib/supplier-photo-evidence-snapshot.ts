import type Database from 'better-sqlite3';
import { createHash } from 'node:crypto';
import { mpIdFromSlug } from './mp-id';
import { supplierPhotoId } from './supplier-photo-lookup';
import { getCatalogueRevision } from './catalogue-revision';

const MAX_ROWS = 75000;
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
export class PhotoEvidenceSnapshotTooLarge extends Error {}

function colour(value: unknown): string {
  try {
    const specs = JSON.parse(str(value));
    if (!specs || typeof specs !== 'object' || Array.isArray(specs)) return '';
    const matches = Object.entries(specs).filter(([key]) => /^(colou?r)$/i.test(key.trim()));
    const values = [...new Set(matches.map(([, v]) => str(v).trim()).filter(Boolean))];
    return values.length === 1 ? values[0] : '';
  } catch { return ''; }
}

export function buildPhotoEvidenceSnapshot(db: Database.Database) {
  return db.transaction(() => {
    const revision = getCatalogueRevision(db);
    if (revision === null) throw new Error('Catalogue revision unavailable');
    const captured_at = new Date().toISOString();
    const query = db.prepare(`WITH sku_counts AS (
      SELECT UPPER(TRIM(sku)) AS sku_key,COUNT(*) AS n FROM products
      WHERE status='published' AND deleted_at IS NULL AND TRIM(COALESCE(sku,''))<>''
      GROUP BY UPPER(TRIM(sku))
    )
    SELECT p.id AS product_id,p.slug,p.sku,p.name,sku_counts.n AS live_sku_count,
      b.name AS brand,p.category_id,p.subcategory_id,
      c.name AS category,sc.name AS subcategory,p.specifications,p.sync_source,
      p.image_source,p.primary_image,p.gallery_images,p.updated_at
      FROM products p
      LEFT JOIN sku_counts ON sku_counts.sku_key=UPPER(TRIM(p.sku))
      LEFT JOIN brands b ON b.id=p.brand_id
      LEFT JOIN categories c ON c.id=p.category_id
      LEFT JOIN categories sc ON sc.id=p.subcategory_id
      WHERE p.status='published' AND p.deleted_at IS NULL
        AND p.primary_image LIKE 'https://img.tatacliq.com/%'
      ORDER BY p.id`);
    const rows: PhotoEvidenceRow[] = [];
    for (const raw of query.iterate() as Iterable<Record<string, unknown>>) {
      const expected = mpIdFromSlug(str(raw.slug));
      const actual = supplierPhotoId(str(raw.primary_image));
      // Only the exact supplier photo-ID mismatch backlog. Existing local
      // repairs, unknown URLs, missing IDs and exact IDs are not candidates.
      if (!expected || !actual || expected === actual ||
        !/^\d{15}$/.test(expected) || !/^\d{15}$/.test(actual)) continue;
      if (rows.length >= MAX_ROWS) throw new PhotoEvidenceSnapshotTooLarge('More than 75,000 candidates; refusing a partial snapshot');
      const row = {
        product_id: str(raw.product_id), slug: str(raw.slug), sku: str(raw.sku),
        name: str(raw.name), brand: str(raw.brand), category_id: str(raw.category_id),
        subcategory_id: str(raw.subcategory_id), category: str(raw.category),
        subcategory: str(raw.subcategory), colour: colour(raw.specifications),
        sync_source: str(raw.sync_source), image_source: str(raw.image_source),
        primary_image: str(raw.primary_image), gallery_sha256: sha(str(raw.gallery_images)),
        updated_at: str(raw.updated_at), expected_mp_id: 'MP'+expected,
        recorded_photo_id: 'MP'+actual,
        live_sku_count: String(raw.live_sku_count ?? ''),
      };
      rows.push({ ...row, state_sha256: sha(JSON.stringify(PHOTO_EVIDENCE_STATE_FIELDS.map(field => row[field]))) });
    }
    // The transaction binds all rows to the same catalogue version. It is a
    // review snapshot, not a write authorization or a grant of image rights.
    return { schema: 'alaya-supplier-photo-evidence-v1', captured_at, revision, count: rows.length, rows };
  })();
}
