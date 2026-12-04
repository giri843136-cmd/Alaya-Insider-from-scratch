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

  // Catalogue sweep: the stored link of each row, inspected (no network), plus
  // a live check of a small sample so a whole sweep cannot outlive the request.
  const limit = Math.min(Math.max(1, Number(body?.catalogue) || 40), 200);
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT slug, name, global_affiliate_url FROM products
        WHERE deleted_at IS NULL AND COALESCE(global_affiliate_url, '') <> ''
        ORDER BY click_count DESC, updated_at DESC LIMIT ?`,
    )
    .all(limit) as Array<{ slug: string; name: string; global_affiliate_url: string }>;

  const facts = rows.map((row) => ({ row, facts: inspectAffiliateUrl(row.global_affiliate_url) }));
  const results = facts.map(({ row, facts: f }) => ({
    slug: row.slug,
    name: row.name,
    kind: f.kind,
    tracked: f.tracked,
    problems: f.issues,
  }));
  const summary = {
    checked: facts.length,
    ok: facts.filter(({ facts: f }) => f.kind === 'affiliate' && f.destinationOk && f.tracked && !f.issues.length).length,
    broken: facts.filter(({ facts: f }) => f.kind === 'invalid' || (f.kind === 'affiliate' && !f.destinationOk)).length,
    untracked: facts.filter(({ facts: f }) => f.kind === 'affiliate' && f.destinationOk && !f.tracked).length,
    notAffiliate: facts.filter(({ facts: f }) => f.kind === 'own-site' || f.kind === 'other').length,
  };

  // One live check, so "does the network still answer" is answered too.
  const sample = rows[0];
  const live = sample ? await checkAffiliateUrl(sample.global_affiliate_url) : null;

  return NextResponse.json(
    { summary, results: results.slice(0, 200), live },
    { status: 200, headers: { 'Cache-Control': 'no-store' } },
  );
}
