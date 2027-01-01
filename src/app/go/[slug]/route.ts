import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { v4 as uuid } from 'uuid';
import { safeOutboundUrl } from '@/lib/outbound-url';
import { clickMarket } from '@/lib/retailer-destination';
import { withAffiliateTracking } from '@/lib/outbound-url';
import { getClientIP, rateLimit } from '@/lib/rate-limit';
import {detectedCountry,usOnlyVisible} from '@/lib/global-market-scope';
import { resolveVisitorStore } from '@/lib/geo';


function safeReferrerPath(req: NextRequest): string {
  const raw = req.headers.get('referer');
  if (!raw) return '';
  try {
    const referrer = new URL(raw);
    // Persist only an on-site path. Never store arbitrary external referrers,
    // query parameters, fragments or credential-bearing URLs in click rows.
    return referrer.origin === req.nextUrl.origin
      ? referrer.pathname.slice(0, 500)
      : '';
  } catch {
    return '';
  }
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  ensureDbReady();

  // This endpoint writes click attribution and counters. Enforce a persistent
  // per-IP quota across Node workers, independently of any page/UI controls.
  const limit = rateLimit(`affiliate-redirect:${getClientIP(req)}`, 120, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many redirects. Please try again shortly.' },
      { status: 429, headers: { 'Retry-After': '60', 'Cache-Control': 'no-store' } },
    );
  }

  const { slug } = await params;
  const ua = (req.headers.get('user-agent') || '').slice(0, 200);
  const sourcePage = safeReferrerPath(req);
  const destination = new URL(req.url).searchParams.get('destination') === 'india' ? 'india' : 'global';
  const db = getDb();

  // Try product slug — only published products may generate affiliate traffic
  const product = db.prepare("SELECT * FROM products WHERE slug = ? AND status = 'published' AND deleted_at IS NULL").get(slug) as any;
  if (product) {
    if(product.global_market_scope==='us_only'&&(destination==='india'||!usOnlyVisible(product.global_market_scope,detectedCountry(resolveVisitorStore(req.headers)))))
      return NextResponse.json({error:'This merchant serves United States shoppers only.'},{status:404,headers:{'Cache-Control':'no-store'}});
    const device = /mobile/i.test(ua) ? 'mobile' : /tablet/i.test(ua) ? 'tablet' : 'desktop';

    // Determine the redirect URL FIRST, then record.
    //
    // 2026-11-22 — the order used to be the other way round: every request
    // incremented click_count and wrote an affiliate_clicks row, including the
    // ones with no affiliate URL anywhere, which then fell through to the
    // affiliate_links table and finally to the home page. Those were not
    // outbound clicks at all, so the owner's click/revenue figures were
    // inflated by traffic that never left the site.
    // Validate the destination at the final redirect boundary as well as
    // during admin writes/imports. Legacy or manually modified database rows
    // must never turn /go/<slug> into a javascript:, data:, credential-bearing,
    // or malformed redirect.
    const indiaEnabled = product.global_market_scope!=='us_only'&&product.india_active !== 0;
    const globalEnabled = product.global_active !== 0;
    const candidates=product.global_market_scope==='us_only'?(globalEnabled?[product.global_affiliate_url]:[]):destination === 'india'
      ? [
          ...(indiaEnabled ? [product.india_affiliate_url] : []),
          ...(globalEnabled ? [product.global_affiliate_url, product.us_affiliate_url, product.affiliate_url] : []),
        ]
      : (globalEnabled ? [product.global_affiliate_url, product.us_affiliate_url, product.affiliate_url] : []);
    const redirectUrl = candidates.map(safeOutboundUrl).find(Boolean) || '';

    if (redirectUrl) {
      const visitor = resolveVisitorStore(req.headers);
      const { store, destination_type: market } = product.global_market_scope==='us_only'?{store:'us',destination_type:'global'} as const:clickMarket(redirectUrl,
        indiaEnabled && redirectUrl === safeOutboundUrl(product.india_affiliate_url));
      // Track click with destination type — only when we really send them away.
      db.prepare(`INSERT INTO affiliate_clicks (id, product_id, destination_type, source_page, device, user_agent, referrer, clicked_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))`)
        .run(uuid(), product.id, market, sourcePage, device, ua, sourcePage);
      db.prepare(`INSERT INTO amazon_clicks (id, product_id, store, country, created_at)
        VALUES (?, ?, ?, ?, datetime('now'))`)
        .run(uuid(), product.id, store,product.global_market_scope==='us_only'&&!detectedCountry(visitor)?'Unknown':visitor.country);

      // Update counters
      db.prepare('UPDATE products SET click_count = click_count + 1 WHERE id = ?').run(product.id);
      if (market === 'india') {
        db.prepare('UPDATE products SET india_click_count = india_click_count + 1 WHERE id = ?').run(product.id);
      } else {
        db.prepare('UPDATE products SET global_click_count = global_click_count + 1 WHERE id = ?').run(product.id);
      }

      // The click is recorded above; the LINK also has to record it. An Admitad
      // deeplink without a subid credits the account but leaves the report
      // unable to say which product earned the click (owner, 2026-12-04).
      const trackedUrl = withAffiliateTracking(redirectUrl, product.slug);
      const response = NextResponse.redirect(safeOutboundUrl(trackedUrl) || redirectUrl, 302);
      response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      response.headers.set('Pragma', 'no-cache');
      response.headers.set('Expires', '0');
      return response;
    }
  }

  // Try affiliate_links table
  const link = db.prepare('SELECT * FROM affiliate_links WHERE slug = ? AND is_active = 1').get(slug) as any;
  if (link) {
    // Direct legacy alias must not expose a staged US-only draft.
    if(link.product_id&&db.prepare("SELECT id FROM products WHERE id=? AND global_market_scope='us_only'").get(link.product_id))
      return NextResponse.json({error:'This regional merchant offer is not published.'},{status:404,headers:{'Cache-Control':'no-store'}});
    const safeDestination = safeOutboundUrl(link.destination_url);
    if (safeDestination) {
      const dest = new URL(safeDestination);
      const trackingValues: Array<[string, unknown, number]> = [
        ['utm_source', link.utm_source, 100],
        ['utm_medium', link.utm_medium, 100],
        ['utm_campaign', link.utm_campaign, 150],
      ];
      for (const [key, value, max] of trackingValues) {
        if (typeof value === 'string' && value.trim() && value.length <= max) {
          dest.searchParams.set(key, value.trim());
        }
      }

      const device = /mobile/i.test(ua) ? 'mobile' : /tablet/i.test(ua) ? 'tablet' : 'desktop';
      db.prepare(`INSERT INTO affiliate_clicks (id, link_id, product_id, destination_type, source_page, device, clicked_at)
        VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`)
        .run(uuid(), link.id, link.product_id, link.destination_type || destination, sourcePage, device);
      db.prepare('UPDATE affiliate_links SET click_count = click_count + 1 WHERE id = ?').run(link.id);

      const response = NextResponse.redirect(dest.toString(), 302);
      response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      response.headers.set('Pragma', 'no-cache');
      response.headers.set('Expires', '0');
      return response;
    }
    // Keep the redirect endpoint fail-safe: an invalid stored destination
    // behaves like a missing link and is not counted as an outbound click.
  }

  const fallback = NextResponse.redirect(new URL('/', req.url));
  fallback.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  return fallback;
}
