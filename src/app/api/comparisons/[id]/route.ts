import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { invalidateContent } from '@/lib/revalidate';

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  // GATE FIRST (WAVE 0.5b convention): this handler serves COMPLETE rows —
  // including drafts — so an unauthenticated caller must get 401 before any
  // row-lookup signal. The public /compare/[slug] PAGE renders published
  // comparisons directly from the DB; it never calls this API.
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.collections || user.permissions.products)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  ensureDbReady();
  const { id } = await params;
  const db = getDb();
  const comparison = db.prepare('SELECT * FROM comparisons WHERE id = ? OR slug = ?').get(id, id) as any;
  if (!comparison) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const productIds = JSON.parse(comparison.product_ids || '[]');
  const products = productIds.length
    ? db.prepare(`
        SELECT p.*, b.name as brand_name, b.slug as brand_slug
        FROM products p LEFT JOIN brands b ON p.brand_id = b.id
        WHERE p.id IN (${productIds.map(() => '?').join(',')})
      `).all(...productIds)
    : [];

  return NextResponse.json({
    comparison: { ...comparison, product_ids: productIds, comparison_fields: JSON.parse(comparison.comparison_fields || '[]') },
    products: products.map((p: any) => ({
      ...p,
      benefits: JSON.parse(p.benefits || '[]'),
      pros: JSON.parse(p.pros || '[]'),
      cons: JSON.parse(p.cons || '[]'),
    })),
  });
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.collections || user.permissions.products)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;
  let data: any;
  try {
    data = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  if (!data?.title || typeof data.title !== 'string' || !data.title.trim()) {
    return NextResponse.json({ error: 'Comparison title is required' }, { status: 400 });
  }
  const db = getDb();
  const existing = db.prepare('SELECT id, slug FROM comparisons WHERE id = ?').get(id) as { id: string; slug: string } | undefined;
  if (!existing) return NextResponse.json({ error: 'Comparison not found' }, { status: 404 });
  const slug = typeof data.slug === 'string' && data.slug.trim() ? data.slug.trim() : existing.slug;
  db.prepare(`UPDATE comparisons SET title=?, slug=?, description=?, product_ids=?, comparison_fields=?, status=?, seo_title=?, seo_description=?, updated_at=datetime('now') WHERE id=?`)
    .run(data.title.trim(), slug, data.description||'', JSON.stringify(data.product_ids||[]),
      JSON.stringify(data.comparison_fields||[]), data.status||'draft', data.seo_title||'', data.seo_description||'', id);
  invalidateContent('comparison');
  return NextResponse.json({ success: true });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.collections || user.permissions.products)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;
  const db = getDb();
  const existing = db.prepare('SELECT id FROM comparisons WHERE id = ?').get(id);
  if (!existing) return NextResponse.json({ error: 'Comparison not found' }, { status: 404 });
  db.prepare('DELETE FROM comparisons WHERE id = ?').run(id);
  invalidateContent('comparison');
  return NextResponse.json({ success: true });
}
