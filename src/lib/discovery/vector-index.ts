/**
 * VECTOR INDEX — brute-force cosine over the published catalogue.
 *
 * Why not a vector database: the live catalogue is 786 products (verified via
 * /api/version, 2026-12-09). A full scan is 786 × 768 multiply-adds ≈ 600k
 * flops — under a millisecond in a tight loop, and it needs no service, no
 * extra credential and no data leaving the host. Adding pgvector or an
 * external index would buy accuracy identical at this size and cost a new
 * moving part. `MAX_CANDIDATES` below is the tripwire: if the catalogue ever
 * outgrows a scan, queries are capped and the response says so rather than
 * silently degrading.
 *
 * The index is built per (provider, model) and memoised for the process; it
 * rebuilds when the catalogue revision changes, so a price/publish edit does
 * not require a restart to change rankings.
 */

import getDb from '../db';
import { cacheGet, cachePut, subjectId } from './provider';
import { fenceCatalogueText } from './prompt-fence';

export const MAX_CANDIDATES = 5000;

export interface IndexedProduct {
  id: number;
  slug: string;
  name: string;
  vector: Float32Array;
}

export interface IndexResult {
  products: IndexedProduct[];
  /** True when the catalogue exceeded MAX_CANDIDATES and was truncated. */
  truncated: boolean;
  total: number;
  provider: string;
  model: string;
  builtAt: number;
}

const memo = new Map<string, IndexResult>();

/** Text that represents a product, drawn only from columns that exist. */
export function productText(row: Record<string, any>): string {
  const parts = [
    row.name,
    row.brand_name,
    row.category_name,
    row.subcategory_name,
    row.short_description,
    row.tags,
    row.best_for,
    row.why_we_recommend,
  ];
  // FENCED at composition time, so the local descriptor and any remote model
  // receive the identical neutralised, length-capped string. Fencing later would
  // leave the two paths disagreeing about what the product "is".
  return fenceCatalogueText(parts.filter(Boolean).join(' · ')).text;
}

function catalogueRevision(): string {
  try {
    const r = getDb().prepare('SELECT revision FROM catalogue_revision LIMIT 1').get() as { revision?: number } | undefined;
    return String(r?.revision ?? 0);
  } catch {
    return '0';
  }
}

/**
 * Load cached vectors for every published product. Products never embedded
 * (a fresh import) are simply absent: they cannot be ranked by meaning yet,
 * and pretending they were would be a fabricated match. The caller reports
 * coverage so the gap is visible rather than mysterious.
 */
export function getIndex(provider: string, model: string): IndexResult {
  const key = `${provider}|${model}|${catalogueRevision()}`;
  const hit = memo.get(key);
  if (hit) return hit;

  const db = getDb();
  const rows = db
    .prepare(
      `SELECT p.id, p.slug, p.name, b.name AS brand_name, c.name AS category_name,
              sc.name AS subcategory_name, p.short_description, p.tags, p.best_for,
              p.why_we_recommend
         FROM products p
    LEFT JOIN brands b ON b.id = p.brand_id
    LEFT JOIN categories c ON c.id = p.category_id
    LEFT JOIN categories sc ON sc.id = p.subcategory_id
        WHERE p.status = 'published' AND p.deleted_at IS NULL
        ORDER BY p.id
        LIMIT ?`,
    )
    .all(MAX_CANDIDATES + 1) as Record<string, any>[];

  const truncated = rows.length > MAX_CANDIDATES;
  const use = truncated ? rows.slice(0, MAX_CANDIDATES) : rows;

  const products: IndexedProduct[] = [];
  for (const row of use) {
    const subject = subjectId(productText(row));
    const vec = cacheGet('text', subject, provider, model);
    if (!vec) continue;
    products.push({
      id: row.id,
      slug: row.slug,
      name: row.name,
      vector: Float32Array.from(vec),
    });
  }

  const result: IndexResult = {
    products,
    truncated,
    total: use.length,
    provider,
    model,
    builtAt: Date.now(),
  };
  memo.set(key, result);
  return result;
}

export function invalidateIndex(): void {
  memo.clear();
}

/**
 * Embed and cache every published product that is missing from the index.
 *
 * Runs in small batches so a 786-product catalogue cannot blow a request
 * timeout, and it RETURNS what it did — the admin screen shows coverage
 * climbing. `embed` is injected so this stays provider-agnostic and testable
 * without a network.
 */
