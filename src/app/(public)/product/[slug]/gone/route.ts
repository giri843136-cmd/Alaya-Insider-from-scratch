import { NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';

/**
 * OWNER RULING 2026-09-24 — the 410 TOMBSTONE.
 *
 * When a product is purged, /product/[slug] must answer 410 Gone — never a
 * 404 (which search engines treat as "maybe later") and never a redirect.
 * The tombstone row makes the Gone PERMANENT and self-describing: the slug
 * is reserved forever, so a future product can never be minted under a URL
 * that crawlers have already been told is gone.
 *
 * noindex + no-store: a tombstone page must never be indexed and never be
 * served stale from a cache.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  ensureDbReady();
  const { slug } = await params;
  const tombstone = getDb()
    .prepare('SELECT slug, clicks, purged_at FROM purged_products WHERE slug = ?')
    .get(slug) as { slug: string; clicks: number; purged_at: string } | undefined;

  const body = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="robots" content="noindex, nofollow"><title>410 Gone</title></head>
<body><h1>410 Gone</h1><p>This page has been permanently removed.</p>
<p><a href="/products">Browse the catalogue</a></p></body></html>`;

  if (!tombstone) {
    // Not a tombstoned slug: an ordinary missing page. The 410 surface is
    // only for purged slugs; everything else falls through to 404 semantics
    // at the page level. Still noindex — a resolved-but-absent URL must not
    // look like indexable content.
    return new NextResponse(body, {
      status: 404,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'X-Robots-Tag': 'noindex, nofollow',
        'Cache-Control': 'no-store',
      },
    });
  }

  return new NextResponse(body, {
    status: 410,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'X-Robots-Tag': 'noindex, nofollow',
      'Cache-Control': 'no-store',
      // No Link header: a tombstone must not echo the purged slug anywhere.
    },
  });
}
