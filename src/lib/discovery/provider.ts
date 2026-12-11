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
const LOCAL_IMAGE_MODEL = 'local-colour-grid-99';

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

const GRID = 4;

function imageDescriptor(pixels: Uint8Array, width: number, height: number): number[] {
  const vector: number[] = [];
  const cellW = Math.max(1, Math.floor(width / GRID));
  const cellH = Math.max(1, Math.floor(height / GRID));

  for (let gy = 0; gy < GRID; gy++) {
    for (let gx = 0; gx < GRID; gx++) {
      let r = 0, g = 0, b = 0, n = 0;
      let dark = 0, mid = 0, light = 0;
      const x0 = gx * cellW;
      const y0 = gy * cellH;
      for (let y = y0; y < Math.min(y0 + cellH, height); y++) {
        for (let x = x0; x < Math.min(x0 + cellW, width); x++) {
          const i = (y * width + x) * 3;
          const cr = pixels[i], cg = pixels[i + 1], cb = pixels[i + 2];
          r += cr; g += cg; b += cb; n++;
          const lum = 0.299 * cr + 0.587 * cg + 0.114 * cb;
          if (lum < 85) dark++;
          else if (lum < 170) mid++;
          else light++;
        }
      }
      if (n === 0) n = 1;
      vector.push(r / n / 255, g / n / 255, b / n / 255);
      vector.push(dark / n, mid / n, light / n);
    }
  }

  // Whole-frame colour, so two images with similar local structure but wildly
  // different overall tone still separate.
  let ar = 0, ag = 0, ab = 0, total = width * height;
  for (let i = 0; i < pixels.length; i += 3) {
    ar += pixels[i]; ag += pixels[i + 1]; ab += pixels[i + 2];
  }
  if (total === 0) total = 1;
  vector.push(ar / total / 255, ag / total / 255, ab / total / 255);

  return l2normalise(vector);
}

export async function localImageVector(bytes: Uint8Array): Promise<number[]> {
  const sharp = await loadSharp();
  if (sharp && bytes.length > 0) {
    try {
      // 24×24 is enough for 16 cells and small enough to be instant.
      const { data, info } = await sharp(Buffer.from(bytes))
        .removeAlpha()
        .resize(24, 24, { fit: 'fill' })
        .raw()
        .toBuffer({ resolveWithObject: true });
      return imageDescriptor(new Uint8Array(data), info.width, info.height);
    } catch {
      /* undecodable — fall through to the coarse path */
    }
  }
  return byteHistogram(bytes);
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
 * path uses `local-hash-256` while the image path uses `local-colour-grid-99`,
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
): Promise<{ vector: number[]; dim: number }> {
  const controller = new AbortController();
  // 8s: a shopper is waiting. Beyond this we serve the local result instead of
  // leaving a spinner up; the caller reports which provider actually ran.
  const timer = setTimeout(() => controller.abort(), 8000);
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
  }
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
  opts: { apiKey?: string } = {},
): Promise<EmbeddingResult> {
  const started = Date.now();
  const { key } = opts.apiKey ? { key: opts.apiKey } : geminiApiKey();
  if (key) {
    try {
      const { vector, dim } = await geminiEmbed(
        GEMINI_IMAGE_MODEL,
        [{ inline_data: { mime_type: mime, data: Buffer.from(bytes).toString('base64') } }],
        key,
        GEMINI_DIM,
      );
      return {
        ok: true, vector, dim, provider: 'gemini', model: GEMINI_IMAGE_MODEL, remote: true,
        note: `Gemini ${GEMINI_IMAGE_MODEL}`, latencyMs: Date.now() - started,
      };
    } catch (e) {
      return {
        ok: true, vector: await localImageVector(bytes), dim: 99, provider: 'local',
        model: LOCAL_IMAGE_MODEL, remote: false,
        note: 'Gemini unavailable — matched on colour and layout, not meaning',
        latencyMs: Date.now() - started, error: String((e as Error).message || e),
      };
    }
  }
  return {
    ok: true, vector: await localImageVector(bytes), dim: 99, provider: 'local',
    model: LOCAL_IMAGE_MODEL, remote: false,
    note: 'No AI key configured — matched on colour and layout, not meaning',
    latencyMs: Date.now() - started,
  };
}

// ─── Cache ──────────────────────────────────────────────────────────────────

/**
 * Model changes invalidate the cache by construction: the model name is part
 * of the key, so switching from `local` to `gemini` simply misses and refills.
 * Nothing has to be purged.
 */
export function cacheGet(kind: string, subject: string, provider: string, model: string): number[] | null {
  try {
    const row = getDb()
      .prepare('SELECT vector, dim FROM discovery_cache WHERE kind = ? AND subject = ? AND provider = ? AND model = ?')
      .get(kind, subject, provider, model) as { vector?: Buffer; dim?: number } | undefined;
    if (!row?.vector) return null;
    const buf = Buffer.isBuffer(row.vector) ? row.vector : Buffer.from(row.vector);
    const out = new Array(buf.length / 4);
    for (let i = 0; i < out.length; i++) out[i] = buf.readFloatLE(i * 4);
    return out;
  } catch {
    return null;
  }
}

export function cachePut(
  kind: string, subject: string, provider: string, model: string, vector: number[], inputs?: string,
): void {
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
  } catch {
    /* cache is an optimisation: never break a search to write it */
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
