/**
 * PUBLIC DISCOVERY — the one place a similarity becomes a product list.
 *
 * Every public surface (image upload, text description, similar products) goes
 * through here so three invariants hold everywhere at once:
 *
 *  1. NO NUMERIC SCORE LEAVES THIS MODULE. `toPublicMatch` drops `similarity`
 *     entirely. A raw cosine between two hashed descriptors (or even two
 *     embeddings) is not a probability the product matches; printing it would
 *     be invented precision, which the brief forbids outright.
 *
 *  2. ONLY PUBLISHED, NON-DELETED ROWS ARE EVER RETURNED. The index is built
 *     from `status='published' AND deleted_at IS NULL`, and the final
 *     hydration re-checks it, so an unpublished row cannot reach a visitor
 *     through this path even if the cache is stale.
 *
 *  3. THE PROVIDER IS DISCLOSED. Responses carry `engine.remote` and
 *     `engine.note`; when no key is configured the UI says "matched on words,
 *     not meaning" rather than implying AI.
 */

import getDb from '../db';
import { publicProduct } from '../public-product';
import {
  embedText, embedImage, providerConfig, logEvent, type EmbeddingResult,
} from './provider';
import { getIndex, getImageIndex, rank, productText, type RankedHit, type IndexResult } from './vector-index';

export interface DiscoveryEngine {
  provider: string;
  model: string;
  remote: boolean;
  note: string;
  /** Products in the index, and published products in total — coverage is honest. */
  indexed: number;
  published: number;
  truncated: boolean;
}

export interface DiscoveryResponse {
  products: Record<string, unknown>[];
  engine: DiscoveryEngine;
  /** Set when the catalogue has not been embedded yet (admin must run backfill). */
  coldStart?: boolean;
}

/**
 * Strip the score. The public shape is deliberately identical to the rest of
 * the API so ProductCard and friends need no special case.
 */
export function toPublicMatch(hit: RankedHit, extra: readonly string[] = []): Record<string, unknown> {
  const row = getDb()
    .prepare(
      `SELECT p.*, b.name AS brand_name, c.name AS category_name, sc.name AS subcategory_name
         FROM products p
    LEFT JOIN brands b ON b.id = p.brand_id
    LEFT JOIN categories c ON c.id = p.category_id
    LEFT JOIN categories sc ON sc.id = p.subcategory_id
        WHERE p.id = ? AND p.status = 'published' AND p.deleted_at IS NULL`,
    )
    .get(hit.product.id) as Record<string, any> | undefined;
  if (!row) return {};
  // Similarity is intentionally absent:
  //   return { ...publicProduct(row, extra), similarity: hit.similarity }  ← never
  return publicProduct(row, extra);
}

function engineOf(result: EmbeddingResult, index: ReturnType<typeof getIndex>): DiscoveryEngine {
  // Report the engine that ACTUALLY produced the compared vectors, which is the
  // index's identity — not the embedder's configured identity. When an image
  // call falls back to the local colour grid, `result` still says
  // `gemini-embedding-2`; labelling an empty gemini-keyed index that way tells
  // the customer the AI compared their photo when nothing was compared at all.
  const remote = result.remote && index.provider === result.provider && index.model === result.model;
  return {
    provider: index.products.length > 0 ? index.provider : result.provider,
    model: index.products.length > 0 ? index.model : result.model,
    remote,
    note: result.note,
    indexed: index.products.length,
    published: Math.max(index.total, index.products.length),
    truncated: index.truncated,
  };
}

function publishedCount(): number {
  try {
    const r = getDb()
      .prepare("SELECT COUNT(*) c FROM products WHERE status='published' AND deleted_at IS NULL")
      .get() as { c: number };
    return r?.c || 0;
  } catch {
    return 0;
  }
}

/**
 * Shared tail: rank, hydrate, report. `excludeIds` powers "alternatives" —
 * the same product must never be offered as an alternative to itself.
 */
function finish(
  query: number[],
  engine: DiscoveryEngine,
  opts: {
    limit?: number; minSimilarity?: number; excludeIds?: number[]; mode: string;
    /** The index to rank against. Defaults to the text index; an image query
     *  MUST pass the image index, because the two are different spaces. */
    index?: IndexResult;
  },
): DiscoveryResponse {
  const index = opts.index ?? getIndex(engine.provider, engine.model);
  const hits = rank(query, index, {
    limit: opts.limit,
    minSimilarity: opts.minSimilarity,
    excludeIds: opts.excludeIds,
  });
  const products = hits.map((h) => toPublicMatch(h)).filter((p) => Object.keys(p).length > 0);
  logEvent({
    mode: opts.mode,
    provider: engine.provider,
    model: engine.model,
    status: engine.remote ? 'ok' : 'ok_local',
    candidates: index.products.length,
    results: products.length,
  });
  return {
    products,
    engine,
    coldStart: index.products.length === 0 && publishedCount() > 0 ? true : undefined,
  };
}

