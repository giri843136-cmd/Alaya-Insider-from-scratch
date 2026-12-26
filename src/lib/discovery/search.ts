import {photoResolver} from '../supplier-photo-lookup';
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
import {getJob} from '../bulk-jobs';

import { publicProduct } from '../public-product';
import {
  embedText, embedImage, LOCAL_IMAGE_MODEL, localImageResult, providerConfig, logEvent, type EmbeddingResult,
} from './provider';
import { getIndex, getImageIndex, rank, productText, DEFAULT_MIN_SIMILARITY, type RankedHit, type IndexResult } from './vector-index';
import { lexicalSearch, lexicalSimilar, lexicalNeighboursOfNames, ftsAvailable, type LexicalHit } from './lexical';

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
  error?: string;
  /**
   * Set when the photo cannot be compared at all — structural refusal, not a
   * ranking failure. The UI says exactly that instead of inventing matches.
   */
  refusedReason?: string;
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
  if(row.primary_image)row.primary_image=photoResolver(getDb())({slug:row.slug,primary_image:row.primary_image,gallery_images:row.gallery_images});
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
 * A lexical hit is shaped exactly like a vector hit, so hydration, honesty
 * checks and the public allow-list are shared rather than duplicated.
 *
 * The `similarity` field carried here is the BM25 score. It never leaves this
 * module: `toPublicMatch` strips it deliberately (see the header), and it is
 * only used to keep the ordering that SQLite already computed.
 */
function asRanked(hits: LexicalHit[], name: string): RankedHit[] {
  return hits.map((h) => ({ product: { id: h.id, slug: '', name, vector: new Float32Array(0) }, similarity: h.score }));
}

/**
 * Should this call use the lexical ranker?
 *
 * TRUE when the configured provider is the local hash fallback: a real
 * embedding model compares meaning, and nothing here is a substitute for that.
 * FALSE only for a genuinely remote provider whose vectors exist — in which
 * case the embedding path keeps its own (very good) behaviour.
 *
 * The live site has no key, so in practice every visitor takes the lexical
 * path. That is the honest outcome: BM25 over 56,954 products, measured at 8/8
 * same-subcategory neighbours, beats a hashed vector over 262 of them.
 */
function prefersLexical(result: EmbeddingResult): boolean {
  if (result.remote) return false;
  return ftsAvailable();
}

/**
 * Build the response for a lexical ranking.
 *
 * The engine block is deliberately blunt: `model: 'bm25-fts5'` and a note that
 * says the match is on words. A visitor comparing a photo of a mug against a
 * list of mugs is entitled to know whether a model looked at the picture, and
 * `remote: false` plus that note is the honest answer when it did not.
 *
 * `indexed` counts the rows the ranker actually searched — the published
 * catalogue — rather than the size of a cached sample. `published` and
 * `indexed` agreeing is the property that was false before this change (262 vs
 * 56,954) and is asserted in the guard tests.
 */
function lexicalResponse(
  hits: LexicalHit[],
  result: Pick<EmbeddingResult,'note'>,
  mode: string,
  opts: { limit?: number; excludeIds?: string[] },
): DiscoveryResponse {
  const published = publishedCount();
  const excluded = new Set(opts.excludeIds || []);
  const products = asRanked(hits, '')
    .filter((h) => !excluded.has(h.product.id))
    .map((h) => toPublicMatch(h))
    .filter((p) => Object.keys(p).length > 0);
  logEvent({
    mode,
    provider: 'sqlite',
    model: 'bm25-fts5',
    status: 'ok_local',
    candidates: published,
    results: products.length,
  });
  return {
    products,
    engine: {
      provider: 'sqlite',
      model: 'bm25-fts5',
      remote: false,
      note: result.note.includes('Gemini')
        ? 'Matched on the words in each product listing — no image understanding'
        : 'Matched on product words and categories',
      indexed: published,
      published,
      truncated: false,
    },
    ...(published > 0 && products.length === 0 ? { coldStart: false } : {}),
  };
}

/**
 * Shared tail: rank, hydrate, report. `excludeIds` powers "alternatives" —
 * the same product must never be offered as an alternative to itself.
 */
const matchingPhoto='Matched the catalogue photo descriptor.';

