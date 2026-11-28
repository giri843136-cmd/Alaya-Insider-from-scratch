import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { v4 as uuid } from 'uuid';
import { invalidateContent } from '@/lib/revalidate';
import { safeOutboundUrl } from '@/lib/outbound-url';

const DESTINATION_TYPES = new Set(['global', 'india', 'us']);
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function boundedText(value: unknown, field: string, max: number): { value: string; error?: string } {
  if (value === undefined || value === null) return { value: '' };
  if (typeof value !== 'string') return { value: '', error: `${field} must be text.` };
  const clean = value.trim();
  if (clean.length > max || /[\u0000-\u001f\u007f]/.test(clean)) {
    return { value: '', error: `${field} must be ${max} characters or fewer and contain no control characters.` };
  }
  return { value: clean };
}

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

  return NextResponse.json({ links }, { headers: { 'Cache-Control': 'no-store' } });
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

  const slugResult = boundedText(body.slug, 'Slug', 80);
  if (slugResult.error) return NextResponse.json({ error: slugResult.error }, { status: 400 });
  const slug = slugResult.value.toLowerCase();
  if (slug.length < 2 || !SLUG_RE.test(slug)) {
    return NextResponse.json({ error: 'Slug must be 2–80 lowercase letters, numbers and single hyphens.' }, { status: 400 });
  }

  const rawDestination = boundedText(body.destination_url, 'Destination URL', 2048);
  if (rawDestination.error) return NextResponse.json({ error: rawDestination.error }, { status: 400 });
  const destinationUrl = safeOutboundUrl(rawDestination.value);
  if (!destinationUrl) {
    return NextResponse.json({ error: 'Destination URL must be a valid absolute HTTP or HTTPS URL without embedded credentials.' }, { status: 400 });
  }

  const rawDestinationType = body.destination_type === undefined ? 'global' : body.destination_type;
  if (typeof rawDestinationType !== 'string' || !DESTINATION_TYPES.has(rawDestinationType)) {
    return NextResponse.json({ error: 'Destination type must be global, india or us.' }, { status: 400 });
  }

  const productIdResult = boundedText(body.product_id, 'Product ID', 128);
  if (productIdResult.error) return NextResponse.json({ error: productIdResult.error }, { status: 400 });
  const productId = productIdResult.value || null;

  const fields: Record<string, string> = {};
  for (const [field, max] of [
    ['marketplace', 80],
    ['affiliate_network', 80],
    ['tracking_id', 180],
    ['utm_source', 100],
    ['utm_medium', 100],
    ['utm_campaign', 160],
  ] as const) {
    const result = boundedText(body[field], field, max);
    if (result.error) return NextResponse.json({ error: result.error }, { status: 400 });
    fields[field] = result.value;
  }

  const isActive = body.is_active === undefined ? true : body.is_active;
  if (typeof isActive !== 'boolean') {
    return NextResponse.json({ error: 'is_active must be true or false.' }, { status: 400 });
  }

  const db = getDb();
  if (productId) {
    const product = db.prepare('SELECT id FROM products WHERE id = ? AND deleted_at IS NULL').get(productId);
    if (!product) return NextResponse.json({ error: 'The selected product does not exist or has been deleted.' }, { status: 400 });
  }

  const id = uuid();
  try {
    db.prepare(`INSERT INTO affiliate_links
      (id, product_id, slug, destination_url, destination_type, marketplace, affiliate_network,
       tracking_id, utm_source, utm_medium, utm_campaign, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(
        id, productId, slug, destinationUrl, rawDestinationType,
        fields.marketplace, fields.affiliate_network, fields.tracking_id,
        fields.utm_source, fields.utm_medium, fields.utm_campaign, isActive ? 1 : 0,
      );
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (/UNIQUE constraint failed:\s*affiliate_links\.slug/i.test(message)) {
      return NextResponse.json({ error: 'That affiliate slug is already in use.' }, { status: 409 });
    }
    console.error('Affiliate link create failed:', error instanceof Error ? error.name : 'unknown');
    return NextResponse.json({ error: 'Affiliate link could not be saved.' }, { status: 500 });
  }

  invalidateContent('product');
  return NextResponse.json({ id }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
}
