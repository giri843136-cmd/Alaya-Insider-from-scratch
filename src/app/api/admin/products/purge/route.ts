import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import { getAuthUser } from '@/lib/auth';
import { purgeProducts, requireExplicitIds, publishedArticlesReferencing } from '@/lib/product-purge';
import getDb from '@/lib/db';
import { invalidateContent } from '@/lib/revalidate';

/**
 * OWNER RULING 2026-09-24 — the PERMANENT delete endpoint.
 *
 * THE ONLY PURGE SURFACE IN THE CODEBASE. Reachability, stated plainly:
 *   - POST /api/admin/products/purge, admin session required (middleware 401
 *     for anonymous + getAuthUser here — double-gated like every admin write);
 *   - the admin UI has NO button for it yet (wired in a later unit); the only
 *     way to reach it is a deliberate API call naming exact row ids;
 *   - every "all" form is refused at the door (requireExplicitIds);
 *   - a mis-click cannot reach this: there is nothing to mis-click.
 *
 * Contract:
 *   - { ids: [...] } — explicit row ids. No all/wildcard form exists.
 *   - 401 unauthenticated · 400 all-form/empty · 409 article-conflict without
 *     per-article owner decisions · 404 unknown id (nothing deleted) ·
 *     503 backup gate closed (no fresh snapshot).
 *   - With article conflicts, 409 carries the referenced article
 *     title+slug list; the caller re-posts with
 *     articleChoice: { <article-slug>: 'unpublish' | 'strip' }.
 *   - 200 reports { purged, tombstones, mediaRemoved, articles }.
 *   - GET on this path answers 405 — purge is never a read.
 */
export async function POST(req: NextRequest) {
  const user = await getAuthUser();
  if (!user || !user.permissions.all) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: 'Purge refused: purge requires an explicit list of row ids — no "all" form exists.' },
      { status: 400 },
    );
  }

  // The all-form refusal happens at the DOOR, before any read, using the same
  // validator the core uses — the route cannot be wider than the core.
  let ids: string[];
  try {
    ids = requireExplicitIds(body as { ids?: unknown; all?: unknown });
  } catch (e: any) {
    return NextResponse.json({ error: String(e?.message || e) }, { status: 400 });
  }

  try {
    ensureDbReady();
    const report = await purgeProducts({
      ids,
      articleChoice: (body as any)?.articleChoice,
      acknowledge_unrecoverable: (body as any)?.acknowledging_unrecoverable === true,
      env: process.env,
      appRoot: process.cwd(),
    });
    // A purge removes a published URL — the tombstone and every listing that
    // named it must reflect that on the very next request.
    invalidateContent('product');
    return NextResponse.json({
      ok: true,
      purged: report.purged,
      tombstones: report.tombstones,
      mediaRemoved: report.mediaRemoved,
      articles: report.articles,
    });
  } catch (e: any) {
    const message = String(e?.message || e);
    // Distinguish the refusals the owner ruled on — never a generic 500.
    // PURGE-GATE (2026-09-26): the snapshot 503 is RETIRED for the manual
    // path; the missing-acknowledgement refusal is 409 gate 'ack-missing'
    // and the UI renders it as readable dialog text.
    if (/unrecoverable|acknowledging_unrecoverable/.test(message)) {
      return NextResponse.json(
        { error: message, gate: 'ack-missing' },
        { status: 409 },
      );
    }
    if (/SNAPSHOT_DIR|no snapshot/.test(message)) {
      // Retained ONLY for the automated expiry sweep path (never manual).
      return NextResponse.json(
        { error: message, gate: 'snapshot-missing' },
        { status: 503 },
      );
    }
    if (/references this product|published article/.test(message)) {
      // RULING 2b: the 409 carries the STRUCTURED conflict list so the UI can
      // render the per-article choice without re-deriving anything. The scan
      // keys on SLUGS — resolve them from the named ids.
      const db = getDb();
      const slugs = ids.map((i) => (db.prepare('SELECT slug FROM products WHERE id = ?').get(i) as any)?.slug).filter(Boolean);
      const articles = publishedArticlesReferencing(slugs).map((a) => ({
        id: a.id,
        title: a.title,
        slug: a.slug,
        choices: ['unpublish', 'strip'] as const,
      }));
      return NextResponse.json({ error: message, articles }, { status: 409 });
    }
    if (/no product row exists/.test(message)) {
      return NextResponse.json({ error: message }, { status: 404 });
    }
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * RECONCILIATION (owner, 2026-09-25): the earlier ledger line "GET answers
 * 405" described the AUTHENTICATED path. Unauthenticated, middleware (and
 * getAuthUser here) answer 401 BEFORE the method check — auth precedes
 * method negotiation. GET on this path is never a read: 401 for anonymous,
 * 405 for an authenticated admin.
 */
export async function GET() {
  const user = await getAuthUser();
  if (!user || !user.permissions.all) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  return NextResponse.json({ error: 'Method not allowed' }, { status: 405 });
}
