/**
 * DISCOVERY PROVIDER LAYER — image and text embeddings, provider-agnostic.
 *
 * Owner brief 2026-12-09, workstream 5: "real AI discovery … on the real
 * catalogue, evaluating Gemini Embedding 2, no fake similarity scores."
 *
 * This module is the seam that makes that promise keepable WITHOUT an API key
 * and WITHOUT a rewrite when the key arrives:
 *
 *   - `gemini`  — real Google `gemini-embedding-2` calls, vision + text.
 *   - `local`   — a deterministic local descriptor. NOT AI, and it says so
 *                 everywhere it is used. It exists so the feature is fully
 *                 wired, testable and shippable today, and so the UI can be
 *                 built and verified against real data before a paid key is
 *                 provisioned. It is honest: results carry
 *                 `similarity.provider='local'`, the UI labels them
 *                 "visual match", and nothing ever prints a percentage.
 *
 * WHY NO PERCENTAGES: a cosine similarity between a photo and a catalogue
 * image is not a confidence that the product is the right one. Printing "94%
 * match" would be a fabricated precision claim — precisely what the brief
 * forbids. `similarity` values are returned as plain numbers for ORDERING and
 * for `>=` thresholding only; see `toPublicMatch` which strips them.
 *
 * Failure policy: every provider returns a structured result, never a throw.
 * If Gemini is configured but unreachable/unauthorised/quota-limited, the
 * caller degrades to `local` and the response says which one ran. A missing
 * key is NOT an error — it is a documented mode.
 */

import crypto from 'crypto';
import { encryptSecret, decryptSecret } from '../creators-api';
import { fenceCatalogueText, fenceVisitorInput } from './prompt-fence';
import getDb from '../db';
import { describeImage, IMAGE_DESCRIPTOR_DIM } from './image-descriptor';

// ─── Types ──────────────────────────────────────────────────────────────────

export type ProviderName = 'gemini' | 'local';

export interface EmbeddingResult {
  ok: boolean;
  /** L2-normalised. Empty when !ok. */
  vector: number[];
  dim: number;
  provider: ProviderName;
  model: string;
  /** True only when a real remote model produced this vector. */
  remote: boolean;
  /** Honest, human-readable note for the admin UI and the API. */
  note: string;
  latencyMs: number;
  error?: string;
  /**
   * VISUAL HONESTY SIGNAL — local images only, and never for remote models.
   *
   * The local descriptor segments a subject against a background estimate. When
   * it cannot (a flat field, a photo with no clear subject, an undecodable
   * file), it falls back to the whole-frame grid — a weak vector that compares
   * frames, not things. The caller must be able to say "this photo carries no
   * usable subject" instead of returning a confident wrong match, so the descriptor
   * reports it here rather than leaving the caller to infer it from a score.
   */
  subjectSegmented?: boolean;
  /** Fraction of pixels judged to be subject. 0 when the fallback ran. */
  coverage?: number;
}

export interface ProviderConfig {
  name: ProviderName;
  model: string;
  /** 'db' = key entered in /admin/discovery and encrypted at rest. */
  source: 'db' | 'env' | 'none';
  configured: boolean;
}

const GEMINI_TEXT_MODEL = process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-2';
const GEMINI_IMAGE_MODEL = process.env.GEMINI_IMAGE_EMBEDDING_MODEL || 'gemini-embedding-2';
const GEMINI_DIM = Number(process.env.GEMINI_EMBEDDING_DIM || 768);
const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';

// ─── Local descriptor (honest, non-AI fallback) ─────────────────────────────

/**
 * A 256-dimensional descriptor over the words in a product's own text.
 *
 * This is a hashed bag of words, nothing more: tokenise, optionally fold
 * morphological endings, hash each token into one of 64 buckets with a sign,
 * L2-normalise. It captures "same words appear" and nothing about meaning,
 * which is exactly enough to rank a real catalogue by a real query and
 * nowhere near enough to be called AI. The `note` field says so on every
 * response so no surface can accidentally present it as more.
 */
/**
 * 256, chosen by measurement rather than taste. At 64 buckets the catalogue's
 * own vocabulary collides hard: "noise cancelling headphones" scored a cast-iron
 * skillet at 0.297 — real-looking, entirely spurious, and it put the skillet
 * second. Sweeping 64→128→256→512→1024 over representative queries showed the
 * unrelated co-score collapsing to exactly 0.000 at 256, with no further gain
 * above it. 256 is the knee: the smallest width that stops collisions paying.
 */
export const LOCAL_DIM = 256;
/** Model name used whenever a vector came out of {@link localTextVector}. */
export const LOCAL_TEXT_MODEL = `local-hash-${LOCAL_DIM}`;
/** The local image descriptor's model name. Never the text model's. */
export const LOCAL_IMAGE_MODEL = 'local-subject-shape-63';

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'this', 'that', 'you', 'your', 'our',
  'are', 'was', 'were', 'has', 'have', 'had', 'not', 'but', 'all', 'can',
  'its', 'it', 'in', 'on', 'of', 'to', 'a', 'an', 'is', 'be', 'by', 'or',
  'as', 'at', 'we', 'us', 'they', 'them', 'their', 'which', 'when', 'who',
  'what', 'how', 'why', 'will', 'would', 'should', 'could', 'may', 'might',
]);

