import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import getDb from '@/lib/db';
import { ensureDbReady } from '@/lib/init';
import { checkImageIntegrity, HAS_IMAGE_DATA_SQL } from '@/lib/image-integrity';
import { openServedMedia } from '@/lib/media-serve';
import { contentSnapshot, type ContentSnapshot } from '@/lib/content-revision';
import { lastSeedReport, seedFileOnDisk, bundledSeedAvailable } from '@/lib/seed-catalogue';
import { lastSeedRefresh, seedRefreshFailures } from '@/lib/persisted-seed';
import { offsiteBackupStatus } from '@/lib/offsite-backup';
import { verificationStatus } from '@/lib/backup-verify';
import { authorizedDummyCleanupStatus } from '@/lib/authorized-dummy-cleanup';
import { approvedGalleryBackfillStatus } from '@/lib/approved-gallery-backfill';
import { describeDbLocation } from '@/lib/db-path';
import { assessRuntimeFreshness } from '@/lib/build-marker';
import { getCatalogueRevision } from '@/lib/catalogue-revision';
import { resolveMediaStorage } from '@/lib/media-storage';
import { getAuthUser } from '@/lib/auth';

/**
 * Which build is THIS device actually talking to? (owner report, 2026-11-26)
 *
 * "in workspace everything is working perfectly good, but same thing is not
 * rendering on other devices." When the page is ordinary server-rendered HTML
 * with conservative CSS, the browser is almost never the difference — the
 * difference is WHICH SERVER ANSWERED. A phone on mobile data can reach a CDN
 * edge or a second host that is running an older build, or hold a cached copy;
 * a laptop on the same network as the origin sees the new one. Both look
 * perfectly healthy in isolation, and nothing in either looks wrong.
 *
 * So this endpoint states, in one line, what a device is really being served:
 *
 *   curl https://<domain>/api/version      (same URL on both devices)
 *
 * Same `sha` on both → the difference is rendering, not delivery.
 * Different `sha` → one of them is on an older build (or a cache/edge copy).
 *
 * Public on purpose (an operator's phone is often not logged in) and it carries
 * no secrets: a git sha, a build timestamp, counts, and whether the catalogue's
 * image files exist on this host. `Cache-Control: no-store` — a cached answer to
 * this question would be worthless.
 */

export const dynamic = 'force-dynamic';

/**
 * How many product image FILES are actually on this host (depth 2).
 *
 * CAPACITY (owner, 2026-11-27): at 2 lakh products with a few images each this
 * walk is hundreds of thousands of directory entries on a health endpoint a
 * phone polls. Counting stops at CAP and says so (`atLeast`), which answers the
 * only question this number is asked: did the files arrive at all?
 */
const FILE_COUNT_CAP = 5000;
function countProductImageFiles(): { count: number; capped: boolean } {
  const base = path.resolve(process.cwd(), 'public', 'images', 'products');
  let n = 0;
  const walk = (dir: string, depth: number) => {
    if (depth > 2) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (n >= FILE_COUNT_CAP) return;
      if (e.isDirectory()) walk(path.join(dir, e.name), depth + 1);
      else if (/\.(jpe?g|png|webp|avif|svg)$/i.test(e.name)) n += 1;
    }
  };
  walk(base, 0);
  return { count: n, capped: n >= FILE_COUNT_CAP };
}

/**
 * Which build is this? Marker first, then the value compiled into the bundle.
 *
 * The marker file (`.next/build-marker.json`) is written by the postbuild step
 * in `npm run build`. A platform that runs `next build` itself, or a deploy that
 * copies only parts of `.next`, arrives WITHOUT it — a live host answered
 * `sha: null` on 2026-11-26, which is exactly the "cannot date this runtime"
 * state the marker exists to make impossible. `next.config.mjs` therefore also
 * compiles BUILD_SHA / BUILD_TIME in at build time, and that copy travels
 * inside the server bundle where nothing can fail to ship it.
 */
function readBuildMarker(): { sha: string | null; builtAt: string | null; node: string | null; source: string } {
  const fromEnv = {
    sha: (process.env.BUILD_SHA || '').trim() || null,
    builtAt: (process.env.BUILD_TIME || '').trim() || null,
  };
  try {
    const raw = fs.readFileSync(path.resolve(process.cwd(), '.next', 'build-marker.json'), 'utf8');
    const parsed = JSON.parse(raw);
    return {
      sha: typeof parsed.sha === 'string' ? parsed.sha : fromEnv.sha,
      builtAt: typeof parsed.builtAt === 'string' ? parsed.builtAt : fromEnv.builtAt,
      node: typeof parsed.node === 'string' ? parsed.node : null,
      source: 'marker',
    };
  } catch {
    return { sha: fromEnv.sha, builtAt: fromEnv.builtAt, node: null, source: fromEnv.sha ? 'bundle' : 'none' };
  }
}

