/**
 * GUARD — a degraded embedder must never present an empty index as an AI one.
 *
 * Observed in production on 2026-12-09 with a working Gemini key: a real
 * product photo returned "Nothing close enough / Compared 0 of 103 products ·
 * AI embeddings (gemini-embedding-2)" and told the customer the catalogue had
 * not been indexed, while the text index was fully indexed.
 *
 * Two defects combined to produce that:
 *
 *   1. The image backfill ran while Gemini was failing, so it stored LOCAL
 *      colour-grid vectors. The index is looked up keyed by the CONFIGURED
 *      model (`gemini-embedding-2`), so those rows could never be found:
 *      every query saw an empty image index.
 *   2. The response then labelled that empty image index with the configured
 *      model and `remote: true`, claiming AI embeddings that had not been used
 *      for the comparison at all.
 *
 * A missing index is honest. An empty index wearing an AI label is not.
 */
import fs from 'node:fs';
import path from 'node:path';

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');

/** Comments removed: the reasoning necessarily names the tokens asserted on. */
const code = (p: string) =>
  read(p).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const SEARCH = 'src/lib/discovery/search.ts';
const INDEX = 'src/lib/discovery/vector-index.ts';
const ROUTE = 'src/app/api/admin/discovery/route.ts';
const PROVIDER = 'src/lib/discovery/provider.ts';

describe('discovery degraded-mode honesty', () => {
  it('never labels the compared index with the configured model when the embedder fell back', () => {
    const src = code(SEARCH);
    // engineOf must take the index it will actually rank against, so the model
    // reported is the model that produced the vectors.
    expect(
      /function engineOf\(\s*result: EmbeddingResult,\s*index:/.test(src)
        ? ''
        : 'engineOf no longer receives the index that will actually be ranked against',
    ).toBe('');
    // The reported model must come from the index (the vectors), not from the
    // embedder's configured identity.
    const body = /function engineOf[\s\S]*?\n\}/.exec(src)?.[0] ?? '';
    expect(body.length > 0 ? '' : 'engineOf not found').toBe('');
    // The reported model must be derived from the index (the compared vectors),
    // not solely from the embedder's configured identity.
    const modelLine = /model:\s*([^\n]+)/.exec(body)?.[1] ?? '';
    expect(modelLine.length > 0 ? '' : 'engineOf no longer reports a model').toBe('');
    expect(
      /index\.model/.test(modelLine) ? '' : 'engineOf reports a model that may not be the one in the index',
    ).toBe('');
    // `remote` must be derived from the index as well as the embedder, so an
    // empty index can never still advertise "AI embeddings".
    const remoteLine = /(?:const\s+remote\s*=\s*|remote:\s*)([^\n]+)/.exec(body)?.[1] ?? '';
    expect(remoteLine.length > 0 ? '' : 'engineOf no longer computes remote').toBe('');
    expect(
      /index\./.test(remoteLine) ? '' : 'engineOf can claim remote AI while the compared index holds local vectors',
    ).toBe('');
  });

  it('the image search reports the index it ranked against, not the configured model', () => {
    const src = code(SEARCH);
    const fn = /export async function discoverByImage[\s\S]*?\n\}/.exec(src)?.[0] ?? '';
    expect(fn.length > 0 ? '' : 'discoverByImage not found').toBe('');
    expect(
      /engineOf\(result,\s*index\)/.test(fn) ? '' : 'discoverByImage does not pass its real image index to engineOf',
    ).toBe('');
  });

  it('the image backfill never stores vectors under a model that differs from their producer', () => {
    const src = code(INDEX);
    // cachePut must be keyed on r.provider/r.model — the producer identity.
    expect(
      /cachePut\('image',\s*row\.slug,\s*r\.provider,\s*r\.model,/.test(src)
        ? ''
        : 'image backfill writes vectors under a model other than the one that produced them',
    ).toBe('');
    // A fallback result must be visible to the operator, not silently cached as
    // if the configured model had produced it.
    expect(
      /degraded/.test(src) ? '' : 'the image backfill does not report that it ran on the fallback embedder',
    ).toBe('');
  });

  it('coverage separates "configured for" from "actually indexed" for images', () => {
    const src = code(ROUTE);
    // The operator must be able to see that the image index a photo compares
    // against is empty even when a key is configured.
    expect(
      /imagesIndexed/.test(src) ? '' : 'coverage no longer reports the image index size',
    ).toBe('');
    expect(
      /imageIndex\.total > 0/.test(src) || /imagesMissing/.test(src)
        ? ''
        : 'coverage cannot distinguish an unbuilt image index from a complete one',
    ).toBe('');
  });
});