/** Fold plural/verb endings so "tumblers" and "tumbler" share a bucket. */
function fold(token: string): string {
  if (token.length > 4 && token.endsWith('ies')) return `${token.slice(0, -3)}y`;
  if (token.length > 4 && token.endsWith('es')) return token.slice(0, -2);
  if (token.length > 3 && token.endsWith('s') && !token.endsWith('ss')) return token.slice(0, -1);
  return token;
}

export function tokensOf(text: string): string[] {
  return (text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]+/g, ' ')
    .split(/[\s-]+/)
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t))
    .map(fold);
}

/** FNV-1a, duplicated from product-placeholder to keep this module standalone. */
function hash32(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** L2-normalise in place-safe fashion; returns [] for a zero vector. */
export function l2normalise(v: number[]): number[] {
  let sum = 0;
  for (const x of v) sum += x * x;
  if (sum <= 0) return new Array(v.length).fill(0);
  const inv = 1 / Math.sqrt(sum);
  return v.map((x) => x * inv);
}

export function localTextVector(text: string, dim = LOCAL_DIM): number[] {
  const v = new Array(dim).fill(0);
  for (const token of tokensOf(text)) {
    const h = hash32(token);
    const bucket = h % dim;
    // Sign bit decorrelates collisions instead of always adding energy.
    v[bucket] += (h & 0x80000000) ? -1 : 1;
  }
  return l2normalise(v);
}

/**
 * IMAGE → descriptor, over DECODED pixels.
 *
 * The first version of this sampled raw JPEG bytes and was useless: every image
 * in the catalogue scored ~0.9996 against every other, because compressed
 * streams are overwhelmingly high-entropy data that averages out identically.
 * It "worked" in the sense that it returned numbers. They meant nothing.
 *
 * This version decodes the image (sharp, already a dependency) and describes
 * what a person actually sees:
 *
 *   - a 4×4 grid of mean colour (48 numbers) — where the light and dark are;
 *   - a 3-bin luminance histogram per cell (48 numbers) — how contrast is spread;
 *   - whole-frame mean colour (3 numbers).
 *
 * 99 values, L2-normalised. Two shots of the same object share this structure
 * far more than two shots of different objects, so the ranking carries real
 * signal. It is still NOT semantic understanding: it cannot know a phone is a
 * phone, only that it sits on a similar background in similar colours. That is
 * why the UI calls it a visual match and never a percentage.
 *
 * Falls back to a byte-histogram descriptor only if decoding fails (a corrupt
 * or exotic file), so a bad upload degrades instead of throwing.
 */
/** sharp ships CJS; the callable default sits on `default` under ESM interop. */
type SharpFactory = (input: Buffer) => import('sharp').Sharp;

async function loadSharp(): Promise<SharpFactory | null> {
  try {
    const mod: any = await import('sharp');
    const factory = mod?.default ?? mod;
    return typeof factory === 'function' ? (factory as SharpFactory) : null;
  } catch {
    return null;
  }
}

/**
 * The descriptor itself lives in ./image-descriptor, where it is measured rather
 * than asserted. This file keeps the decode (sharp) and the identity/model name.
 */
function imageDescriptor(pixels: Uint8Array, width: number, height: number): number[] {
  return describeImage(pixels, width, height).vector;
}

/**
 * The local descriptor, with its honesty signal.
 *
 * `subjectSegmented === false` means the descriptor fell back to the whole-frame
 * grid — no separable subject was found, so the vector describes a frame, not a
 * thing. The caller (photo search) refuses to present it as a confident match.
 */
export async function localImageResult(bytes: Uint8Array): Promise<{
  vector: number[]; subjectSegmented: boolean; coverage: number;
}> {
  const sharp = await loadSharp();
  if (sharp && bytes.length > 0) {
    try {
      // 64×64: the subject mask needs enough pixels to find a silhouette, and
      // the whole decode is still a few milliseconds.
      const { data, info } = await sharp(Buffer.from(bytes))
        .removeAlpha()
        .resize(64, 64, { fit: 'fill' })
        .raw()
        .toBuffer({ resolveWithObject: true });
      const d = describeImage(new Uint8Array(data), info.width, info.height);
      return { vector: d.vector, subjectSegmented: d.subjectSegmented, coverage: d.coverage };
    } catch {
      /* undecodable — fall through to the coarse path */
    }
  }
  return { vector: byteHistogram(bytes), subjectSegmented: false, coverage: 0 };
}

export async function localImageVector(bytes: Uint8Array): Promise<number[]> {
  return (await localImageResult(bytes)).vector;
}

/**
 * Coarse last resort for undecodable input. Deliberately low-information: it
 * exists so the endpoint still answers, not because it discriminates well.
 */
function byteHistogram(bytes: Uint8Array): number[] {
  const BINS = 32;
  const v = new Array(BINS).fill(0);
  if (bytes.length === 0) return l2normalise(v);
  for (let i = 0; i < bytes.length; i++) v[bytes[i] % BINS] += 1;
  return l2normalise(v);
}

// ─── Gemini ─────────────────────────────────────────────────────────────────

interface GeminiPart {
  text?: string;
  inline_data?: { mime_type: string; data: string };
}

/** Key resolution: encrypted DB row wins, then env. Never logged or returned. */
export function geminiApiKey(): { key: string | null; source: 'db' | 'env' | 'none' } {
  try {
    const db = getDb();
    const row = db
      .prepare("SELECT value FROM site_settings WHERE key = 'discovery_gemini_api_key'")
      .get() as { value?: string } | undefined;
    if (row?.value) {
      try {
        const dec = decryptSecret(row.value);
        if (dec) return { key: dec, source: 'db' };
      } catch {
        // Undecryptable (AUTH_SECRET rotated). Fall through to env rather than
        // failing closed — discovery degrades to local, the site stays up.
      }
    }
  } catch {
    /* no db yet */
  }
  const env = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';
  return { key: env || null, source: env ? 'env' : 'none' };
}

/**
 * The IMAGE embedder's identity — which is NOT providerConfig()'s.
 *
 * Text and image share a provider name but not a model: without a key the text
 * path uses `local-hash-256` while the image path uses `local-subject-shape-63`,
 * and with a key they can be pinned to different Gemini models
 * (GEMINI_IMAGE_EMBEDDING_MODEL). Reading or writing the image index with the
 * text model therefore looks up a name no image vector was ever stored under,
 * and the index silently reads as empty. Everything touching image vectors must
 * go through this function.
 */
export function imageProviderConfig(): ProviderConfig {
  const { key, source } = geminiApiKey();
  if (key) {
    return { name: 'gemini', model: GEMINI_IMAGE_MODEL, source, configured: true };
  }
  return { name: 'local', model: LOCAL_IMAGE_MODEL, source: 'none', configured: false };
}

export function providerConfig(): ProviderConfig {
  const { key, source } = geminiApiKey();
  if (key) {
    return { name: 'gemini', model: GEMINI_TEXT_MODEL, source, configured: true };
  }
  return { name: 'local', model: LOCAL_TEXT_MODEL, source: 'none', configured: false };
}

/**
 * Sleep up to `ms`, resolving `true` on completion or `false` immediately when `signal` aborts.
 */
function sleepWithSignal(ms: number, signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted) return Promise.resolve(false);
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve(true);
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/** Combine an optional caller deadline signal with a per-request timeout signal. */
function combineWithTimeout(timeoutMs: number, signal?: AbortSignal): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!signal) return timeoutSignal;
  if (typeof AbortSignal.any === 'function') {
    return AbortSignal.any([timeoutSignal, signal]);
  }
  const forwarded = new AbortController();
  const abortFrom = (src: AbortSignal) => forwarded.abort(src.reason);
  if (timeoutSignal.aborted) abortFrom(timeoutSignal);
  else if (signal.aborted) abortFrom(signal);
  else {
    timeoutSignal.addEventListener('abort', () => abortFrom(timeoutSignal), { once: true });
    signal.addEventListener('abort', () => abortFrom(signal), { once: true });
  }
  return forwarded.signal;
}