/**
 * HOW MUCH OF THE CATALOGUE THE HEALTH ANSWER LOOKS AT.
 *
 * The check has to stay honest AND stay cheap at 2 lakh products. A sample of
 * rows spread across the whole table (first / middle / last, not the first N,
 * which would only ever look at the oldest imports) finds a missing image with
 * the same certainty per row, and says `sampled: true` so nobody mistakes it for
 * an exhaustive pass. `?full=1` runs the complete check for a one-off audit.
 */
const IMAGE_SAMPLE = 400;

function sampleRows<T>(rows: T[], size: number): { rows: T[]; sampled: boolean } {
  if (rows.length <= size) return { rows, sampled: false };
  const step = rows.length / size;
  const picked: T[] = [];
  for (let i = 0; i < size; i += 1) picked.push(rows[Math.floor(i * step)]);
  return { rows: picked, sampled: true };
}

export async function GET(request: Request) {
  ensureDbReady();
  // Optional: the guard tests call GET() with no request at all.
  let full = false;
  try {
    full = new URL(request?.url || 'http://localhost/api/version').searchParams.get('full') === '1';
  } catch {
    full = false;
  }
  // The standard build identity remains public for cross-device diagnostics.
  // The exhaustive catalogue/media walk is expensive and requires an
  // explicitly privileged operator session.
  if (full) {
    const user = await getAuthUser();
    if (!user || !user.permissions.all) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
    }
  }
  const build = readBuildMarker();
  const instanceStartedAt = new Date(Math.round(Date.now() - process.uptime() * 1000));

  let products = 0;
  let images: {
    ok: boolean;
    productsWithImages?: number;
    productsWithoutImages?: number;
    checked: number;
    missingCount: number;
    sampled?: boolean;
    withMultipleImages?: number;
    maxImagesOnOneProduct?: number;
  } = { ok: false, checked: 0, missingCount: 0 };
  let imageFiles: { count: number; capped: boolean } = { count: 0, capped: false };
  let serveCheck: { file: string; ok: boolean; status?: number; reason?: string } | null = null;
  // What THIS server's database actually contains, hashed. Two devices that
  // disagree here are talking to two stores — no amount of cache-busting will
  // ever reconcile them, and the edit is landing in only one file.
  let content: ContentSnapshot | null = null;
  try {
    const db = getDb();
    // Count in SQL, then look at a bounded sample of the rows — never load the
    // whole catalogue to answer "how many products are there".
    products = Number(
      (db.prepare('SELECT COUNT(*) AS n FROM products WHERE deleted_at IS NULL').get() as any)?.n ?? 0,
    );
    const publishedForImages = Number(
      (db
        .prepare("SELECT COUNT(*) AS n FROM products WHERE status = 'published' AND deleted_at IS NULL")
        .get() as any)?.n ?? 0,
    );
    const withImages = Number(
      (db
        .prepare(
          `SELECT COUNT(*) AS n FROM products
            WHERE deleted_at IS NULL AND ${HAS_IMAGE_DATA_SQL}`,
        )
        .get() as any)?.n ?? 0,
    );
    // Evenly spaced rows, not the first N: the oldest imports would otherwise be
    // the only ones ever checked.
    const step = Math.max(1, Math.ceil(withImages / IMAGE_SAMPLE));
    const rows = full
      ? (db
          .prepare(
            'SELECT slug, primary_image, gallery_images FROM products WHERE deleted_at IS NULL ORDER BY slug',
          )
          .all() as any[])
      : (db
          .prepare(
            `SELECT slug, primary_image, gallery_images FROM (
               SELECT slug, primary_image, gallery_images,
                      ROW_NUMBER() OVER (ORDER BY slug) AS rn
                 FROM products
                WHERE deleted_at IS NULL AND ${HAS_IMAGE_DATA_SQL}
             ) WHERE (rn - 1) % ? = 0 LIMIT ?`,
          )
          .all(step, IMAGE_SAMPLE) as any[]);
    const sample = full ? { rows, sampled: false } : sampleRows(rows, IMAGE_SAMPLE);
    const report = checkImageIntegrity(sample.rows);
    images = {
      ok: report.ok,
      // HOW MANY products carry an image at all, next to how much was checked.
      // Without this, `checked: 20, missingCount: 0` reads as a healthy
      // catalogue while saying nothing about the 57,616 products that hold no
      // photograph. The audit used to count every row as image-bearing
      // (primary_image is `TEXT DEFAULT ''`, never NULL), so this number was the
      // one nobody could see.
      productsWithImages: withImages,
      // The number that actually drives the owner's question ("why do my
      // products have no pictures?"): how much of the LIVE catalogue is
      // illustrated. 20 of 57,636 is the answer today, and it was invisible.
      productsWithoutImages: Math.max(0, publishedForImages - withImages),
      checked: report.checked,
      missingCount: report.missing.length,
      // Do the PRODUCTS hold their images, not just the disk? See
      // ImageIntegrityReport.withMultipleImages.
      withMultipleImages: report.withMultipleImages,
      maxImagesOnOneProduct: report.maxImagesOnOneProduct,
      ...(sample.sampled ? { sampled: true } : {}),
    };
    content = contentSnapshot(db);
    // CAN AN UPLOAD ACTUALLY BE FETCHED? The exact decision the serving route
    // makes, run against a file the catalogue really references. `missingCount`
    // only proves a file exists on disk; this proves the browser can have it.
    const firstUpload = sample.rows
      .flatMap((r: any) => [r.primary_image, ...(typeof r.gallery_images === 'string' ? [r.gallery_images] : [])])
      .find((v: any) => typeof v === 'string' && v.startsWith('/api/uploads/'));
    if (firstUpload) {
      const file = String(firstUpload).slice('/api/uploads/'.length);
      const served = openServedMedia(file);
      serveCheck = served.ok
        ? { file, ok: true }
        : { file, ok: false, status: served.status, reason: served.reason };
    }
  } catch {
    // A database that cannot be read is itself the answer — report it below.
  }
  try {
    imageFiles = countProductImageFiles();
  } catch {
    imageFiles = { count: 0, capped: false };
  }

  return NextResponse.json(
    {
      sha: build.sha,
      builtAt: build.builtAt,
      node: build.node,
      // 'marker' | 'bundle' | 'none' — where the sha above came from, so a
      // null is never mistaken for "no build information exists".
      buildSource: build.source,
      environment: process.env.NODE_ENV || 'unknown',
      // Which hostname answered — on a multi-host or CDN setup this is the
      // field that shows a device landing somewhere else.
      servedBy: process.env.HOSTNAME || null,
      products,
      images,
      // A zero here on a host that expects images is the whole story: the
      // deploy never carried public/images. (233 MB of category art lives in
      // that tree — a deploy pipeline with an upload cap drops it silently.)
      productImageFiles: imageFiles.count,
      // A capped count says so: 5000+ files is the answer "they are here".
      ...(imageFiles.capped ? { productImageFilesAtLeast: imageFiles.count } : {}),
      // ── why the catalogue is (or is not) here ────────────────────────────
      // A live host answered `products: 0` with 452 categories on 2026-11-26:
      // the deploy shipped no `data/` folder, so the seed file was missing and
      // the boot loader had nothing to load. These three fields make that
      // self-explaining instead of a mystery zero.
      // WHERE the database lives, and whether a deploy can replace it.
      // `source: 'deploy-dir'` is the answer to "my deleted product came back":
      // the file sits inside the deployment, so the next git deploy starts from
      // an empty database and the shipped seed refills it. Booleans + a source
      // label only — never a filesystem path.
      database: describeDbLocation(),
      mediaStorage: {
        persistent: resolveMediaStorage().persistent,
        ...(resolveMediaStorage().reason ? { reason: resolveMediaStorage().reason } : {}),
        // One referenced upload, fetched through the same validation the
        // /api/uploads route applies. `ok: false` here means every imported
        // image is invisible in the browser even though it is on disk.
        ...(serveCheck ? { serveCheck } : {}),
      },
      catalogueRevision: getCatalogueRevision(getDb()),
      // The off-host copy: configured or not, and what it last did. A backup
      // nobody can see the state of is a backup nobody can trust.
      backup: { ...offsiteBackupStatus(), verification: verificationStatus() },
      authorizedDummyCleanup: authorizedDummyCleanupStatus(),
      approvedGalleryBackfill: approvedGalleryBackfillStatus(),
      seed: {
        // The shipped copy maintains itself after every catalogue write; this is
        // the last time it did, so "the fallback is stale" is a fact, not a hunch.
        lastAutoRefresh: lastSeedRefresh(),
        autoRefreshFailures: seedRefreshFailures(),
        fileOnDisk: seedFileOnDisk(),
        bundled: bundledSeedAvailable(),
        lastRun: lastSeedReport(),
      },
      // The catalogue as this process sees it. Same on two devices → one store,
      // one truth (any remaining difference is a page they have not reloaded).
      // Different → two databases: the admin wrote to one of them.
      content,
      // Which process answered. A rolling deploy puts two of these behind one
      // hostname for a few minutes; the pid/start pair makes that visible.
      instance: {
        startedAt: instanceStartedAt.toISOString(),
        pid: process.pid,
        // ── is the code this process loaded the code on disk? ──────────────
        // Owner, 2026-11-27: "i cant see any changes" — because a `next start`
        // that booted before the last `next build` serves the PREVIOUS build
        // while `sha` (read from the marker file at request time) reports the
        // new one. Stale server and stale browser looked identical. `runtime`
        // names the difference, and `stale: true` says it in one word.
        runtime: assessRuntimeFreshness({
          startedAtMs: instanceStartedAt.getTime(),
          // Compiled into this bundle by next.config.mjs: what we truly run.
          servedSha: (process.env.BUILD_SHA || '').trim() || null,
          diskSha: build.sha,
          diskBuiltAt: build.builtAt,
        }),
        /**
         * WHAT THE LAST INDEX RUN CONCLUDED.
         *
         * The scheduled discovery run could report success while storing nothing,
         * and the only public evidence was a row count that never moved. This is the
         * run's own sentence, read from the job row it already writes — no secret, no
         * admin login, no log file. If the index ever stalls again, the reason is one
         * request away instead of a guess.
         */
        discovery: (() => {
          try {
            const { getJob } = require('@/lib/bulk-jobs') as typeof import('@/lib/bulk-jobs');
            const job = getJob('text-index');
            return {
              status: job.status,
              lastRunAt: job.state.lastRunAt ?? null,
              indexed: job.state.lastIndexed ?? null,
              scanned: job.state.lastScanned ?? null,
              missingFound: job.state.lastMissing ?? null,
              throttled: job.state.lastThrottled ?? null,
              failed: job.state.lastFailed ?? null,
              keyConfigured: job.state.lastKeyConfigured ?? null,
              message: job.state.lastMessage ?? null,
            };
          } catch {
            return null;
          }
        })(),
      },
      // One sentence, not a code to look up: a zero-product catalogue is the
      // single most confusing state a host can be in, because every page still
      // renders perfectly.
      // ── the two states that silently undo an administrator (2026-11-27) ────
      // A deleted product that comes back twenty minutes later is not a mystery
      // once the database's location is on screen: when it sits INSIDE the
      // deployment, every deploy replaces it, the products table comes up empty,
      // and the boot loader re-imports the build-time catalogue — including the
      // rows the owner just deleted. `database.external` was already published,
      // but a boolean nobody is told to read is not a warning.
      warnings: [
        ...(products === 0
          ? [
              'This server has NO products in its database. Every page renders and nothing appears because the catalogue is empty here — check seed.lastRun below, and see docs/IMPORT-DEPLOY-RUNBOOK.md ("the catalogue that ships with the build").',
            ]
          : []),
        ...(!resolveMediaStorage().persistent && process.env.NODE_ENV === 'production'
          ? [
              'Uploaded media is not in a verified deployment-external directory. Admin image uploads are disabled until persistent media storage is writable, to prevent images disappearing after a deployment.',
            ]
          : []),
        ...(describeDbLocation().external === false
          ? [
              'This database lives INSIDE the deployment directory. A deploy replaces that directory, so it erases everything the admin panel saved — deleted products reappear and new products vanish. Fix: point DATABASE_PATH at a folder next to the deployment (outside the app root), or configure the off-host backup so a fresh boot can restore instead of re-seeding.',
            ]
          : []),
      ],
      warning:
        products === 0
          ? 'This server has NO products in its database. Every page renders and nothing appears because the catalogue is empty here — check seed.lastRun below, and see docs/IMPORT-DEPLOY-RUNBOOK.md ("the catalogue that ships with the build").'
          : describeDbLocation().external === false
            ? 'This database lives INSIDE the deployment directory — a deploy erases what the admin panel saved (deleted products return). See warnings below.'
            : null,
      serverTime: new Date().toISOString(),
    },
    { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate', Pragma: 'no-cache' } },
  );
}