export async function backfillIndex(
  provider: string,
  model: string,
  embed: (text: string) => Promise<{
    ok: boolean; vector: number[]; provider: string; model: string;
  }>,
  opts: { limit?: number } = {},
): Promise<{ embedded: number; skipped: number; failed: number; remaining: number }> {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT p.id, p.slug, p.name, b.name AS brand_name, c.name AS category_name,
              sc.name AS subcategory_name, p.short_description, p.tags, p.best_for,
              p.why_we_recommend
         FROM products p
    LEFT JOIN brands b ON b.id = p.brand_id
    LEFT JOIN categories c ON c.id = p.category_id
    LEFT JOIN categories sc ON sc.id = p.subcategory_id
        WHERE p.status = 'published' AND p.deleted_at IS NULL
        ORDER BY p.id
        LIMIT ?`,
    )
    .all(backfillScanLimit()) as Record<string, any>[];

  let embedded = 0;
  let skipped = 0;
  let failed = 0;
  const limit = opts.limit ?? Number.MAX_SAFE_INTEGER;
  let remaining = 0;

  for (const row of rows) {
    const text = productText(row);
    if (!text.trim()) {
      failed++;
      continue;
    }
    const subject = subjectId(text);
    if (cacheGet('text', subject, provider, model)) {
      skipped++;
      continue;
    }
    if (embedded >= limit) {
      remaining++;
      continue;
    }
    const r = await embed(text);
    if (r.ok && r.vector.length) {
      // Same rule as the image path: the cache key must name the model that
      // actually produced this vector, because `embed` may have degraded from
      // Gemini to the local descriptor mid-run.
      cachePut('text', subject, r.provider, r.model, r.vector, row.slug);
      embedded++;
    } else {
      failed++;
    }
  }

  invalidateIndex();
  return { embedded, skipped, failed, remaining };
}

function backfillScanLimit(): number {
  return Math.max(MAX_CANDIDATES, 20000);
}

export interface RankedHit {
  product: IndexedProduct;
  similarity: number;
}

/** Cosine similarity. Both sides are already L2-normalised, so it is a dot product. */
export function cosine(a: Float32Array | number[], b: Float32Array | number[]): number {
  const n = Math.min(a.length, b.length);
  if (n === 0) return 0;
  let dot = 0;
  for (let i = 0; i < n; i++) dot += (a as any)[i] * (b as any)[i];
  return dot;
}

/**
 * Rank the index against a query vector.
 *
 * `minSimilarity` exists because a hashed-word descriptor gives every product a
 * non-zero score with every query; without a floor, "unrelated" results would
 * be presented as matches. The floor is a ranking cut, NOT a confidence, and
 * the UI never shows the number.
 */
export function rank(
  query: Float32Array | number[],
  index: IndexResult,
  opts: { limit?: number; minSimilarity?: number; excludeIds?: number[] } = {},
): RankedHit[] {
  const limit = Math.max(1, Math.min(opts.limit ?? 24, 100));
  const floor = opts.minSimilarity ?? 0;
  const exclude = new Set(opts.excludeIds || []);
  const hits: RankedHit[] = [];
  for (const p of index.products) {
    if (exclude.has(p.id)) continue;
    const s = cosine(query, p.vector);
    if (s < floor) continue;
    hits.push({ product: p, similarity: s });
  }
  hits.sort((a, b) => b.similarity - a.similarity);
  return hits.slice(0, limit);
}

// ─── Image index ────────────────────────────────────────────────────────────

export interface IndexedImage {
  id: number;
  slug: string;
  name: string;
  vector: Float32Array;
}

export interface ImageIndexResult {
  products: IndexedImage[];
  total: number;
  provider: string;
  model: string;
  builtAt: number;
}

const imageMemo = new Map<string, ImageIndexResult>();

/**
 * The image index. Kept separate from the text index because the two spaces
 * are not comparable: a photo can only be matched against other images, and a
 * query can only be matched against text. Mixing them would produce scores
 * that look meaningful and are not.
 */
export function getImageIndex(provider: string, model: string): ImageIndexResult {
  const key = `${provider}|${model}|${catalogueRevision()}`;
  const hit = imageMemo.get(key);
  if (hit) return hit;

  const rows = getDb()
    .prepare(
      `SELECT id, slug, name FROM products
        WHERE status = 'published' AND deleted_at IS NULL AND primary_image IS NOT NULL
          AND primary_image <> ''
        ORDER BY id LIMIT ?`,
    )
    .all(MAX_CANDIDATES + 1) as Record<string, any>[];

  const use = rows.slice(0, MAX_CANDIDATES);
  const products: IndexedImage[] = [];
  for (const row of use) {
    const vec = cacheGet('image', row.slug, provider, model);
    if (!vec) continue;
    products.push({ id: row.id, slug: row.slug, name: row.name, vector: Float32Array.from(vec) });
  }

  const result: ImageIndexResult = {
    products, total: use.length, provider, model, builtAt: Date.now(),
  };
  imageMemo.set(key, result);
  return result;
}

export function invalidateImageIndex(): void {
  imageMemo.clear();
}

/**
 * Resolve a stored `primary_image` to bytes on the host.
 *
 * Two storage shapes coexist (documented in the preservation report): bundled
 * originals live under `public/`, live imports live in the uploads directory.
 * A path that escapes its root is refused — a catalogue row must never be able
 * to make the server read an arbitrary file.
 */
export async function readProductImage(primaryImage: string): Promise<{ bytes: Uint8Array; mime: string } | null> {
  const fs = await import('node:fs');
  const path = await import('node:path');
  if (!primaryImage || typeof primaryImage !== 'string') return null;
  if (primaryImage.startsWith('/api/uploads/')) {
    const { openServedMedia } = await import('../media-serve');
    const served = openServedMedia(path.basename(primaryImage));
    if (!served.ok) return null;
    return { bytes: new Uint8Array(served.buffer), mime: served.mime };
  }
  if (!primaryImage.startsWith('/images/')) return null;
  // Reject traversal shape BEFORE the path is built, rather than only checking
  // containment afterwards. Two independent guards, so neither has to be
  // perfect: a `.` or `..` segment, a backslash, a NUL, or a `//` is refused
  // outright; and the resolved path must still sit under the public root after
  // symlink resolution.
  if (/[\u0000\\]/.test(primaryImage) || primaryImage.split('/').some((seg) => seg === '..' || seg === '.')) {
    return null;
  }
  const root = path.join(process.cwd(), 'public');
  const full = path.normalize(path.join(root, primaryImage));
  if (!full.startsWith(root + path.sep)) return null;
  try {
    // Symlinks are the remaining way out of the root: resolve the real path and
    // re-check containment against the same boundary.
    const real = fs.realpathSync(full);
    const realRoot = fs.realpathSync(root);
    if (!real.startsWith(realRoot + path.sep)) return null;
    const buf = fs.readFileSync(real);
    const ext = path.extname(real).toLowerCase();
    const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp'
      : ext === '.gif' ? 'image/gif' : 'image/jpeg';
    return { bytes: new Uint8Array(buf), mime };
  } catch {
    return null;
  }
}

