import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import {detectedCountry,regionalCatalogueSql} from '@/lib/global-market-scope';
import {resolveVisitorStore} from '@/lib/geo';
import { publicProduct } from '@/lib/public-product';
import { v4 as uuid } from 'uuid';
import slugify from 'slugify';
import { invalidateContent } from '@/lib/revalidate';

// Public allow-list for brand rows (same policy as products: seo fields only,
// no internal ids or audit columns).
const BRAND_PUBLIC_FIELDS = [
  'name', 'slug', 'description', 'logo', 'website_url', 'is_featured',
  'seo_title', 'seo_description', 'product_count',
];

export async function GET(req:NextRequest) {
  const region=regionalCatalogueSql(req?detectedCountry(resolveVisitorStore(req.headers)):null);
  ensureDbReady();
  const db = getDb();
  const brands = db.prepare(`
    SELECT b.*,
      (SELECT COUNT(*) FROM products p WHERE p.brand_id = b.id AND p.status = 'published' AND p.deleted_at IS NULL${region}) as product_count
    FROM brands b
    ORDER BY b.name ASC
  `).all();
  return NextResponse.json({ brands: brands.map((b: any) => publicProduct(b, BRAND_PUBLIC_FIELDS)) },{headers:{'Cache-Control':'private, no-store'}});
}

export async function POST(req: NextRequest) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.products)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const data = await req.json();
    if (!data.name || !data.name.trim()) {
      return NextResponse.json({ error: 'Brand name is required' }, { status: 400 });
    }
    const db = getDb();
    const id = uuid();
    const slug = data.slug || slugify(data.name.trim(), { lower: true, strict: true });

    // Check slug uniqueness
    const existing = db.prepare('SELECT id FROM brands WHERE slug = ?').get(slug);
    if (existing) {
      return NextResponse.json({ error: 'A brand with this URL slug already exists' }, { status: 400 });
    }

    db.prepare(`INSERT INTO brands (id, name, slug, logo, description, website_url, is_featured, seo_title, seo_description) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, data.name.trim(), slug, data.logo || '', data.description || '', data.website_url || '', data.is_featured ? 1 : 0, data.seo_title || '', data.seo_description || '');

    invalidateContent('brand');
    return NextResponse.json({ id, slug }, { status: 201 });
  } catch (e: any) {
    console.error('Brand create error:', e);
    return NextResponse.json({ error: 'Failed to create brand' }, { status: 500 });
  }
}
