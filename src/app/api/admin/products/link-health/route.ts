import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import { getAuthUser } from '@/lib/auth';
import { safeOutboundUrl, withAffiliateTracking } from '@/lib/outbound-url';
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
 * Read-only: single checks inspect supported plain merchant pages; bulk checks
 * inspect stored URL format only and never visit the retailer or publisher.
 * Gated like every /api/admin route.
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
  const published = body?.published === true;
  const after = typeof body?.after === 'string' ? body.after : '';
  const rows = published ? getDb().prepare(`
    SELECT slug, name, india_active, global_active, india_affiliate_url, us_affiliate_url, global_affiliate_url, affiliate_url, additional_retailers
    FROM products WHERE deleted_at IS NULL AND status = 'published' AND slug > ?
    ORDER BY slug LIMIT 1000
  `).all(after) as Array<Record<string, string>> : getDb().prepare(`
    SELECT slug, name, global_affiliate_url, india_affiliate_url, us_affiliate_url, affiliate_url
    FROM products WHERE deleted_at IS NULL AND
      (COALESCE(global_affiliate_url, '') <> '' OR COALESCE(india_affiliate_url, '') <> ''
       OR COALESCE(us_affiliate_url, '') <> '' OR COALESCE(affiliate_url, '') <> '')
    ORDER BY click_count DESC, updated_at DESC, slug LIMIT ?
  `).all(limit) as Array<Record<string, string>>;
  type AuditResult = {slug:string;name:string;field:string;state:string;kind:string;tracked:boolean;problems:string[]};
  const results = rows.flatMap<AuditResult>(row => {
    const urls = new Set<string>();
    const fields = ['india_affiliate_url', 'us_affiliate_url', 'global_affiliate_url', 'affiliate_url'];
    const candidates: Array<{field:string; raw:unknown}> = [];
    const add = (field: string) => candidates.push({ field, raw: row[field] });
    if (published) {
      if (Number(row.india_active)) add('india_affiliate_url');
      if (Number(row.global_active)) {
        // Both PDP primary selection and legacy /go fallback can use these
        // columns in different orders. Inspect every enabled distinct URL,
        // rather than letting one passing URL hide a failing alternate.
        add('us_affiliate_url');
        add('global_affiliate_url');
        add('affiliate_url');
      }
      let extra: unknown = row.additional_retailers;
      if (typeof extra === 'string') {
        try { extra = JSON.parse(extra); } catch { extra = null; }
      }
      if (Array.isArray(extra)) extra.forEach((entry, i) => {
        if (!entry || typeof entry !== 'object' || entry.active === false || entry.active === 0) return;
        candidates.push({ field:`additional_retailers[${i}]`, raw:entry.url || entry.affiliate_url });
      });
    } else fields.forEach(add);
    const checks = candidates.flatMap(({field,raw}) => {
      if (typeof raw !== 'string' || !raw.trim()) return [];
      const url = raw.trim();
      const safe = safeOutboundUrl(url);
      const effective = published && safe ? withAffiliateTracking(safe, row.slug) : safe || url;
      if (urls.has(effective)) return [];
      urls.add(effective);
      const f = inspectAffiliateUrl(effective);
      const state = f.kind === 'affiliate'
        ? !f.destinationOk ? 'review' : !f.tracked ? 'untracked' : f.issues.length ? 'review' : 'ok'
        : 'review';
      return [{ slug:row.slug, name:row.name, field, state, kind:f.kind, tracked:f.tracked, problems:f.issues }];
    });
    if (published && !checks.length) return [{slug:row.slug,name:row.name,field:'destinations',state:'review',
      kind:'invalid',tracked:false,problems:['No enabled stored retailer URL, including additional retailers.']}];
    return checks;
  });
  const linkResults = results.filter(r => r.field !== 'destinations');
  const summary = {
    products: rows.length,
    checked: linkResults.length,
    ok: linkResults.filter(r => r.state === 'ok').length,
    review: linkResults.filter(r => r.state === 'review').length,
    untracked: linkResults.filter(r => r.state === 'untracked').length,
    withoutDestination: results.length - linkResults.length,
  };
  const next = published && rows.length === 1000 ? rows[rows.length - 1].slug : null;
  return NextResponse.json({ summary, results: published ? results.filter(r => r.state !== 'ok') : results, next }, { headers: { 'Cache-Control': 'no-store' } });
}
