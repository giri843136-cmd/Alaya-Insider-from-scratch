import { getJob } from '@/lib/bulk-jobs';
import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { invalidateContent } from '@/lib/revalidate';
import { encryptSecret } from '@/lib/creators-api';
import { providerConfig, imageProviderConfig, geminiApiKey, cacheCount, embedText, embedImage } from '@/lib/discovery/provider';
import { backfillIndex, backfillImageIndex, invalidateIndex, invalidateImageIndex, indexCoverage } from '@/lib/discovery/vector-index';
import { ftsAvailable } from '@/lib/discovery/lexical';
import { embeddingSelfTest } from '@/lib/discovery/embedding-selftest';

/**
 * ADMIN — discovery configuration and index management.
 *
 * GET  : status without secrets. The key is NEVER returned, only whether one
 *        is present and where it came from, plus real coverage counts.
 * POST : actions { action: 'save-key' | 'clear-key' | 'backfill' | 'test' }.
 *
 * The API key is encrypted at rest with the same AES-256-GCM helper the Amazon
 * Creators credentials use (keyed by AUTH_SECRET), so the storage rule is
 * identical to the one already accepted for the site's other paid integration.
 */

export const runtime = 'nodejs';
/**
 * DECLARED, because it was not.
 *
 * Without this the platform applies its own default, and this route does real
 * work on POST (embedding a batch, or one provider test call). The gateway in
 * front of this deployment gives up near sixty seconds, so anything slower than
 * that must be sliced rather than merely allowed — but the declaration still has
 * to be honest about what it expects.
 */
export const maxDuration = 60;

