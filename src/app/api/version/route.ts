import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import getDb from '@/lib/db';
import { ensureDbReady } from '@/lib/init';
import { checkImageIntegrity } from '@/lib/image-integrity';
import { contentSnapshot, type ContentSnapshot } from '@/lib/content-revision';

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

/** How many product image FILES are actually on this host (depth 2). */
function countProductImageFiles(): number {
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
      if (e.isDirectory()) walk(path.join(dir, e.name), depth + 1);
      else if (/\.(jpe?g|png|webp|avif|svg)$/i.test(e.name)) n += 1;
    }
  };
  walk(base, 0);
  return n;
}

function readBuildMarker(): { sha: string | null; builtAt: string | null; node: string | null } {
  try {
    const raw = fs.readFileSync(path.resolve(process.cwd(), '.next', 'build-marker.json'), 'utf8');
    const parsed = JSON.parse(raw);
    return {
      sha: typeof parsed.sha === 'string' ? parsed.sha : null,
      builtAt: typeof parsed.builtAt === 'string' ? parsed.builtAt : null,
      node: typeof parsed.node === 'string' ? parsed.node : null,
    };
  } catch {
    return { sha: null, builtAt: null, node: null };
  }
}

export async function GET() {
  ensureDbReady();
  const build = readBuildMarker();

  let products = 0;
  let images: { ok: boolean; checked: number; missingCount: number } = { ok: false, checked: 0, missingCount: 0 };
  // What THIS server's database actually contains, hashed. Two devices that
  // disagree here are talking to two stores — no amount of cache-busting will
  // ever reconcile them, and the edit is landing in only one file.
  let content: ContentSnapshot | null = null;
  try {
    const db = getDb();
    const rows = db
      .prepare('SELECT slug, primary_image, gallery_images FROM products WHERE deleted_at IS NULL')
      .all() as any[];
    products = rows.length;
    const report = checkImageIntegrity(rows);
    images = { ok: report.ok, checked: report.checked, missingCount: report.missing.length };
    content = contentSnapshot(db);
  } catch {
    // A database that cannot be read is itself the answer — report it below.
  }

  return NextResponse.json(
    {
      sha: build.sha,
      builtAt: build.builtAt,
      node: build.node,
      environment: process.env.NODE_ENV || 'unknown',
      // Which hostname answered — on a multi-host or CDN setup this is the
      // field that shows a device landing somewhere else.
      servedBy: process.env.HOSTNAME || null,
      products,
      images,
      // A zero here on a host that expects images is the whole story: the
      // deploy never carried public/images. (233 MB of category art lives in
      // that tree — a deploy pipeline with an upload cap drops it silently.)
      productImageFiles: countProductImageFiles(),
      // The catalogue as this process sees it. Same on two devices → one store,
      // one truth (any remaining difference is a page they have not reloaded).
      // Different → two databases: the admin wrote to one of them.
      content,
      // Which process answered. A rolling deploy puts two of these behind one
      // hostname for a few minutes; the pid/start pair makes that visible.
      instance: {
        startedAt: new Date(Math.round(Date.now() - process.uptime() * 1000)).toISOString(),
        pid: process.pid,
      },
      serverTime: new Date().toISOString(),
    },
    { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate', Pragma: 'no-cache' } },
  );
}
