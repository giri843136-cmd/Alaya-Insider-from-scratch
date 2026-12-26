import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import { getAuthUser } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { checkAffiliateUrl, inspectAffiliateUrl } from '@/lib/affiliate-health';

/**
 * AFFILIATE LINK HEALTH — the owner's "Link Checker", inside his own panel.
 *
 * POST { url }            → check one pasted link (a long one, or a bit.ly-style
 *                           shortener, which is resolved first).
 * POST { catalogue: N }   → check the stored affiliate links of up to N rows and
 *                           summarise what is broken, untracked, or fine.
 *
 * Read-only: it follows links, it never rewrites one. Gated like every /api/admin
 * route.
 */
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function authorized(user: Awaited<ReturnType<typeof getAuthUser>>) {
  return Boolean(user && (user.permissions.all || user.permissions.products));
}

export async function POST(req: NextRequest) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!authorized(user)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: any = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  if (typeof body?.url === 'string' && body.url.trim()) {
    const check = await checkAffiliateUrl(body.url.trim());
    return NextResponse.json({ check }, { status: 200, headers: { 'Cache-Control': 'no-store' } });
  }

  // Inspect stored links only. Automated sweeps must not generate affiliate clicks.
  const limit = Math.min(Math.max(1, Math.floor(Number(body?.catalogue) || 40)), 200);
  const rows = getDb().prepare(`
    SELECT slug, name, global_affiliate_url, india_affiliate_url, us_affiliate_url, affiliate_url
    FROM products WHERE deleted_at IS NULL AND
      (COALESCE(global_affiliate_url, '') <> '' OR COALESCE(india_affiliate_url, '') <> ''
       OR COALESCE(us_affiliate_url, '') <> '' OR COALESCE(affiliate_url, '') <> '')
    ORDER BY click_count DESC, updated_at DESC, slug LIMIT ?
  `).all(limit) as Array<Record<string, string>>;
  const results = rows.flatMap(row => {
    const urls = new Set<string>();
    const fields = ['india_affiliate_url', 'us_affiliate_url', 'global_affiliate_url', 'affiliate_url'];
    return fields.flatMap(field => {
      const url = row[field]?.trim();
      if (!url || urls.has(url)) return [];
      urls.add(url);
      const f = inspectAffiliateUrl(url);
      const state = f.kind === 'affiliate'
        ? !f.destinationOk ? 'review' : !f.tracked ? 'untracked' : f.issues.length ? 'review' : 'ok'
        : 'review';
      return [{ slug: row.slug, name: row.name, field, state, kind: f.kind, tracked: f.tracked,
        problems: f.issues }];
    });
  });
  const summary = {
    products: rows.length,
    checked: results.length,
    ok: results.filter(r => r.state === 'ok').length,
    review: results.filter(r => r.state === 'review').length,
    untracked: results.filter(r => r.state === 'untracked').length,
  };
  return NextResponse.json({ summary, results }, { headers: { 'Cache-Control': 'no-store' } });
}
