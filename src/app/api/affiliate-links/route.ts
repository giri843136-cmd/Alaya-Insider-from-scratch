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
  if (slug.length < 2 || slug.length > 100 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    return NextResponse.json({ error: 'Slug must be 2–100 lowercase letters or numbers separated by single hyphens.' }, { status: 400 });
  }

  const destinationUrl = safeOutboundUrl(body.destination_url);
  if (!destinationUrl || destinationUrl.length > 2048) {
    return NextResponse.json({ error: 'Destination must be an absolute HTTP or HTTPS URL without embedded credentials (max 2048 characters).' }, { status: 400 });
  }

  const hasControlCharacters = (value: string): boolean =>
    Array.from(value).some((character) => {
      const code = character.charCodeAt(0);
      return code <= 0x1f || code === 0x7f;
    });
  const optionalText = (value: unknown, max: number): string | null => {
    if (value === undefined || value === null) return '';
    if (typeof value !== 'string' || hasControlCharacters(value)) return null;
    const clean = value.trim();
    if (clean.length > max) return null;
    return clean;
  };
  const marketplace = optionalText(body.marketplace, 100);
  const affiliateNetwork = optionalText(body.affiliate_network, 100);
  const trackingId = optionalText(body.tracking_id, 150);
  const utmSource = optionalText(body.utm_source, 100);
  const utmMedium = optionalText(body.utm_medium, 100);
  const utmCampaign = optionalText(body.utm_campaign, 150);
  if ([marketplace, affiliateNetwork, trackingId, utmSource, utmMedium, utmCampaign].includes(null)) {
    return NextResponse.json({ error: 'Marketplace, network, tracking and UTM fields must be text within their length limits and contain no control characters.' }, { status: 400 });
  }

  const destinationType = body.destination_type === undefined || body.destination_type === null
    ? 'global'
    : body.destination_type;
  if (typeof destinationType !== 'string' || !['global', 'india', 'us'].includes(destinationType)) {
    return NextResponse.json({ error: 'destination_type must be global, india or us.' }, { status: 400 });
  }

  const productIdValue = optionalText(body.product_id, 128);
  if (productIdValue === null) {
    return NextResponse.json({ error: 'product_id must be a product ID or empty, with no control characters.' }, { status: 400 });
  }
  const productId = productIdValue || null;
  if (productId && !getDb().prepare('SELECT id FROM products WHERE id = ? AND deleted_at IS NULL').get(productId)) {
    return NextResponse.json({ error: 'The selected product does not exist or is deleted.' }, { status: 400 });
  }
  if (body.is_active !== undefined && typeof body.is_active !== 'boolean') {
    return NextResponse.json({ error: 'is_active must be true or false.' }, { status: 400 });
  }

  const db = getDb();
  const id = uuid();
  try {
    db.prepare(`INSERT INTO affiliate_links (
        id, product_id, slug, destination_url, destination_type, marketplace, affiliate_network,
        tracking_id, utm_source, utm_medium, utm_campaign, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(
        id,
        productId,
        slug,
        destinationUrl,
        destinationType,
        marketplace,
        affiliateNetwork,
        trackingId,
        utmSource,
        utmMedium,
        utmCampaign,
        body.is_active === false ? 0 : 1,
      );
  } catch (error) {
    const detail = error instanceof Error ? error.message : '';
    const metadata = error && typeof error === 'object' ? error as Record<string, unknown> : {};
    const code = typeof metadata.code === 'string' ? metadata.code : '';
    const constraint = typeof metadata.constraint === 'string' ? metadata.constraint : '';
    const detailLower = detail.toLowerCase();
    const constraintLower = constraint.toLowerCase();
    const uniqueViolation = code === 'SQLITE_CONSTRAINT_UNIQUE' || code === '23505';
    const duplicateSlug =
      (uniqueViolation && (
        constraintLower.includes('affiliate_links_slug') ||
        detailLower.includes('affiliate_links.slug') ||
        detailLower.includes('key (slug)=')
      )) ||
      detailLower.includes('unique constraint failed: affiliate_links.slug');
    if (duplicateSlug) {
      return NextResponse.json({ error: 'That affiliate slug is already in use.' }, { status: 409 });
    }
    console.error('Affiliate link create failed:', code || (error instanceof Error ? error.name : 'unknown'));
    return NextResponse.json({ error: 'Affiliate link could not be saved.' }, { status: 500 });
  }

  invalidateContent('product');
  return NextResponse.json({ id }, { status: 201 });
}