describe('image index is keyed by the image embedder, not the text one', () => {
  /**
   * The root cause of "Compared 0 of 103": text and image share a provider but
   * not a model. Local text uses `local-hash-256`, local image uses
   * `local-colour-grid-99`. Reading the image index with the TEXT config looks
   * up a model no image vector was ever stored under, so a fully populated
   * image index reads as empty — and the customer is told the catalogue has no
   * image index at all.
   */
  it('exposes a separate image provider config', () => {
    const src = code(PROVIDER);
    expect(
      /export function imageProviderConfig\(/.test(src) ? '' : 'there is no imageProviderConfig(); image and text models cannot be distinguished',
    ).toBe('');
    const fn = /export function imageProviderConfig\([\s\S]*?\n\}/.exec(src)?.[0] ?? '';
    expect(
      /GEMINI_IMAGE_MODEL/.test(fn) ? '' : 'the image config does not use the image-specific model',
    ).toBe('');
  });

  it('the admin panel reads and backfills the image index with the image model', () => {
    const src = code(ROUTE);
    /**
     * The rule is "image counts and image writes are keyed on the IMAGE model",
     * not "the route calls getImageIndex()". That specific call was removed when
     * the status route stopped BUILDING the index to count it (a 60,000-vector
     * build inside a GET is what killed the process — see memory-bounds.guard).
     * The rule still has to hold, so it is asserted in its current form: the image
     * count is filtered by `imageCfg.model`, and the text config is never used for
     * anything image-shaped.
     */
    expect(
      /r\.kind === 'image' && r\.model === imageCfg\.model/.test(src)
        ? ''
        : 'the admin panel counts the image index with a non-image model (it will always read empty)',
    ).toBe('');
    expect(
      /backfillImageIndex\(imageCfg\.name,\s*imageCfg\.model,/.test(src)
        ? ''
        : 'the image backfill is keyed on a non-image config, so written vectors are unreachable',
    ).toBe('');
    // The text config must not be used for either image operation.
    expect(
      /getImageIndex\(cfg\.name/.test(src) || /backfillImageIndex\(cfg\.name/.test(src)
        ? 'the image index is still keyed on the text config'
        : '',
    ).toBe('');
  });
});

describe('image similarity floor belongs to the embedder', () => {
  /**
   * Observed in production 2026-12-09: image index at 103/103 (real Gemini
   * vectors, 206 cache rows = 103 text + 103 image) and /discover still
   * returned "nothing close enough" for every photo, because the floor was
   * 0.9 — above Gemini's entire useful range.
   *
   * These two spaces are not comparable:
   *   local colour grid - same product re-encoded ~0.999, different ~0.70-0.76
   *   Gemini Embedding 2 - multimodal band ~0.15-0.55, ~0.5 is a strong match
   */
  it('does not apply the local colour-grid floor to Gemini vectors', () => {
    const src = code(SEARCH);
    const fn = /export function imageFloor\([\s\S]*?\n\}/.exec(src)?.[0] ?? '';
    expect(fn.length > 0 ? '' : 'there is no per-provider image floor; one band is applied to both spaces').toBe('');
    expect(/gemini/.test(fn) ? '' : 'imageFloor does not distinguish Gemini').toBe('');
  });

  it('the Gemini floor sits inside its real relevance band, not above it', () => {
    const src = code(SEARCH);
    const value = Number(/IMAGE_FLOOR_GEMINI\s*=\s*([0-9.]+)/.exec(src)?.[1]);
    expect(Number.isFinite(value) ? '' : 'IMAGE_FLOOR_GEMINI is not a literal number').toBe('');
    // Published guidance: ~0.5 very strong, < ~0.22 little/no match.
    // A floor at or above 0.55 excludes even the strongest real match.
    expect(value <= 0.55 ? '' : `Gemini floor ${value} is above its useful 0.15-0.55 band`).toBe('');
    expect(value >= 0.22 ? '' : `Gemini floor ${value} would admit "little/no match" noise`).toBe('');
  });

  it('the local floor is ZERO — the measured true-pair band is not reachable with a gate', () => {
    const src = code(SEARCH);
    const value = Number(/IMAGE_FLOOR_LOCAL\s*=\s*([0-9.]+)/.exec(src)?.[1]);
    // Measured on the bundled catalogue (straight-on AND 10-degree-rolled
    // phone-style photos): true pairs score 0.650-0.900, false pairs overlap them
    // (median 0.81, p95 0.88). Any gate at or above the true-pair band returns an
    // empty list for a phone photo of a catalogue product — the exact failure this
    // fix exists to close. The local path therefore ranks without a gate and shows
    // the honest note; it is not a filter, it is a ranking.
    expect(value === 0 ? '' : `local floor ${value} gates real matches out`).toBe('');
  });

  it('discoverByImage uses the per-provider floor rather than a hardcoded constant', () => {
    const src = code(SEARCH);
    const fn = /export async function discoverByImage[\s\S]*?\n\}/.exec(src)?.[0] ?? '';
    expect(
      /minSimilarity:\s*opts\.minSimilarity \?\? imageFloor\(result\.provider\)/.test(fn)
        ? ''
        : 'discoverByImage does not derive its floor from the embedder that produced the vector',
    ).toBe('');
    expect(/minSimilarity:\s*opts\.minSimilarity \?\? 0\.9/.test(fn) ? 'the hardcoded 0.9 floor is back' : '').toBe('');
  });
});
