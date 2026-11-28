import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { v4 as uuid } from 'uuid';
import { safeOutboundUrl } from '@/lib/outbound-url';

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  ensureDbReady();
  const { slug } = await params;
  const destination = new URL(req.url).searchParams.get('destination') === 'india' ? 'india' : 'global';
  const db = getDb();

  // Try product slug — only published products may generate affiliate traffic
  const product = db.prepare("SELECT * FROM products WHERE slug = ? AND status = 'published' AND deleted_at IS NULL").get(slug) as any;
  if (product) {
    const ua = req.headers.get('user-agent') || '';
    const device = /mobile/i.test(ua) ? 'mobile' : /tablet/i.test(ua) ? 'tablet' : 'desktop';
    const referer = req.headers.get('referer') || '';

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
    const candidates = destination === 'india'
      ? [product.india_affiliate_url, product.global_affiliate_url, product.affiliate_url]
      : [product.global_affiliate_url, product.affiliate_url];
    const redirectUrl = candidates.map(safeOutboundUrl).find(Boolean) || '';

    if (redirectUrl) {
      // Track click with destination type — only when we really send them away.
      db.prepare(`INSERT INTO affiliate_clicks (id, product_id, destination_type, source_page, device, user_agent, referrer, clicked_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))`)
        .run(uuid(), product.id, destination, referer, device, ua.substring(0, 200), referer);

      // Update counters
      db.prepare('UPDATE products SET click_count = click_count + 1 WHERE id = ?').run(product.id);
      if (destination === 'india') {
        db.prepare('UPDATE products SET india_click_count = india_click_count + 1 WHERE id = ?').run(product.id);
      } else {
        db.prepare('UPDATE products SET global_click_count = global_click_count + 1 WHERE id = ?').run(product.id);
      }

      const response = NextResponse.redirect(redirectUrl, 302);
      response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      response.headers.set('Pragma', 'no-cache');
      response.headers.set('Expires', '0');
      return response;
    }
  }

  // Try affiliate_links table
  const link = db.prepare('SELECT * FROM affiliate_links WHERE slug = ? AND is_active = 1').get(slug) as any;
  if (link) {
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

      const ua = req.headers.get('user-agent') || '';
      const device = /mobile/i.test(ua) ? 'mobile' : /tablet/i.test(ua) ? 'tablet' : 'desktop';
      db.prepare(`INSERT INTO affiliate_clicks (id, link_id, product_id, destination_type, source_page, device, clicked_at)
        VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`)
        .run(uuid(), link.id, link.product_id, link.destination_type || destination, req.headers.get('referer') || '', device);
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
