import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import { getAuthUser } from '@/lib/auth';
import getDb from '@/lib/db';
import { invalidateContent } from '@/lib/revalidate';
import { fillAllCollections, fillCollection } from '@/lib/collection-fill';
import { COLLECTION_SELECTORS, selectCollection } from '@/lib/collection-rules';
import { readCandidates } from '@/lib/collection-fill';

/**
 * STOCK THE CURATED COLLECTIONS FROM THE LIVE CATALOGUE.
 *
 * Owner (2026-12-11): his three collections show "0 products" on the live site.
 * They were pointing at the 21 demo rows, which are being retired.
 *
 *   GET  /api/admin/collections/fill
 *        → what each collection WOULD select, and why. Read-only.
 *   POST /api/admin/collections/fill  { slug?, preview?: true }
 *        → `preview` reports only; without it, membership is replaced.
 *
 * A rule can only ever return ids that already exist in `products`, and an empty
 * selection leaves the current members alone rather than blanking a live rail.
 */
export async function GET() {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.collections || user.permissions.products)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const db = getDb();
  const collections = db
    .prepare('SELECT id, slug, name, is_active, rule_json, last_filled_at, last_filled_count FROM collections ORDER BY sort_order, slug')
    .all() as Array<{
    id: string;
    slug: string;
    name: string;
    is_active: number;
    rule_json: string | null;
    last_filled_at: string | null;
    last_filled_count: number | null;
  }>;

  const candidates = readCandidates();
  const report = collections.map((c) => {
    const members = (
      db
        .prepare(
          `SELECT COUNT(*) AS n FROM collection_products cp
             JOIN products p ON p.id = cp.product_id
            WHERE cp.collection_id = ? AND p.status = 'published' AND p.deleted_at IS NULL`,
        )
        .get(c.id) as { n: number }
    ).n;

    let rule: unknown = null;
    const stored = (c.rule_json ?? '').trim();
    if (stored) {
      try {
        rule = JSON.parse(stored);
      } catch {
        rule = null;
      }
    } else if (COLLECTION_SELECTORS[c.slug]) {
      rule = COLLECTION_SELECTORS[c.slug];
    }

    const wouldSelect =
      rule && typeof rule === 'object'
        ? selectCollection(candidates, rule as any, 24).length
        : 0;

    return {
      slug: c.slug,
      name: c.name,
      active: Boolean(c.is_active),
      members,
      rule,
      ruleDriven: Boolean(rule),
      wouldSelect,
      lastFilledAt: c.last_filled_at,
      lastFilledCount: c.last_filled_count ?? 0,
      // The distinction that hid this bug for weeks.
      state: !c.is_active ? 'inactive' : rule ? (members > 0 ? 'stocked' : 'empty') : 'by-hand',
    };
  });

  return NextResponse.json({
    scanned: candidates.length,
    collections: report,
    emptyCollections: report.filter((c) => c.active && c.members === 0).map((c) => c.slug),
    note: 'Read-only. POST without preview to replace membership with what each rule selects.',
  });
}

export async function POST(req: NextRequest) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !user.permissions.all) {
    // Rewriting a live collection's contents is an `all`-permission action.
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: any = {};
  try {
    body = await req.json();
  } catch {
    /* an empty body means "fill every collection", which is the common case */
  }

  if (body?.preview) {
    // Same answer as GET, reached through POST so the panel can ask again after
    // an edit without the browser caching a stale GET.
    return GET();
  }

  const slug = typeof body?.slug === 'string' && body.slug.trim() ? body.slug.trim() : null;
  let reports;
  try {
    reports = slug ? [fillCollection(slug)] : fillAllCollections();
  } catch (error: any) {
    return NextResponse.json(
      { error: `filling failed: ${String(error?.message ?? error).slice(0, 200)}`, filled: false },
      { status: 500 },
    );
  }

  try {
    invalidateContent('collection');
  } catch {
    /* a cache nudge must not turn a completed fill into an error */
  }

  return NextResponse.json({
    ok: reports.every((r) => r.outcome !== 'error'),
    reports,
    filled: reports.filter((r) => r.outcome === 'filled').length,
    totalSelected: reports.reduce((n, r) => n + r.selected, 0),
  });
}
