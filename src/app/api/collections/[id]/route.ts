import { listingPhoto } from '@/lib/supplier-photo-lookup';
import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { invalidateContent } from '@/lib/revalidate';
import {detectedCountry,regionalCatalogueSql} from '@/lib/global-market-scope';
import {resolveVisitorStore} from '@/lib/geo';
import { publicProduct } from '@/lib/public-product';

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  ensureDbReady();
  const { id } = await params;
  const db = getDb();
  const user = await getAuthUser();
  const canReadAdmin = Boolean(user && (user.permissions.all || user.permissions.collections || user.permissions.products));
  let isAdminNamespace = false;
  try {
    isAdminNamespace = new URL(req.url).pathname.startsWith('/api/admin/');
  } catch { /* relative or test URL */ }
  if (isAdminNamespace && !canReadAdmin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const collection = db.prepare(
    canReadAdmin
      ? 'SELECT * FROM collections WHERE id = ? OR slug = ?'
      : 'SELECT * FROM collections WHERE (id = ? OR slug = ?) AND is_active = 1',
  ).get(id, id) as any;
  if (!collection) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const region=canReadAdmin?'':regionalCatalogueSql(detectedCountry(resolveVisitorStore(req.headers)));
  const products = db.prepare(`
    SELECT p.*, b.name as brand_name, b.slug as brand_slug,
           c.name as category_name, c.slug as category_slug
    FROM collection_products cp
    JOIN products p ON cp.product_id = p.id
    LEFT JOIN brands b ON p.brand_id = b.id
    LEFT JOIN categories c ON p.category_id = c.id
    WHERE cp.collection_id = ? AND p.status = 'published' AND p.deleted_at IS NULL${region}
    ORDER BY cp.sort_order ASC
  `).all(collection.id) as any[];

  if (canReadAdmin) {
    return NextResponse.json({ collection, products }, { headers: { 'Cache-Control': 'no-store' } });
  }

  return NextResponse.json({
    collection: {
      id: collection.id,
      name: collection.name,
      slug: collection.slug,
      description: collection.description,
      cover_image: collection.cover_image,
      seo_title: collection.seo_title,
      seo_description: collection.seo_description,
    },
    products: products.map(listingPhoto(db)).map((p) => publicProduct(p, ['id', 'brand_slug', 'category_slug'])),
  },{headers:{'Cache-Control':'private, no-store'}});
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
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }
  if (!data?.name || typeof data.name !== 'string' || !data.name.trim()) {
    return NextResponse.json({ error: 'A collection needs a name.' }, { status: 400 });
  }
  if (data.product_ids !== undefined && !Array.isArray(data.product_ids)) {
    return NextResponse.json({ error: 'product_ids must be an array.' }, { status: 400 });
  }
  const db = getDb();
  const existing = db.prepare('SELECT id, slug FROM collections WHERE id = ?').get(id) as { id: string; slug: string } | undefined;
  if (!existing) {
    return NextResponse.json({ error: 'Collection not found.' }, { status: 404 });
  }

  const slug = typeof data.slug === 'string' && data.slug.trim() ? data.slug.trim() : existing.slug;
  try {
    db.transaction(() => {
      db.prepare(`UPDATE collections SET name=?, slug=?, description=?, cover_image=?, sort_order=?, is_active=?, seo_title=?, seo_description=?, updated_at=datetime('now') WHERE id=?`)
        .run(data.name.trim(), slug, data.description||'', data.cover_image||'', data.sort_order||0, data.is_active!==false?1:0, data.seo_title||'', data.seo_description||'', id);

      if (Array.isArray(data.product_ids)) {
        db.prepare('DELETE FROM collection_products WHERE collection_id = ?').run(id);
        const stmt = db.prepare('INSERT INTO collection_products (collection_id, product_id, sort_order) VALUES (?, ?, ?)');
        data.product_ids.forEach((pid: string, i: number) => stmt.run(id, pid, i));
        // A HAND-EDIT TAKES OWNERSHIP (owner 2026-12-11).
        try {
          db.prepare("UPDATE collections SET rule_json = '' WHERE id = ?").run(id);
        } catch {
          /* older database without the column: the members are still saved */
        }
      }
    })();
  } catch (e: any) {
    const msg = String(e?.message || '');
    if (msg.includes('UNIQUE')) {
      return NextResponse.json({ error: `The URL slug “${slug}” is already used by another collection.` }, { status: 409 });
    }
    if (msg.includes('FOREIGN KEY')) {
      return NextResponse.json({ error: 'One or more selected products no longer exist.' }, { status: 400 });
    }
    throw e;
  }

  invalidateContent('collection');
  return NextResponse.json({ success: true });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.collections || user.permissions.products)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;
  const db = getDb();
  const existing = db.prepare('SELECT id FROM collections WHERE id = ?').get(id);
  if (!existing) {
    return NextResponse.json({ error: 'Collection not found.' }, { status: 404 });
  }
  db.transaction(() => {
    db.prepare('DELETE FROM collection_products WHERE collection_id = ?').run(id);
    db.prepare('DELETE FROM collections WHERE id = ?').run(id);
  })();
  invalidateContent('collection');
  return NextResponse.json({ success: true });
}