export async function GET(req:NextRequest) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.settings)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if(req?.nextUrl?.searchParams.get('atelier')==='1'){
    const {fashionCoverage}=await import('@/lib/outfits');
    const {modelInventory}=await import('@/lib/atelier-assets');
    return NextResponse.json(await fashionCoverage(getDb(),modelInventory()),{headers:{'Cache-Control':'private, no-store'}});
  }
  const cfg = providerConfig();
  const { key, source } = geminiApiKey();
  const imageCfg = imageProviderConfig();

  /**
   * THE STATUS PAGE MUST NOT BUILD THE INDEX TO COUNT IT.
   *
   * This route used to call `getIndex()` and `getImageIndex()`, which load every
   * cached vector, build a Float32Array for each and total ~60,000 rows — to
   * report a number. That is tens of megabytes of synchronous work inside a
   * request whose only job is to display a figure, and it is why `GET
   * /api/admin/discovery` appears in the hosting log returning 503 after 3.3 s
   * while the process was being restarted.
   *
   * COUNTING is a cheap SQL question. BUILDING is what search does, when a shopper
   * asks. They were conflated; they are now separate.
   */
  const counts = (() => {
    try {
      const db = getDb();
      const row = db
        .prepare('SELECT kind, model, COUNT(*) AS n FROM discovery_cache GROUP BY kind, model')
        .all() as Array<{ kind: string; model: string; n: number }>;
      const text = row
        .filter((r) => r.kind === 'text' && r.model === cfg.model)
        .reduce((a, b) => a + Number(b.n), 0);
      const image = row
        .filter((r) => r.kind === 'image' && r.model === imageCfg.model)
        .reduce((a, b) => a + Number(b.n), 0);
      return { text, image };
    } catch {
      return { text: 0, image: 0 };
    }
  })();

  let published = 0;
  /** Published products that really carry a photograph (same predicate as the health panel). */
  let illustrated = 0;
  let cacheRows = 0;
  let stored: Array<{ kind: string; provider: string; model: string; n: number }> = [];
  let recent: any[] = [];
  try {
    const db = getDb();
    published =
      (db.prepare("SELECT COUNT(*) c FROM products WHERE status='published' AND deleted_at IS NULL").get() as { c: number })?.c || 0;
    // Count every illustrated listing including supplier URLs awaiting sync.
    illustrated = Number((db.prepare("SELECT COUNT(*) AS n FROM products WHERE status='published' AND deleted_at IS NULL AND primary_image<>''").get() as {n:number}).n);
    cacheRows = cacheCount();
    /**
     * WHAT IS ACTUALLY STORED, per kind and per model — the number that ends the
     * guessing.
     *
     * `coverage.indexed` is DERIVED: it re-scans the catalogue, recomputes the
     * subject key for every product and looks each one up. If anything in that
     * path disagrees with what the backfill wrote (a different model string, a
     * subject key computed from different text), the bar reads 0 forever while the
     * run reports progress — which is exactly the state the owner was stuck in
     * ("its moving but same thing ... its not hapenning").
     *
     * These counts come straight from the cache table with no derivation at all,
     * so comparing them against the derived figure says immediately whether the
     * problem is the WRITE or the READ.
     */
    try {
      stored = db
        .prepare('SELECT kind, provider, model, COUNT(*) AS n FROM discovery_cache GROUP BY kind, provider, model ORDER BY kind, n DESC')
        .all() as Array<{ kind: string; provider: string; model: string; n: number }>;
    } catch {
      stored = [];
    }
    recent = db
      .prepare('SELECT mode, provider, status, results, latency_ms, created_at FROM discovery_events ORDER BY id DESC LIMIT 20')
      .all();
  } catch {
    /* tables may not exist on a very old DB — report zeros instead of failing */
  }

  const liveCoverage=indexCoverage();
  counts.image=liveCoverage.image.indexed;
  return NextResponse.json({
    // Never the key itself — presence and provenance only.
    key: { configured: !!key, source },
    engine: {
      provider: cfg.name,
      model: cfg.model,
      remote: cfg.name === 'gemini',
      note: cfg.name === 'gemini'
        ? `Real embeddings via Gemini ${cfg.model}.`
        : 'No AI key: matching runs on BM25 over the whole catalogue, which is keyword retrieval and is not semantic AI.',
      // What a visitor is ACTUALLY served right now. Without a Gemini key this
      // is the lexical ranker, so the honest coverage number is the FTS row
      // count, not the embedding cache — which is a partial sample (see
      // coverage.indexed / coverage.truncated below).
      serving: cfg.name === 'gemini' ? 'embeddings' : 'bm25',
      lexicalAvailable: ftsAvailable(),
    },
    coverage: {
      resumeAfter: key ? Number(getJob('text-index').state.resumeAfter) || null : null,
      published,
      // Rows in the FTS5 index the lexical ranker actually searches. This is the
      // number that answers "does similarity search cover my catalogue?" when no
      // embedding key is configured.
      lexicalIndexed: (() => {
        try {
          return (getDb().prepare("SELECT COUNT(DISTINCT f.pid) c FROM product_search f JOIN products p ON f.pid=p.id WHERE p.status='published' AND p.deleted_at IS NULL").get() as { c: number })?.c || 0;
        } catch {
          return 0;
        }
      })(),
      // Vectors that happen to be cached. NOT what bm25 serves; kept because a
      // configured Gemini key uses exactly this, and a silent zero here is the
      // failure mode the image index has already hit once.
      // Text and image indexes are reported separately because a photo can only
      // be matched against product images. A single "indexed" number would hide
      // the case that makes image search silently return nothing.
      indexed: counts.text,
      missing: Math.max(0, published - counts.text),
      imagesIndexed: counts.image,
      // MEASURED AGAINST ILLUSTRATED PRODUCTS, NOT THE WHOLE CATALOGUE.
      // A product with no photograph can never have an image vector, so counting
      // it as "missing" made this number permanently red — and a number that can
      // never reach zero stops being information. `illustrated` and
      // `productsWithoutImages` are published alongside so the gap in the
      // CATALOGUE is visible separately from the gap in the INDEX.
      illustrated,
      imagesMissing: Math.max(0, illustrated - counts.image),
      productsWithoutImages: Math.max(0, published - illustrated),
      // EACH INDEX AGAINST THE SET IT CAN ACTUALLY COVER. `published` is the
      // text index's ceiling; `illustrated` is the image index's. Reporting both
      // against the whole catalogue is what made a finished image index read as
      // "155 / 56954 (0%)" and sent the owner round the backfill button twice.
      honest: liveCoverage,
      // Which provider/model the image vectors are ACTUALLY stored under. When a
      // key is configured but Gemini image embedding is failing, the backfill
      // writes local colour-grid rows, so this differs from `engine.model` and
      // the image index then reads as empty. Surfaced so the gap is visible
      // instead of appearing as a mysterious "0 of N compared".
      imageIndexProvider: imageCfg.name,
      imageIndexModel: imageCfg.model,
      // Vectors written by an OLDER descriptor. They exist, they are not usable,
      // and they need one backfill. Without this number a descriptor upgrade
      // looks exactly like a catalogue with no photographs.
      // Rows that carry an image vector under a DIFFERENT model than the
      // configured one — they cannot be read by the AI query. This used to be
      // hard-coded to 0 while the catalogue held exactly that state, which made
      // the panel report a finished photo index beside a search that returned
      // nothing. Count them honestly and the two numbers disagree for the right
      // reason — the operators can see the mismatch instead of trusting a lie.
      imageVectorsStale: (() => {
        try {
          const row = getDb()
            .prepare(
              "SELECT COUNT(DISTINCT subject) AS n FROM discovery_cache WHERE kind = 'image' AND model != ?",
            )
            .get(imageCfg.model) as { n: number } | undefined;
          return row?.n ?? 0;
        } catch {
          return 0;
        }
      })(),
      // Compares the image index against the TEXT engine, which is what the old
      // code wrongly keyed it on. False here is the signal that the two
      // modalities use different models (always true locally: local-hash-256
      // vs local-subject-shape-63).
      imageIndexMatchesEngine: imageCfg.name === cfg.name && imageCfg.model === cfg.model,
      truncated: false,
      cacheRows,

    },
    /**
     * TOP LEVEL, not inside `coverage`.
     *
     * These two were nested under `coverage` while the panel read them from the
     * response root, so both were `undefined` and the panel fell into its "nothing
     * is stored" branch — printing "None. Not one vector has been stored" from a
     * MISSING FIELD rather than a measured zero. That is the exact failure the whole
     * self-test exists to prevent, reintroduced by my own placement mistake, so the
     * fix is also a guard: index-selftest.guard.test.ts now asserts both keys are
     * present at the top level of the JSON.
     */
    /**
     * A MEASUREMENT, not a deduction.
     *
     * Every failed attempt at this so far was explained by a theory — the budget,
     * the batching, the table migration — and each theory was a real defect whose
     * fix still left the bar at zero. This performs the actual write, reads it
     * back, and answers "is the index writable, here, now" in one glance, so the
     * next step is decided by evidence instead of by whoever has the floor.
     */
    selfTest: (() => {
      try {
        return embeddingSelfTest();
      } catch (e) {
        return { ok: false, failedAt: 'self-test crashed', steps: [], detail: String((e as Error)?.message ?? e) };
      }
    })(),
    stores: stored,
    recent,
  });
}

