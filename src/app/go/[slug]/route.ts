import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { v4 as uuid } from 'uuid';
import { safeOutboundUrl } from '@/lib/outbound-url';
import { rateLimit, getClientIP } from '@/lib/rate-limit';

function safeReferrerPath(req: NextRequest): string {
  const raw = req.headers.get('referer');
  if (!raw) return '';
  try {
    const referrer = new URL(raw);
    return referrer.origin === req.nextUrl.origin
      ? referrer.pathname.slice(0, 500)
      : '';
  } catch {
    return '';
  }
}

function redirectResponse(destination: string): NextResponse {
  const response = NextResponse.redirect(destination, 302);
  response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  response.headers.set('Pragma', 'no-cache');
  response.headers.set('Expires', '0');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  return response;
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  ensureDbReady();

  // Public redirect endpoint writes attribution rows and counters. Bound it
  // independently of the UI so bots cannot inflate commissions/click metrics
  // without using the site. The SQLite limiter is shared by Hostinger workers.
  const rl = rateLimit(`affiliate-redirect:${getClientIP(req)}`, 120, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many redirects. Please try again shortly.' },
      { status: 429, headers: { 'Retry-After': '60', 'Cache-Control': 'no-store' } },
    );
  }

  const { slug } = await params;
  const query = new URL(req.url).searchParams;
  const destinationType = query.get('destination') === 'india' ? 'india' : 'global';
  const db = getDb();
  const ua = (req.headers.get('user-agent') || '').slice(0, 200);
  const device = /mobile/i.test(ua) ? 'mobile' : /tablet/i.test(ua) ? 'tablet' : 'desktop';
  const sourcePage = safeReferrerPath(req);

  // Try product slug — only published products may generate affiliate traffic.
  const product = db.prepare(
    "SELECT * FROM products WHERE slug = ? AND status = 'published' AND deleted_at IS NULL"
  ).get(slug) as any;

  if (product) {
    const candidates = destinationType === 'india'
      ? [product.india_affiliate_url, product.global_affiliate_url, product.affiliate_url]
      : [product.global_affiliate_url, product.affiliate_url];
    const redirectUrl = candidates.map(safeOutboundUrl).find(Boolean) || '';

    // Validate first. Invalid or legacy-dangerous rows never generate a click.
    if (redirectUrl) {
      db.prepare(`INSERT INTO affiliate_clicks
        (id, product_id, destination_type, source_page, device, user_agent, referrer, clicked_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))`)
        .run(uuid(), product.id, destinationType, sourcePage, device, ua, sourcePage);

      db.prepare('UPDATE products SET click_count = click_count + 1 WHERE id = ?').run(product.id);
      if (destinationType === 'india') {
        db.prepare('UPDATE products SET india_click_count = india_click_count + 1 WHERE id = ?').run(product.id);
      } else {
        db.prepare('UPDATE products SET global_click_count = global_click_count + 1 WHERE id = ?').run(product.id);
      }

      return redirectResponse(redirectUrl);
    }
  }

  // Try a separately managed affiliate link. A stored URL is untrusted data:
  // older rows may predate the API validator, so validate it again here.
  const link = db.prepare('SELECT * FROM affiliate_links WHERE slug = ? AND is_active = 1').get(slug) as any;
  if (link) {
    const parsed = safeOutboundUrl(link.destination_url);
    if (parsed) {
      const url = new URL(parsed);
      for (const [key, value] of [
        ['utm_source', link.utm_source],
        ['utm_medium', link.utm_medium],
        ['utm_campaign', link.utm_campaign],
      ] as const) {
        if (typeof value === 'string' && value.trim()) url.searchParams.set(key, value.trim().slice(0, 160));
      }

      db.prepare(`INSERT INTO affiliate_clicks
        (id, link_id, product_id, destination_type, source_page, device, clicked_at)
        VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`)
        .run(uuid(), link.id, link.product_id, link.destination_type || destinationType, sourcePage, device);
      db.prepare('UPDATE affiliate_links SET click_count = click_count + 1 WHERE id = ?').run(link.id);

      return redirectResponse(url.toString());
    }
  }

  return redirectResponse(new URL('/', req.nextUrl.origin).toString());
}