function finish(
  query: number[],
  engine: DiscoveryEngine,
  opts: {
    limit?: number; minSimilarity?: number; excludeIds?: string[]; mode: string;
    /** The index to rank against. Defaults to the text index; an image query
     *  MUST pass the image index, because the two are different spaces. */
    index?: IndexResult;
    words?: LexicalHit[];
  },
): DiscoveryResponse {
  const index = opts.index ?? getIndex(engine.provider, engine.model);
  const hits = rank(query, index, {
    limit: opts.limit,
    minSimilarity: opts.minSimilarity,
    excludeIds: opts.excludeIds,
  });
  // Merge ranks, never the incompatible BM25 and cosine scores. The
  // strongest keyword result stays reachable even before its first embedding.
  let ranked=hits;
  // Identical local vectors can be shared by colour/size variants. Keep all
  // ties but do not fill the remaining slots with unrelated weak neighbours.
  if(opts.mode==='image'&&engine.provider==='local'&&engine.model===LOCAL_IMAGE_MODEL&&
     query.length===63&&hits[0]?.similarity>=.999999){
    ranked=hits.filter(h=>h.similarity>=.999999);
    engine={...engine,note:matchingPhoto};
  }
  if(opts.words?.length){
    const words=asRanked(opts.words,'');
    const unique=new Map<string,RankedHit>();
    for(let i=0;i<Math.max(words.length,hits.length);i++){
      for(const h of [words[i],hits[i]]){
        if(h&&!unique.has(h.product.id))unique.set(h.product.id,h);
      }
    }
    ranked=Array.from(unique.values()).slice(0,opts.limit??12);
    engine={...engine,note:'Combined catalogue keyword matches with available AI matches.'};
  }
  const products = ranked.map((h) => toPublicMatch(h)).filter((p) => Object.keys(p).length > 0);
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
    coldStart: products.length === 0 && index.products.length === 0 && publishedCount() > 0 ? true : undefined,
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
  if(ftsAvailable() && Number(getJob('text-index').state.resumeAfter)>Date.now()){
    return lexicalResponse(lexicalSearch(clean,opts.limit??12),{note:''},opts.mode||'text',opts);
  }
  const result = await embedText(clean);
  if (prefersLexical(result)) {
    return lexicalResponse(lexicalSearch(clean, opts.limit ?? 12), result, 'text', opts);
  }
  const index = getIndex(result.provider, result.model);
  const engine = engineOf(result, index);
  // finish() logs the event, including the real result count. Logging again
  // here would double-count and record `results: null`.
  const words=(index.skipped||index.truncated||!index.products.length)&&ftsAvailable()
    ? lexicalSearch(clean,opts.limit??12) : undefined;
  if(words && !index.products.length)return lexicalResponse(words,result,opts.mode||'text',opts);
  return finish(result.vector, engine, {
    index,words,
    limit: opts.limit, minSimilarity: opts.minSimilarity ?? DEFAULT_MIN_SIMILARITY, mode: opts.mode || 'text',
  });
}

/** Image bytes → products. The headline feature of the brief. */
/**
 * The image floor belongs to the EMBEDDER, not to this file.
 *
 * These two vector spaces have incompatible similarity distributions:
 *
 *   - Gemini Embedding 2 is natively multimodal and its image-image scores sit
 *     in a compressed 0.15-0.55 band: about 0.5 is a very strong match and below
 *     ~0.22 is little or no match. A 0.9 floor over Gemini vectors excludes every
 *     product, so a fully built index answers "there is nothing close enough"
 *     forever (observed on production 2026-12-09). Its own floor, in that band,
 *     is 0.3 — never above 0.55, and never below 0.22.
 *
 *   - The LOCAL 63-value subject descriptor is a shape-and-colour descriptor,
 *     not a semantic one. Measured on the bundled catalogue photographs (10
 *     products, with and without a 10-degree roll):
 *
 *       straight-on, same object        : 0.695-0.997 (median ~0.997)
 *       straight-on, different object    : median 0.82, p95 0.93
 *       rolled photo, same object        : 0.650-0.900 (median ~0.83)
 *       rolled photo, different object   : median 0.811, p95 0.880, max 0.913
 *
 *     The true-pair and false-pair distributions OVERLAP. No threshold separates
 *     them — a 0.9 floor that was right for identical-image re-encodes (the only
 *     ground truth this file used to measure on) silently returns NOTHING for a
 *     real phone photo of a catalogue product. That is the "photo search never
 *     finds anything" failure this file was born to fix.
 *
 *     So the local path does NOT gate on a number. It ranks by cosine and returns
 *     the best candidates — a roughly ordered list of the closest things in the
 *     catalogue — and the UI says plainly that the ranking is a shape-and-colour
 *     comparison, not meaning. Gemini keeps its own ranked floor (see above).
 */