/** Text → products. Used by /discover and by the "describe it" tab. */
export async function discoverByText(
  text: string,
  opts: { limit?: number; minSimilarity?: number; mode?: string } = {},
): Promise<DiscoveryResponse> {
  const clean = (text || '').trim().slice(0, 800);
  if (clean.length < 2) {
    const cfg = providerConfig();
    return {
      products: [],
      engine: {
        provider: cfg.name, model: cfg.model, remote: cfg.name === 'gemini',
        note: 'Describe what you are looking for.', indexed: getIndex(cfg.name, cfg.model).products.length,
        published: publishedCount(), truncated: false,
      },
    };
  }
  const started = Date.now();
  const result = await embedText(clean);
  const index = getIndex(result.provider, result.model);
  const engine = engineOf(result, index);
  // finish() logs the event, including the real result count. Logging again
  // here would double-count and record `results: null`.
  void started;
  return finish(result.vector, engine, {
    limit: opts.limit, minSimilarity: opts.minSimilarity ?? 0.05, mode: opts.mode || 'text',
  });
}

/** Image bytes → products. The headline feature of the brief. */
/**
 * The image floor belongs to the EMBEDDER, not to this file.
 *
 * These two vector spaces have incompatible similarity distributions:
 *
 *   - The local 99-value colour grid scores ~0.999 for the same product
 *     re-encoded and ~0.70-0.76 between different products (measured on the
 *     bundled catalogue). A 0.9 floor separates those correctly.
 *   - Gemini Embedding 2 is natively multimodal and its cross-modal and
 *     image-image scores sit in a compressed 0.15-0.55 band: about 0.5 is a
 *     very strong match and below ~0.22 is little or no match.
 *
 * Applying one band's floor to the other's vectors is a silent empty result
 * set, not a stricter search: a 0.9 floor over Gemini vectors excludes every
 * product, so a fully built index answers "there is nothing close enough"
 * forever. (Observed on production 2026-12-09: 103/103 image coverage and
 * still zero matches.) The numbers are published best practice for these
 * models, and they are the reason this is a per-provider function rather than
 * a constant.
 */
const IMAGE_FLOOR_LOCAL = 0.9;
const IMAGE_FLOOR_GEMINI = 0.3;

export function imageFloor(provider: string): number {
  return provider === 'gemini' ? IMAGE_FLOOR_GEMINI : IMAGE_FLOOR_LOCAL;
}

export async function discoverByImage(
  bytes: Uint8Array,
  mime: string,
  opts: { limit?: number; minSimilarity?: number } = {},
): Promise<DiscoveryResponse> {
  const started = Date.now();
  const result = await embedImage(bytes, mime);
  // An uploaded photo is compared against PRODUCT IMAGES. Matching it against
  // the text index would compare two different vector spaces and produce a
  // number with no meaning — see vector-index.ts.
  // Keyed on the model that ACTUALLY produced this query vector (the embedder
  // reports it), so a fallback query looks up fallback vectors instead of an
  // empty index under the configured model.
  const imageIndex = getImageIndex(result.provider, result.model);
  const index: IndexResult = {
    products: imageIndex.products,
    truncated: false,
    total: imageIndex.total,
    provider: imageIndex.provider,
    model: imageIndex.model,
    builtAt: imageIndex.builtAt,
  };
  const engine = engineOf(result, index);
  void started;
  const out = finish(result.vector, engine, {
    limit: opts.limit,
    minSimilarity: opts.minSimilarity ?? imageFloor(result.provider),
    mode: 'image',
    index,
  });
  // The fallback reason is worth keeping even on a successful local result.
  if (result.error) {
    logEvent({ mode: 'image', provider: result.provider, model: result.model,
      status: 'degraded', failureReason: result.error.slice(0, 200) });
  }
  return out;
}

/**
 * PRODUCT → PRODUCT. "Alternatives" and "similar items" both call this; the
 * only difference is the caller's threshold and copy. The product's own row is
 * always excluded.
 */
export async function discoverSimilar(
  slug: string,
  opts: { limit?: number; minSimilarity?: number; mode?: string } = {},
): Promise<DiscoveryResponse> {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT p.*, b.name AS brand_name, c.name AS category_name, sc.name AS subcategory_name
         FROM products p
    LEFT JOIN brands b ON b.id = p.brand_id
    LEFT JOIN categories c ON c.id = p.category_id
    LEFT JOIN categories sc ON sc.id = p.subcategory_id
        WHERE p.slug = ? AND p.status='published' AND p.deleted_at IS NULL`,
    )
    .get(slug) as Record<string, any> | undefined;

  const cfg = providerConfig();
  if (!row) {
    return {
      products: [],
      engine: {
        provider: cfg.name, model: cfg.model, remote: cfg.name === 'gemini',
        note: 'Unknown product.', indexed: 0, published: publishedCount(), truncated: false,
      },
    };
  }

  const text = productText(row);
  const result = await embedText(text);
  const index = getIndex(result.provider, result.model);
  const engine = engineOf(result, index);
  // Threshold above the query floor: neighbours of a product should be
  // genuinely related, not merely the least-unrelated thing in the catalogue.
  return finish(result.vector, engine, {
    limit: opts.limit ?? 8,
    minSimilarity: opts.minSimilarity ?? 0.12,
    excludeIds: [Number(row.id)],
    mode: opts.mode || 'similar',
  });
}