/**
 * Embed every published product's image that is not yet cached.
 *
 * Skipped honestly: a product with no servable image is counted, not faked.
 */
export async function backfillImageIndex(
  _provider: string,
  _model: string,
  embed: (bytes: Uint8Array, mime: string) => Promise<{
    ok: boolean; vector: number[]; provider: string; model: string;
  }>,
  opts: { limit?: number } = {},
): Promise<{
  embedded: number; skipped: number; missingImage: number; failed: number; remaining: number;
  /** Models that the embedder actually reported, in first-seen order. */
  usedModels: string[];
  /** True when the configured model was NOT the one that produced the vectors. */
  degraded: boolean;
  fallbackModel: string | null;
}> {
  const rows = getDb()
    .prepare(
      `SELECT id, slug, primary_image FROM products
        WHERE status = 'published' AND deleted_at IS NULL
        ORDER BY id LIMIT ?`,
    )
    .all(backfillScanLimit()) as Record<string, any>[];

  let embedded = 0, skipped = 0, missingImage = 0, failed = 0, remaining = 0;
  const limit = opts.limit ?? Number.MAX_SAFE_INTEGER;
  const usedModels: string[] = [];

  for (const row of rows) {
    // Cheap pre-check against whatever the last embedder reported; the
    // authoritative key comes back from the embedder itself below.
    const img = await readProductImage(row.primary_image);
    if (!img) {
      missingImage++;
      continue;
    }
    if (embedded >= limit) {
      remaining++;
      continue;
    }
    const r = await embed(img.bytes, img.mime);
    if (!r.ok || !r.vector.length) {
      failed++;
      continue;
    }
    // KEY FROM THE EMBEDDER, not from the caller. The vector was produced by
    // `r.provider`/`r.model`; writing it under any other name creates a row
    // that exists and is never found. (This exact bug made image search return
    // zero products while the admin panel reported 21 indexed.)
    if (!usedModels.includes(r.model)) usedModels.push(r.model);
    if (cacheGet('image', row.slug, r.provider, r.model)) {
      skipped++;
      continue;
    }
    // KEYED ON THE PRODUCER. When Gemini is failing, `r.model` is the local
    // colour grid, while the index is read back under the CONFIGURED model.
    // Storing such a row under the configured name creates a vector that
    // exists and can never be found again — the exact silent-empty-index
    // failure this function must not repeat. Rows written under a fallback
    // model are therefore reported as degraded so the operator sees that the
    // image index is not yet usable by an AI query.
    cachePut('image', row.slug, r.provider, r.model, r.vector, row.primary_image);
    embedded++;
  }

  // Compare each produced model against what the caller asked for. A stored
  // vector under any other model is unreachable by a query keyed on the
  // configured one, so it counts as degraded rather than done.
  const fallbacks = usedModels.filter((m) => m !== _model);
  invalidateImageIndex();
  return {
    embedded, skipped, missingImage, failed, remaining,
    usedModels,
    degraded: fallbacks.length > 0,
    fallbackModel: fallbacks[0] ?? null,
  };
}