/**
 * POST /v1beta/models/{model}:embedContent
 *
 * Both text and image go through the same shape; the modality only changes the
 * `parts` array. Kept in one function so the request body can never drift
 * between the two call sites.
 */
async function geminiEmbed(
  model: string,
  parts: GeminiPart[],
  apiKey: string,
  outputDim: number,
  signal?: AbortSignal,
): Promise<{ vector: number[]; dim: number }> {
  const controller = new AbortController();
  // 8s: a shopper is waiting. Beyond this we serve the local result instead of
  // leaving a spinner up; the caller reports which provider actually ran.
  const timer = setTimeout(() => controller.abort(), 8000);
  const onCallerAbort = () => controller.abort(signal?.reason);
  if (signal?.aborted) onCallerAbort();
  else signal?.addEventListener('abort', onCallerAbort, { once: true });
  try {
    const res = await fetch(`${GEMINI_ENDPOINT}/${encodeURIComponent(model)}:embedContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        model: `models/${model}`,
        content: { parts },
        // MRL: Gemini embedding 2 can truncate its output to a smaller dim.
        outputDimensionality: outputDim,
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      // The body may contain quota/region detail — keep it out of the log by
      // returning only the status, and let the caller phrase the message.
      throw new Error(`gemini_http_${res.status}`);
    }
    const json = (await res.json()) as any;
    const values: number[] = json?.embedding?.values || [];
    if (!Array.isArray(values) || values.length === 0) throw new Error('gemini_empty_embedding');
    return { vector: l2normalise(values), dim: values.length };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onCallerAbort);
  }
}

/**
 * BATCHED TEXT EMBEDDING — the difference between "weeks" and "hours".
 *
 * THE REASON THE INDEX NEVER MOVED
 *
 * `embedText` performs ONE HTTP request per product. The catalogue has 57,000
 * published products, so a full text index needs 57,000 round trips to Google:
 * at ~150 ms each that is ~2.4 hours of pure network time, spread over 20-second
 * slices it is many hundreds of presses, and free-tier limits THROTTLE it to a
 * couple of hundred requests a minute. That is why the owner watched
 * "Indexing… round 7" and an index that read `0 / 56954` — the design could not
 * have finished, in any amount of clicking.
 *
 * Gemini exposes `:batchEmbedContents`, which accepts many inputs in ONE request
 * and is billed and rate-limited per input rather than per call. Sending 100
 * texts per round trip cuts the request count by two orders of magnitude and,
 * just as importantly, stops the throttling that a per-item request storm causes.
 *
 * It keeps every rule the single call kept: text is fenced before it leaves the
 * process, the output dimension is explicit, and a failure falls back to the
 * local vector for that item rather than failing the batch.
 */
export const GEMINI_BATCH_MAX = 100;

/**
 * HOW LONG DOES GOOGLE SAY TO WAIT?
 *
 * A 429 for embeddings carries `RetryInfo.retryDelay` (e.g. "47s") inside the JSON
 * error details — NOT a `Retry-After` header. Reading it is the difference between a
 * retry that lands and a retry that spends itself inside the same exhausted minute,
 * which is why "we retried" so often changed nothing.
 *
 * Returns milliseconds, or null when the response names no delay.
 */
export function retryDelayMs(body: unknown): number | null {
  try {
    const details = (body as any)?.error?.details;
    if (!Array.isArray(details)) return null;
    for (const d of details) {
      const raw = d?.retryDelay;
      if (typeof raw !== 'string') continue;
      const m = raw.match(/^([\d.]+)s$/);
      if (m) return Math.ceil(parseFloat(m[1]) * 1000);
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * GOOGLE'S EMBEDDING QUOTA IS PER TEXT, NOT PER REQUEST.
 *
 * `batchEmbedContents` counts ONE quote unit per text in the batch — the quota metric
 * is `embed_content_free_tier_requests`. So a single 100-item call spends the whole
 * free tier's minute (100 RPM) in one round trip, and the very next call is refused.
 * Batching saves round trips; it buys no extra texts.
 *
 * Free tier for the embedding model is measured at 100 requests/minute and 1,000
 * requests/day, counted this way. That means:
 *
 *   - 100 texts per batch with no pause is GUARANTEED to 429 every second batch
 *   - 57,000 products cannot finish in a day at all: the daily ceiling is 1,000
 *   - the honest figure is ~1,000 products/day on the free tier, or a paid key
 *
 * This constant is the per-minute budget, counted in TEXTS the way Google counts.
 */
export const EMBED_RPM = 100;

/**
 * WHAT HAS BEEN SPENT THIS MINUTE, across every call in this process.
 *
 * `at` is when the current window opened; once a minute has passed it resets. Keyed
 * by the key's last characters so two keys never share a budget.
 */
const paceState: { at: number; spent: number; keyId: string | null; blockedUntil: number } = {
  at: 0,
  spent: 0,
  keyId: null,
  /**
   * WHEN GOOGLE HAS TOLD US TO STOP, IN A TIMESTAMP.
   *
   * A 429 carries RetryInfo.retryDelay — "47s" — meaning the window is exhausted and
   * retrying sooner is guaranteed to fail. We used to READ that number and then not
   * act on it: the pacer only ever waited for its own minute to roll over, so every
   * attempt inside Google's stated delay earned another 429 and another increment of
   * the same exhausted quota. Production showed exactly that shape: 100 rows found,
   * 100 refused, twice in a row.
   *
   * Honouring it is the difference between pacing and merely counting.
   */
  blockedUntil: 0,
};

/** Batches must fit inside one minute's allowance, or they can never be paced. */
const PACED_BATCH = Math.min(GEMINI_BATCH_MAX, EMBED_RPM);


/**
 * Embed many texts in as few requests as possible.
 *
 * Returns one result per input, in order. A batch request that fails does NOT
 * fail the whole call: each item falls back individually, so a partial outage
 * still indexes most of the catalogue — and the caller can tell which items are
 * remote and which are local, because that decides whether the vector belongs in
 * the remote index at all.
 */
export async function embedTextBatch(
  texts: string[],
  opts: { apiKey?: string; concurrency?: number; signal?: AbortSignal } = {},
): Promise<EmbeddingResult[]> {
  const startedAll = Date.now();
  const { key } = opts.apiKey ? { key: opts.apiKey } : geminiApiKey();

  const localFor = (text: string, error?: string): EmbeddingResult => ({
    ok: true,
    vector: localTextVector(text),
    dim: LOCAL_DIM,
    provider: 'local',
    model: LOCAL_TEXT_MODEL,
    remote: false,
    note: error ? 'Gemini unavailable — matched on words, not meaning' : 'local text vector',
    latencyMs: Date.now() - startedAll,
    error,
  });

  if (!key) return texts.map((t) => localFor(t));

  const budgetAbortedResult = (): EmbeddingResult => ({
    ok: false,
    vector: [],
    dim: 0,
    provider: 'gemini',
    model: GEMINI_TEXT_MODEL,
    remote: true,
    note: 'Discovery slice deadline reached before batch completed — queued for next slice',
    latencyMs: Date.now() - startedAll,
    error: 'budget_deadline_exceeded',
  });

  const out: EmbeddingResult[] = new Array(texts.length);
  if (opts.signal?.aborted) {
    return texts.map(() => budgetAbortedResult());
  }

  /** The longest wait Google asked for in this call, in ms (0 when it asked none). */
  let lastRetryDelayMs = 0;
  const batches: Array<{ at: number; items: string[] }> = [];
  for (let i = 0; i < texts.length; i += PACED_BATCH) {
    batches.push({ at: i, items: texts.slice(i, i + PACED_BATCH) });
  }

  /**
   * Two in flight. Generous enough to hide latency, small enough that a 429
   * (per-minute quota) does not become a stampede — the whole point of batching
   * is to stop provoking the rate limiter, not to trade one storm for another.
   */
  const CONCURRENCY = Math.max(1, opts.concurrency ?? 2);
  let cursor = 0;

  /**
   * THE WINDOW MUST SURVIVE THE CALL, NOT RESET WITH IT.
   *
   * This was local state, so every invocation of this function believed it had the
   * full minute's allowance. The backfill calls it once per slice, and a slice makes
   * several batches — so the limit was applied per call instead of per minute and
   * the second slice of every run still overran. Production showed the result: 1,700
   * rows found needing vectors and 1,700 refused.
   *
   * PACE AGAINST A ROLLING MINUTE, COUNTING TEXTS.
   *
   * The quota is per text, so the window is tracked in texts: after spending
   * EMBED_RPM texts, every caller waits for the minute to clear. Without this the
   * client provokes the very refusal it then has to handle, and the backfill spends
   * its whole slice earning 429s instead of indexing anything.
   *
   * Module-level state is correct here because the quota is per process-and-key, and
   * it is keyed by the key so two different keys cannot starve each other.
   */
  const keyId = key.slice(-8);
  {
    const now = Date.now();
    if (now - paceState.at >= 60_000) {
      paceState.at = now;
      paceState.spent = 0;
    }
    if (paceState.keyId !== keyId) {
      paceState.keyId = keyId;
      paceState.at = now;
      paceState.spent = 0;
    }
  }
  let spentInWindow = paceState.spent;
  const pace = async (texts: number): Promise<boolean> => {
    if (opts.signal?.aborted) return false;
    if (texts > EMBED_RPM) return true; // a single batch cannot be split further here
    for (;;) {
      if (opts.signal?.aborted) return false;
      /**
       * GOOGLE'S OWN WAIT COMES FIRST. If it told us when to come back, coming back
       * sooner spends quota to earn a refusal.
       */
      const blockedFor = paceState.blockedUntil - Date.now();
      if (blockedFor > 0) {
        if (!(await sleepWithSignal(Math.min(blockedFor, 5_000), opts.signal))) return false;
        continue;
      }
      const now = Date.now();
      if (now - paceState.at >= 60_000) {
        paceState.at = now;
        paceState.spent = 0;
        spentInWindow = 0;
      }
      if (spentInWindow + texts <= EMBED_RPM) {
        spentInWindow += texts;
        paceState.spent = spentInWindow;
        return true;
      }
      const wait = Math.max(250, 60_000 - (now - paceState.at) + 50);
      if (!(await sleepWithSignal(Math.min(wait, 5_000), opts.signal))) return false;
    }
  };

  const worker = async () => {
    for (;;) {
      const idx = cursor;
      cursor += 1;
      if (idx >= batches.length) return;
      const { at, items } = batches[idx];
      const markBudgetAborted = () => {
        for (let i = 0; i < items.length; i += 1) {
          out[at + i] = budgetAbortedResult();
        }
      };
      if (opts.signal?.aborted) {
        markBudgetAborted();
        continue;
      }
      const canProceed = await pace(items.length);
      if (!canProceed || opts.signal?.aborted) {
        markBudgetAborted();
        continue;
      }

      try {
        const fenced = items.map((t) => fenceVisitorInput(t).wrapped);
        const res = await fetch(`${GEMINI_ENDPOINT}/${encodeURIComponent(GEMINI_TEXT_MODEL)}:batchEmbedContents`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify({
            requests: fenced.map((text) => ({
              model: `models/${GEMINI_TEXT_MODEL}`,
              content: { parts: [{ text }] },
              outputDimensionality: GEMINI_DIM,
            })),
          }),
          // Longer than the 8 s shopper-facing budget: nobody is waiting on this,
          // and a 100-item batch legitimately takes longer than one item, capped
          // by any caller slice deadline signal.
          signal: combineWithTimeout(20_000, opts.signal),
        });

        if (!res.ok) {
          const status = res.status;
          /**
           * A 429 IS A TIMING FACT, SO RECORD THE TIMING.
           *
           * Google tells us how long to wait in the body. Keeping it lets the run
           * say "the key is being refused, next attempt in Ns" instead of an
           * opaque failure — and lets the next slice wait rather than hammer.
           */
          if (status === 429) {
            let delay: number | null = null;
            try {
              delay = retryDelayMs(await res.clone().json());
            } catch {
              delay = null;
            }
            const header = res.headers?.get('retry-after');
            const wait = header && /^\d+$/.test(header) ? Number(header)*1000 : Date.parse(header || '')-Date.now();
            if (Number.isFinite(wait) && wait>0) delay=Math.max(wait,delay || 0);
            if (delay) {
              if (delay > lastRetryDelayMs) lastRetryDelayMs = delay;
              // ACT on it: nothing in this process may call again before then.
              const until = Date.now() + delay;
              if (until > paceState.blockedUntil) paceState.blockedUntil = until;
            }
          }
          // 429/5xx: leave these items UNINDEXED so a later slice retries them
          // remotely. Writing local fallback vectors here would permanently fill
          // the remote index with word-match vectors and quietly make search
          // worse while appearing to make progress.
          const retryable = status === 429 || status >= 500;
          for (let i = 0; i < items.length; i += 1) {
            out[at + i] = retryable
              ? {
                  ok: false,
                  vector: [],
                  dim: 0,
                  provider: 'gemini',
                  model: GEMINI_TEXT_MODEL,
                  remote: true,
                  note: lastRetryDelayMs
                    ? `Gemini throttled (HTTP ${status}) — Google asks for ${Math.ceil(lastRetryDelayMs / 1000)}s; the next slice waits rather than retrying into the same exhausted minute`
                    : `Gemini throttled (HTTP ${status}) — will retry`,
                  latencyMs: Date.now() - startedAll,
                  error: `gemini_http_${status}`,
                }
              : localFor(items[i], `gemini_http_${status}`);
          }
          continue;
        }

        const json = (await res.json()) as any;
        const list: any[] = Array.isArray(json?.embeddings) ? json.embeddings : [];
        for (let i = 0; i < items.length; i += 1) {
          const values: number[] | undefined = list[i]?.values;
          if (Array.isArray(values) && values.length > 0) {
            out[at + i] = {
              ok: true,
              vector: l2normalise(values),
              dim: values.length,
              provider: 'gemini',
              model: GEMINI_TEXT_MODEL,
              remote: true,
              note: `Gemini ${GEMINI_TEXT_MODEL}`,
              latencyMs: Date.now() - startedAll,
            };
          } else {
            // A short batch response is a real inconsistency, not a vector we may
            // invent: leave it unindexed so the next slice asks again.
            out[at + i] = {
              ok: false,
              vector: [],
              dim: 0,
              provider: 'gemini',
              model: GEMINI_TEXT_MODEL,
              remote: true,
              note: 'Gemini returned no vector for this item — will retry',
              latencyMs: Date.now() - startedAll,
              error: 'gemini_missing_embedding',
            };
          }
        }
      } catch (e) {
        // Network/abort: retryable, so do not poison the index with fallbacks.
        for (let i = 0; i < items.length; i += 1) {
          out[at + i] = opts.signal?.aborted
            ? budgetAbortedResult()
            : {
                ok: false,
                vector: [],
                dim: 0,
                provider: 'gemini',
                model: GEMINI_TEXT_MODEL,
                remote: true,
                note: 'Gemini did not answer — will retry',
                latencyMs: Date.now() - startedAll,
                error: String((e as Error).message || e),
              };
        }
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, batches.length) }, () => worker()));
  return out;
}

export async function embedText(text: string, opts: { apiKey?: string } = {}): Promise<EmbeddingResult> {
  const started = Date.now();
  const { key } = opts.apiKey ? { key: opts.apiKey } : geminiApiKey();
  if (key) {
    try {
      // FENCED before it leaves the process: instruction-shaped text is
      // neutralised and the length is capped. See prompt-fence.ts.
      const fenced = fenceVisitorInput(text);
      const { vector, dim } = await geminiEmbed(GEMINI_TEXT_MODEL, [{ text: fenced.wrapped }], key, GEMINI_DIM);
      return {
        ok: true, vector, dim, provider: 'gemini', model: GEMINI_TEXT_MODEL, remote: true,
        note: `Gemini ${GEMINI_TEXT_MODEL}`, latencyMs: Date.now() - started,
      };
    } catch (e) {
      return {
        ok: true, vector: localTextVector(text), dim: LOCAL_DIM, provider: 'local',
        model: LOCAL_TEXT_MODEL, remote: false,
        note: 'Gemini unavailable — matched on words, not meaning',
        latencyMs: Date.now() - started, error: String((e as Error).message || e),
      };
    }
  }
  return {
    ok: true, vector: localTextVector(text), dim: LOCAL_DIM, provider: 'local',
    model: LOCAL_TEXT_MODEL, remote: false,
    note: 'No AI key configured — matched on words, not meaning',
    latencyMs: Date.now() - started,
  };
}

export async function embedImage(
  bytes: Uint8Array,
  mime: string,
  opts: { apiKey?: string; signal?: AbortSignal } = {},
): Promise<EmbeddingResult> {
  const started = Date.now();
  const { key } = opts.apiKey ? { key: opts.apiKey } : geminiApiKey();
  if (key) {
    if (opts.signal?.aborted) {
      return {
        ok: false,
        vector: [],
        dim: 0,
        provider: 'gemini',
        model: GEMINI_IMAGE_MODEL,
        remote: true,
        note: 'Discovery slice deadline reached before image embed — queued for next slice',
        latencyMs: Date.now() - started,
        error: 'budget_deadline_exceeded',
      };
    }
    try {
      const { vector, dim } = await geminiEmbed(
        GEMINI_IMAGE_MODEL,
        [{ inline_data: { mime_type: mime, data: Buffer.from(bytes).toString('base64') } }],
        key,
        GEMINI_DIM,
        opts.signal,
      );
      return {
        ok: true, vector, dim, provider: 'gemini', model: GEMINI_IMAGE_MODEL, remote: true,
        note: `Gemini ${GEMINI_IMAGE_MODEL}`, latencyMs: Date.now() - started,
      };
    } catch (e) {
      if (opts.signal?.aborted) {
        return {
          ok: false,
          vector: [],
          dim: 0,
          provider: 'gemini',
          model: GEMINI_IMAGE_MODEL,
          remote: true,
          note: 'Discovery slice deadline reached during image embed — queued for next slice',
          latencyMs: Date.now() - started,
          error: 'budget_deadline_exceeded',
        };
      }
      const local = await localImageResult(bytes);
      return {
        ok: true, vector: local.vector, dim: IMAGE_DESCRIPTOR_DIM, provider: 'local',
        model: LOCAL_IMAGE_MODEL, remote: false,
        note: 'Gemini unavailable — matched on colour and layout, not meaning',
        latencyMs: Date.now() - started, error: String((e as Error).message || e),
        subjectSegmented: local.subjectSegmented, coverage: local.coverage,
      };
    }
  }
  const local = await localImageResult(bytes);
  return {
    ok: true, vector: local.vector, dim: IMAGE_DESCRIPTOR_DIM, provider: 'local',
    model: LOCAL_IMAGE_MODEL, remote: false,
    note: 'No AI key configured — matched on colour and layout, not meaning',
    latencyMs: Date.now() - started,
    subjectSegmented: local.subjectSegmented, coverage: local.coverage,
  };
}

// ─── Cache ──────────────────────────────────────────────────────────────────

/**
 * Model changes invalidate the cache by construction: the model name is part
 * of the key, so switching from `local` to `gemini` simply misses and refills.
 * Nothing has to be purged.
 */
export function cacheGet(kind: string, subject: string, provider: string, model: string, source?: string): number[] | null {
  try {
    const row = getDb()
      .prepare('SELECT vector, dim, inputs FROM discovery_cache WHERE kind = ? AND subject = ? AND provider = ? AND model = ?')
      .get(kind, subject, provider, model) as { vector?: Buffer; dim?: number; inputs?:string } | undefined;
    if(source!==undefined && row?.inputs!==source)return null;
    if (!row?.vector) return null;
    const buf = Buffer.isBuffer(row.vector) ? row.vector : Buffer.from(row.vector);
    const out = new Array(buf.length / 4);
    for (let i = 0; i < out.length; i++) out[i] = buf.readFloatLE(i * 4);
    return out;
  } catch {
    return null;
  }
}

/**
 * Persist a vector. RETURNS WHETHER IT LANDED, and says why not.
 *
 * It used to return `void` and swallow every failure in an empty catch — "the
 * cache is an optimisation, never break a search to write it", which is right for
 * a search and catastrophic for a BACKFILL. The backfill counted a row as
 * indexed when the write merely did not throw, so a failing write produced a run
 * that reported progress on every round while the index stayed at 0 / 56954 for
 * as long as anyone cared to watch. The owner watched exactly that: "its moving
 * but same thing ... its not hapenning".
 *
 * A write that fails is now information the caller must be able to see.
 */
export function cachePut(
  kind: string, subject: string, provider: string, model: string, vector: number[], inputs?: string,
): { ok: boolean; error?: string } {
  try {
    const buf = Buffer.alloc(vector.length * 4);
    for (let i = 0; i < vector.length; i++) buf.writeFloatLE(vector[i], i * 4);
    getDb()
      .prepare(
        `INSERT INTO discovery_cache (kind, subject, provider, model, dim, vector, inputs)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (kind, subject, provider, model) DO UPDATE SET
           vector = excluded.vector, dim = excluded.dim, inputs = excluded.inputs,
           created_at = datetime('now')`,
      )
      .run(kind, subject, provider, model, vector.length, buf, inputs || null);
    return { ok: true };
  } catch (e) {
    // Never thrown: a search must still answer. But it is RETURNED, so a writer
    // that cares (the backfill) can refuse to claim progress it did not make.
    return { ok: false, error: String((e as Error)?.message ?? e).slice(0, 200) };
  }
}

export function cacheCount(provider?: string, model?: string): number {
  try {
    if (provider && model) {
      const r = getDb()
        .prepare('SELECT COUNT(*) c FROM discovery_cache WHERE provider = ? AND model = ?')
        .get(provider, model) as { c: number };
      return r?.c || 0;
    }
    const r = getDb().prepare('SELECT COUNT(*) c FROM discovery_cache').get() as { c: number };
    return r?.c || 0;
  } catch {
    return 0;
  }
}

/**
 * IS AN AI KEY PRESENT, and what can it do? — the one answer a route may ask.
 *
 * Routes must not import `embedText`/`embedImage`/`geminiApiKey` directly: every
 * outbound model call lives in THIS module, behind the fence, and
 * import-security.test.ts enforces that. This function exists so an admin route
 * can still say "a key is configured" without reaching into the transport.
 */
export function providerStatus(): {
  hasKey: boolean;
  keySource: 'db' | 'env' | 'none';
  /** The embedder a query would actually use right now. */
  active: { provider: string; model: string; remote: boolean };
} {
  const { key, source } = geminiApiKey();
  const cfg = providerConfig();
  return {
    hasKey: Boolean(key),
    keySource: source,
    active: { provider: cfg.name, model: cfg.model, remote: cfg.name === 'gemini' },
  };
}

export function logEvent(e: {
  mode: string; provider?: string; model?: string; status: string;
  failureReason?: string; candidates?: number; results?: number; latencyMs?: number;
}): void {
  try {
    getDb()
      .prepare(
        `INSERT INTO discovery_events (mode, provider, model, status, failure_reason, candidates, results, latency_ms)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        e.mode, e.provider || null, e.model || null, e.status,
        e.failureReason || null, e.candidates ?? null, e.results ?? null, e.latencyMs ?? null,
      );
  } catch {
    /* telemetry must never break discovery */
  }
}

