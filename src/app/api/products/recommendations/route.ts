import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { rateLimit, getClientIP } from '@/lib/rate-limit';

/** Category-based suggestions from recently viewed live products, never purchase claims. */
export async function GET(req: NextRequest) {
  if (!rateLimit(`recommendations:${getClientIP(req)}`, 60, 60000).allowed) return NextResponse.json({ products: [] }, { status: 429 });
  const slugs = Array.from(new Set((new URL(req.url).searchParams.get('slugs') || '').split(',').filter(s => /^[a-z0-9-]{1,120}$/.test(s)))).slice(0, 12);
  if (!slugs.length) return NextResponse.json({ products: [] });
  ensureDbReady();
  const db = getDb();
  const marks = slugs.map(() => '?').join(',');
  const products = db.prepare(`SELECT p.slug, p.name, p.primary_image, b.name AS brand_name, c.name AS category_name
    FROM products p LEFT JOIN brands b ON b.id = p.brand_id LEFT JOIN categories c ON c.id = p.category_id
    WHERE p.status = 'published' AND p.deleted_at IS NULL AND p.slug NOT IN (${marks})
      AND p.category_id IN (SELECT category_id FROM products WHERE slug IN (${marks}) AND status = 'published' AND deleted_at IS NULL AND category_id IS NOT NULL)
    ORDER BY p.is_editors_pick DESC, p.created_at DESC, p.id ASC LIMIT 8`).all(...slugs, ...slugs);
  return NextResponse.json({ products }, { headers: { 'Cache-Control': 'private, no-store' } });
}
