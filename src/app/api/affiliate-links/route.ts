import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { v4 as uuid } from 'uuid';
import { invalidateContent } from '@/lib/revalidate';
import { safeOutboundUrl } from '@/lib/outbound-url';

export async function GET() {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.products)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const links = getDb().prepare(`
    SELECT al.*, p.name as product_name, p.slug as product_slug
    FROM affiliate_links al
    LEFT JOIN products p ON al.product_id = p.id
    ORDER BY al.created_at DESC
  `).all();

  return NextResponse.json({ links });
}

export async function POST(req: NextRequest) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.products)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let data: unknown;
  try {
    data = await req.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON.' }, { status: 400 });
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return NextResponse.json({ error: 'Request body must be a JSON object.' }, { status: 400 });
  }

  const body = data as Record<string, unknown>;
  const slug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : '';
  if (!/^[a-z0-9][a-z0-9-]{1,99}$/.test(slug)) {
    return NextResponse.json({ error: 'Slug must contain 2–100 lowercase letters, numbers or hyphens.' }, { status: 400 });
  }

  const destinationUrl = safeOutboundUrl(body.destination_url);
  if (!destinationUrl || destinationUrl.length > 2048) {
    return NextResponse.json({ error: 'Destination must be an absolute HTTP or HTTPS URL without embedded credentials (max 2048 characters).' }, { status: 400 });
  }

  const optionalText = (value: unknown, max: number, field: string): string | null => {
    if (value === undefined || value === null || value === '') return '';
    if (typeof value !== 'string' || value.trim().length > max) return null;
    return value.trim();
  };
  const marketplace = optionalText(body.marketplace, 100, 'marketplace');
  const affiliateNetwork = optionalText(body.affiliate_network, 100, 'affiliate_network');
  const trackingId = optionalText(body.tracking_id, 150, 'tracking_id');
  const utmSource = optionalText(body.utm_source, 100, 'utm_source');
  const utmMedium = optionalText(body.utm_medium, 100, 'utm_medium');
  const utmCampaign = optionalText(body.utm_campaign, 150, 'utm_campaign');
  if ([marketplace, affiliateNetwork, trackingId, utmSource, utmMedium, utmCampaign].includes(null)) {
    return NextResponse.json({ error: 'Marketplace, network, tracking and UTM fields must be text within their length limits.' }, { status: 400 });
  }

  const productId = body.product_id === undefined || body.product_id === null || body.product_id === ''
    ? null
    : typeof body.product_id === 'string' && body.product_id.trim()
      ? body.product_id.trim()
      : undefined;
  if (productId === undefined) {
    return NextResponse.json({ error: 'product_id must be a product ID or empty.' }, { status: 400 });
  }
  if (productId && !getDb().prepare('SELECT id FROM products WHERE id = ? AND deleted_at IS NULL').get(productId)) {
    return NextResponse.json({ error: 'The selected product does not exist or is deleted.' }, { status: 400 });
  }
  if (body.is_active !== undefined && typeof body.is_active !== 'boolean') {
    return NextResponse.json({ error: 'is_active must be true or false.' }, { status: 400 });
  }

  const db = getDb();
  const id = uuid();
  db.prepare(`INSERT INTO affiliate_links (
      id, product_id, slug, destination_url, marketplace, affiliate_network,
      tracking_id, utm_source, utm_medium, utm_campaign, is_active
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(
      id,
      productId,
      slug,
      destinationUrl,
      marketplace,
      affiliateNetwork,
      trackingId,
      utmSource,
      utmMedium,
      utmCampaign,
      body.is_active === false ? 0 : 1,
    );

  invalidateContent('product');
  return NextResponse.json({ id }, { status: 201 });
}