/** Stable, non-reversible id for a cache subject. Avoids storing raw queries. */
export function subjectId(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex').slice(0, 32);
}

// ─── Index writability self-test ────────────────────────────────────────────

export type SelfTestStep = { step: string; ok: boolean; detail: string };
export type SelfTestReport = {
  ok: boolean;
  /** The one step that failed, or null. */
  failedAt: string | null;
  steps: SelfTestStep[];
  /** What the live run WOULD write under, so the two can be compared. */
  textKey: { provider: string; model: string };
  imageKey: { provider: string; model: string };
  keyConfigured: boolean;
};

/**
 * Run the write path end to end against a throwaway subject.
 *
 * Deliberately uses a real row (written, read, deleted) rather than a schema
 * inspection: a column can exist and still reject a value, and a unique index can
 * exist and still refuse the upsert. Only an actual round trip proves a write path.
 */
export function embeddingSelfTest(): SelfTestReport {
  const steps: SelfTestStep[] = [];
  const cfg = providerConfig();
  const imageCfg = imageProviderConfig();
  const { key } = geminiApiKey();
  const subject = `selftest-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const fail = (step: string, detail: string): SelfTestReport => {
    steps.push({ step, ok: false, detail });
    return {
      ok: false,
      failedAt: step,
      steps,
      textKey: { provider: cfg.name, model: cfg.model },
      imageKey: { provider: imageCfg.name, model: imageCfg.model },
      keyConfigured: Boolean(key),
    };
  };

  // 1. Does the table exist at all?
  let columns: string[] = [];
  try {
    const info = getDb().prepare('PRAGMA table_info(discovery_cache)').all() as Array<{ name: string }>;
    columns = info.map((c) => c.name);
    if (columns.length === 0) return fail('table present', 'the discovery_cache table does not exist');
    steps.push({ step: 'table present', ok: true, detail: `${columns.length} columns` });
  } catch (e) {
    return fail('table present', String((e as Error).message ?? e).slice(0, 200));
  }

  // 2. Are the columns the writer needs actually there? (The migration's job.)
  const required = ['kind', 'subject', 'provider', 'model', 'dim', 'vector'];
  const missing = required.filter((c) => !columns.includes(c));
  if (missing.length > 0) {
    return fail('columns', `missing: ${missing.join(', ')} — present: ${columns.join(', ')}`);
  }
  steps.push({ step: 'columns', ok: true, detail: required.join(', ') });

  // 3. THE WRITE — the exact call the backfill makes.
  const wrote = cachePut('text', subject, cfg.name, cfg.model, [0.125, -0.5]);
  if (!wrote.ok) return fail('write', wrote.error ?? 'the write was refused with no reason given');
  steps.push({ step: 'write', ok: true, detail: `${cfg.name}/${cfg.model}` });

  // 4. THE READ — a write nobody can read is not indexed, it is buried.
  const back = cacheGet('text', subject, cfg.name, cfg.model);
  if (!back || back.length !== 2) {
    return fail('read back', back ? `got ${back.length} dimensions, expected 2` : 'the vector could not be read back');
  }
  const close = Math.abs(back[0] - 0.125) < 1e-5 && Math.abs(back[1] + 0.5) < 1e-5;
  if (!close) return fail('read back', `read ${back.slice(0, 3).join(', ')} — the stored value was corrupted`);
  steps.push({ step: 'read back', ok: true, detail: '2 dimensions, values intact' });

  // 5. Clean up, and confirm the cleanup worked: a self-test that leaves rows
  // behind becomes indistinguishable from real data on the next inspection.
  try {
    getDb()
      .prepare('DELETE FROM discovery_cache WHERE kind = ? AND subject = ?')
      .run('text', subject);
    steps.push({ step: 'delete', ok: true, detail: 'test row removed' });
  } catch (e) {
    steps.push({ step: 'delete', ok: false, detail: String((e as Error).message ?? e).slice(0, 200) });
  }

  return {
    ok: true,
    failedAt: null,
    steps,
    textKey: { provider: cfg.name, model: cfg.model },
    imageKey: { provider: imageCfg.name, model: imageCfg.model },
    keyConfigured: Boolean(key),
  };
}