export async function POST(req: NextRequest) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.settings)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Body must be JSON: { "action": "…" }' }, { status: 400 });
  }
  const action = String(body?.action || '');
  const db = getDb();

  if (action === 'save-key') {
    /**
     * ACCEPT BOTH NAMES, because the page has only ever sent `key`.
     *
     * This read `body.apiKey` while the admin panel sent `{ action: 'save-key', key }`,
     * so every paste into the panel produced "That does not look like a Google API
     * key." — a 400 the owner had no reason to connect to the field they had just
     * filled in. A 'save-key' action that has never once saved a key is the reason
     * discovery has been running on the local word-match model while reporting a key
     * as configured elsewhere.
     */
    const apiKey = String(body?.apiKey ?? body?.key ?? '').trim();
    // Shape check only — we do not call Google to validate on save, because a
    // transient network error must not look like a bad key.
    if (apiKey.length < 20) {
      return NextResponse.json({ error: 'That does not look like a Google API key.' }, { status: 400 });
    }
    let enc: string;
    try {
      enc = encryptSecret(apiKey);
    } catch (e) {
      return NextResponse.json(
        { error: `Cannot encrypt without AUTH_SECRET: ${(e as Error).message}` },
        { status: 500 },
      );
    }
    db.prepare(
      `INSERT INTO site_settings (key, value, group_name, updated_at) VALUES (?, ?, 'integrations', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    ).run('discovery_gemini_api_key', enc);
    invalidateIndex();
    // site_settings is published-content-adjacent and the guard is right to
    // demand it: saving a key is a settings write, so it revalidates like any
    // other settings change rather than claiming an exemption.
    invalidateContent('settings');
    return NextResponse.json({ ok: true, message: 'Key stored encrypted. Run a test, then backfill the index.' });
  }

  if (action === 'clear-key') {
    db.prepare("DELETE FROM site_settings WHERE key = 'discovery_gemini_api_key'").run();
    invalidateIndex();
    invalidateContent('settings');
    return NextResponse.json({ ok: true, message: 'Key removed. Discovery falls back to local matching.' });
  }

  if (action === 'test') {
    // One real call, reported honestly. If it falls back to local, say so.
    const r = await embedText('wireless noise cancelling headphones');
    return NextResponse.json({
      ok: r.remote,
      provider: r.provider,
      model: r.model,
      remote: r.remote,
      dim: r.dim,
      latencyMs: r.latencyMs,
      note: r.note,
      error: r.error || null,
    });
  }

  if (action === 'backfill-images') {
    const imageCfg = imageProviderConfig();
    const limit = Math.max(1, Math.min(Number(body?.limit) || 40, 200));
    const started = Date.now();
    const result = await backfillImageIndex(imageCfg.name, imageCfg.model, async (bytes, mime) => embedImage(bytes, mime), { limit });
    // A fallback embedder means these vectors are stored under a DIFFERENT
    // model than the index is read with, so they cannot be searched. Saying
    // "complete" there would be a false report of success.
    const message = result.degraded
      ? `Embedded ${result.embedded} images with ${result.fallbackModel} — NOT ${imageCfg.model}. `
        + 'The AI embedder is failing, so these vectors will not be used by AI search. '
        + 'Check the provider test, then re-run once it succeeds.'
      : result.remaining > 0
        ? `Embedded ${result.embedded} images. ${result.remaining} still to go — run again.`
        : `Image index complete: ${result.embedded} embedded, ${result.skipped} cached, ${result.missingImage} without a servable image.`;
    return NextResponse.json({
      ok: !result.degraded,
      ...result,
      engine: { provider: imageCfg.name, model: imageCfg.model, remote: imageCfg.name === 'gemini' },
      elapsedMs: Date.now() - started,
      message,
    });
  }

  if (action === 'backfill') {
    const resumeAfter = Number(getJob('text-index').state.resumeAfter);
    if (providerConfig().name === 'gemini' && resumeAfter > Date.now()) {
      return NextResponse.json({ error: 'Description indexing is paused until the next eligible retry.', resumeAfter }, { status: 429 });
    }
    const cfg = providerConfig();
    const limit = Math.max(1, Math.min(Number(body?.limit) || 40, 200));
    const started = Date.now();
    const result = await backfillIndex(cfg.name, cfg.model, async (text) => embedText(text), { limit });
    return NextResponse.json({
      ok: true,
      ...result,
      engine: { provider: cfg.name, model: cfg.model, remote: cfg.name === 'gemini' },
      elapsedMs: Date.now() - started,
      message: result.remaining > 0
        ? `Embedded ${result.embedded}. ${result.remaining} still to go — run again, or lower the batch size.`
        : `Index complete: ${result.embedded} embedded, ${result.skipped} already cached.`,
    });
  }

  return NextResponse.json({ error: `Unknown action "${action}".` }, { status: 400 });
}