const IMAGE_FLOOR_LOCAL = 0;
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
  let result = await embedImage(bytes, mime);
  /**
   * HONEST REFUSAL — a photo with no separable subject cannot be compared
   * meaningfully.
   *
   * The local descriptor falls back to the whole-frame grid when it cannot find
   * a subject (flat fields, photos without a clear background, undecodable
   * input) — a coarse, weak vector that is no less than a confident wrong match.
   * Ranking that against the catalogue is worse than saying nothing: it invents
   * a "match" from a signal that carries no information. Refuse honestly instead —
   * an empty list with the reason in the note.
   */
  if (result.provider === 'local' && result.subjectSegmented !== true) {
    logEvent({
      mode: 'image', provider: result.provider, model: result.model,
      status: 'unusable_image', failureReason: 'no separable subject',
    });
    return {
      products: [],
      engine: {
        provider: result.provider,
        model: result.model,
        remote: false,
        note: 'That photo does not show a clear subject — try a clearer photo, a different angle, or describe the item instead.',
        indexed: 0,
        published: publishedCount(),
        truncated: false,
      },
      refusedReason: 'no separable subject',
    };
  }
  // An uploaded photo is compared against PRODUCT IMAGES. Matching it against
  // the text index would compare two different vector spaces and produce a
  // number with no meaning — see vector-index.ts.
  // Keyed on the model that ACTUALLY produced this query vector (the embedder
  // reports it), so a fallback query looks up fallback vectors instead of an
  // empty index under the configured model.
  let imageIndex = getImageIndex(result.provider, result.model);
  // Auto-indexing is local and free. Avoid dropping newer imports when the
  // configured cloud index is smaller. Never compare unlike descriptor spaces.
  if(result.remote){
    const local=getImageIndex('local',LOCAL_IMAGE_MODEL);
    if(local.products.length>imageIndex.products.length){
      const measured=await localImageResult(bytes);
      if(measured.subjectSegmented){
        result={...result,...measured,dim:measured.vector.length,provider:'local',model:LOCAL_IMAGE_MODEL,
          remote:false,note:'Compared with the broader local photo index.'};
        imageIndex=local;
      }
    }
  }
  const index: IndexResult = {
    products: imageIndex.products,
    skipped: imageIndex.skipped,
    truncated: false,
    total: imageIndex.total,
    provider: imageIndex.provider,
    model: imageIndex.model,
    builtAt: imageIndex.builtAt,
  };
  /**
   * HONEST REFUSAL — the illustrated catalogue is not empty, but it cannot be
   * compared.
   *
   * The query fell back to the local descriptor (the configured provider
   * refused), so it is looking up the local index. The catalogue holds image
   * vectors only under a different model — e.g. every illustrated product is
   * indexed with the AI model, and the AI service is refusing requests right
   * now. Those vectors are real, they are not usable for this query (a local
   * descriptor and a Gemini embedding are different vector spaces; comparing
   * them produces numbers with no meaning), and the honest answer is NOT to
   * invent matches — it is to say exactly that, with the models named, so the
   * visitor is not told "nothing close enough" or handed a cold-start notice
   * for a catalogue that is in fact indexed.
   */
  const mismatchRows = (() => {
    // Rows with an image vector under ANY provider/model the query cannot read.
    // Counted from the cache directly: the LEFT-JOIN in getImageIndex only joins
    // the queried model, so its stale count would read zero here and the
    // refusal would never fire.
    try {
      const row = getDb()
        .prepare(
          "SELECT COUNT(DISTINCT subject) AS n FROM discovery_cache WHERE kind = 'image' AND (provider != ? OR model != ?)",
        )
        .get(result.provider, result.model) as { n: number } | undefined;
      return Number(row?.n ?? 0);
    } catch {
      return 0;
    }
  })();
  if (imageIndex.products.length === 0 && mismatchRows > 0 && publishedCount() > 0) {
    logEvent({
      mode: 'image', provider: result.provider, model: result.model,
      status: 'unusable_index',
      failureReason: `index under different model(s): ${mismatchRows} rows not readable by this query`,
    });
    return {
      products: [],
      engine: {
        provider: result.provider,
        model: result.model,
        remote: false,
        note: `Photo search cannot compare this photo right now — the photographs on this server are indexed under a different model than this query, so there is no index to search. Try the description search instead, or come back later.`,
        indexed: 0,
        published: publishedCount(),
        truncated: false,
      },
      refusedReason: 'index_model_mismatch',
    };
  }
  const engine = engineOf(result, index);
  void started;
  const out = finish(result.vector, engine, {
    limit: opts.limit,
    minSimilarity: opts.minSimilarity ?? imageFloor(result.provider),
    mode: 'image',
    index,
  });
  /**
   * A photo on its own can only ever find the products whose photo was indexed,
   * and on this host that set is small (the supplier CDN cannot be crawled from
   * the server — see /api/admin/image-fetch-probe). So the visual matches are
   * widened with the products that share their words: the photo says "this is
   * what it looks like", the catalogue text says "here is the shelf it belongs
   * on". Nothing is invented — every extra row came from the same BM25 index
   * that answers text search, and the list is still bounded by `limit`.
   *
   * WIDENING WHEN THE VISUAL LIST IS LOW IS THE POINT OF THIS PATH NOW.
   * The descriptor is a coarse shape-and-colour comparison: measured on rolled
   * phone-style photos, true pairs and false pairs OVERLAP, so a hard floor would
   * silently return an empty list for a catalogue product the visitor just
   * uploaded a photo of. The visual matches are now the ANCHOR of the list, not
   * a pass/fail gate; they are widened whenever the visual set is thin, which is
   * the honest answer to "is anything close enough?" — the closest things in the
   * catalogue, stated as exactly that.
   */
  if (out.engine.note!==matchingPhoto && prefersLexical(result) && out.products.length && (opts.limit ?? 12) > out.products.length) {
    const names = out.products
      .map((p) => String((p as Record<string, unknown>).name || ''))
      .filter(Boolean)
      .slice(0, 3);
    const seen = new Set(out.products.map((p) => String((p as Record<string, unknown>).slug || '')));
    const extra = lexicalNeighboursOfNames(names, (opts.limit ?? 12) * 2)
      .map((h) => toPublicMatch({ product: { id: h.id, slug: '', name: '', vector: new Float32Array(0) }, similarity: h.score }))
      .filter((p) => Object.keys(p).length > 0 && !seen.has(String(p.slug || '')));
    for (const p of extra) {
      if (out.products.length >= (opts.limit ?? 12)) break;
      out.products.push(p);
    }
  }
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

  const related=()=>lexicalSimilar(row as { id:string },opts.limit??8);
  if(ftsAvailable() && Number(getJob('text-index').state.resumeAfter)>Date.now()){
    return lexicalResponse(related(),{note:''},opts.mode||'similar',opts);
  }
  const text = productText(row);
  const result = await embedText(text);
  if (prefersLexical(result)) {
    /**
     * SIMILAR MEANS SIMILAR (audit 2026-12-09). Measured before this change:
     * a white ceramic vase's neighbours were window curtains, a cushion cover,
     * a Red Tape sweatshirt and an Autumnlane co-ord set. Measured after, over
     * the whole catalogue: 8/8 in the same subcategory for 9 of 10 sampled
     * seeds. The seed row is excluded, so a product is never its own
     * alternative.
     */
    return lexicalResponse(lexicalSimilar(row as { id: string }, opts.limit ?? 8), result, opts.mode || 'similar', opts);
  }
  const index = getIndex(result.provider, result.model);
  const engine = engineOf(result, index);
  const words=(index.skipped||index.truncated||!index.products.length)&&ftsAvailable()?related():undefined;
  if(words && !index.products.length)return lexicalResponse(words,result,opts.mode||'similar',opts);
  // Threshold above the query floor: neighbours of a product should be
  // genuinely related, not merely the least-unrelated thing in the catalogue.
  return finish(result.vector, engine, {
    index,words,limit: opts.limit ?? 8,
    minSimilarity: opts.minSimilarity ?? DEFAULT_MIN_SIMILARITY,
    excludeIds: [String(row.id)],
    mode: opts.mode || 'similar',
  });
}
