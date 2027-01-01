import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import {detectedCountry,regionalCatalogueSql} from '@/lib/global-market-scope';
import {resolveVisitorStore} from '@/lib/geo';
import { publicProduct } from '@/lib/public-product';
import { normalizeImageSource } from '@/lib/image-provenance';
import { v4 as uuid } from 'uuid';
import slugify from 'slugify';
import { invalidateContent } from '@/lib/revalidate';
import { invalidateSearchIndex } from '@/lib/search-index';
import { withoutParkedSubtree } from '@/lib/parked-subtree';

// TASK 26: public allow-list — NO internal id, NO parent_id, NO sort_order.
// Consumers key and filter by slug; the /api/products?category= filter is
// slug-based, so nothing public needs the internal ids.
const CATEGORY_PUBLIC_FIELDS = [
  'name', 'slug', 'description', 'image', 'is_featured', 'seo_title',
  'seo_description', 'product_count', 'parent_name',
];

// Admin variant (session-gated ?admin=true): full rows for the admin tree
// and the ProductEditor selects (they POST/PUT parent_id and sort_order).
// UNIT AG: image_source rides the admin projection (the provenance column the
// editor edits) — the PUBLIC projection never carries it.
const CATEGORY_ADMIN_FIELDS = [
  'id', 'name', 'slug', 'description', 'image', 'parent_id', 'sort_order',
  'is_featured', 'seo_title', 'seo_description', 'product_count', 'parent_name',
  'image_source',
  // 2026-11-21 — OWNER BUG ("I can't adjust images in Art Studio"), reproduced
  // live: Art Studio's PUT wrote banner_image into the row (verified straight
  // from data/alaya.db), the response said 200 / {"success":true}, and the very
  // next GET came back WITHOUT the column — because this admin projection is an
  // allow-list and never listed the banner slots. The studio's draft therefore
  // had no banner, the slot painted empty, and the owner was told to upload the
  // same picture again and again. A column a handler writes and the panel
  // reads has to be in the projection; nothing here is public (the PUBLIC
  // projection below is untouched, so these still never reach a storefront
  // payload).
  'banner_image', 'banner_image_mobile', 'banner_focus',
  // The admin category editor toggles this; the panel could not round-trip it.
  'show_in_nav',
  // Products are assigned to both their L2 and L3 category, so the plain
  // product_count double-counts across a subtree. own_product_count assigns
  // each product to its deepest node (L3 when set, else L2) so the admin tree
  // can sum a branch without duplicates.
  'own_product_count',
];

/**
 * Build the category tree from RAW rows (structure needs parent_id), then
 * project each node through the allow-list — so the tree shape is correct
 * in both modes while the public mode strips the internal fields.
 */
function buildProjectedTree(rows: any[], fields: readonly string[]): any[] {
  const map = new Map<string, { row: any; children: any[] }>();
  rows.forEach((c) => map.set(c.id, { row: c, children: [] }));
  const roots: { row: any; children: any[] }[] = [];
  rows.forEach((c) => {
    const node = map.get(c.id)!;
    if (c.parent_id && map.has(c.parent_id)) {
      map.get(c.parent_id)!.children.push(node);
    } else if (!c.parent_id) {
      roots.push(node);
    }
  });
  const projectNode = (n: { row: any; children: { row: any; children: any[] }[] }): any => ({
    ...publicProduct(n.row, fields),
    children: n.children.map(projectNode),
  });
  return roots.map(projectNode);
}

export async function GET(req: NextRequest) {
  ensureDbReady();
  const db = getDb();
  const url = new URL(req.url);
  const flat = url.searchParams.get('flat') === 'true';
  const featured = url.searchParams.get('featured');

  // TASK 26: ?admin=true serves FULL rows (id/parent_id/sort_order/...) but
  // only to a valid session — anonymous callers get the projected public
  // shape and can never enumerate internal ids.
  const wantsAdmin = url.searchParams.get('admin') === 'true' || url.searchParams.get('admin') === '1';
  if (wantsAdmin) {
    const user = await getAuthUser();
    if (!user || !(user.permissions.all || user.permissions.products || user.permissions.products_content)) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    // The product editor needs only taxonomy relationships, not two separate
    // per-category product-count queries across the live catalogue.
    if (flat && url.searchParams.get('options') === '1') {
      return NextResponse.json({categories:db.prepare(
        'SELECT id,name,slug,parent_id,sort_order FROM categories ORDER BY sort_order ASC,name ASC,id ASC'
      ).all()},{headers:{'Cache-Control':'no-store'}});
    }
  }
  const fields = wantsAdmin ? CATEGORY_ADMIN_FIELDS : CATEGORY_PUBLIC_FIELDS;
  const region=wantsAdmin?'':regionalCatalogueSql(detectedCountry(resolveVisitorStore(req.headers)));

  let where = '';
  const params: any[] = [];

  if (featured === 'true') {
    where = 'WHERE is_featured = 1';
  }

  const categories = db.prepare(`
    SELECT c.*,
      (SELECT COUNT(*) FROM products p WHERE (p.category_id = c.id OR p.subcategory_id = c.id) AND p.status = 'published' AND p.deleted_at IS NULL${region}) as product_count,
      (SELECT COUNT(*) FROM products p WHERE (p.subcategory_id = c.id OR (p.subcategory_id IS NULL AND p.category_id = c.id)) AND p.status = 'published' AND p.deleted_at IS NULL${region}) as own_product_count,
      pc.name as parent_name
    FROM categories c
    LEFT JOIN categories pc ON c.parent_id = pc.id
    ${where}
    ORDER BY c.sort_order ASC, c.name ASC
  `).all(...params) as any[];

  // OWNER QUESTION, answered 2026-12-01 ("does every page pass?"): the parked
  // anchor is STORAGE, not a department — the storefront never links it and
  // /category/__parked-legacy__ correctly 404s — but this public projection was
  // still handing it (and its 25 legacy children) to anyone who asked, so any
  // client reading /api/categories could see internal bookkeeping labelled
  // "Legacy Storage (Parked)". The admin projection keeps it (the tree editor
  // needs the truth); the public one drops the subtree, exactly as the
  // storefront does.
  const visible = wantsAdmin ? categories : withoutParkedSubtree(categories);

  if (flat) {
    return NextResponse.json(
      { categories: visible.map((c: any) => publicProduct(c, fields)) },
      { headers: { 'Cache-Control': wantsAdmin ? 'no-store' : 'private, no-store' } },
    );
  }

  return NextResponse.json(
    { categories: buildProjectedTree(visible, fields) },
    { headers: { 'Cache-Control': wantsAdmin ? 'no-store' : 'private, no-store' } },
  );
}

export async function POST(req: NextRequest) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.products)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const data = await req.json();
    if (!data.name || !data.name.trim()) {
      return NextResponse.json({ error: 'Category name is required' }, { status: 400 });
    }
    const db = getDb();
    const id = uuid();
    const slug = data.slug || slugify(data.name.trim(), { lower: true, strict: true });

    const existing = db.prepare('SELECT id FROM categories WHERE slug = ?').get(slug);
    if (existing) return NextResponse.json({ error: 'Category slug already exists' }, { status: 400 });

    db.prepare(`
      INSERT INTO categories (id, name, slug, description, image, parent_id, sort_order, is_featured, seo_title, seo_description, image_source)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, data.name.trim(), slug, data.description || '', data.image || '',
      data.parent_id || null, data.sort_order || 0, data.is_featured ? 1 : 0,
      data.seo_title || '', data.seo_description || '',
      // UNIT AG: provenance recorded at the write path; '' = UNVERIFIED.
      normalizeImageSource(data.image_source));

    invalidateSearchIndex();
    invalidateContent('category', { extra: ['/categories', '/products'] });
    return NextResponse.json({ id, slug }, { status: 201 });
  } catch (e: any) {
    console.error('Category create error:', e);
    return NextResponse.json({ error: 'Failed to create category' }, { status: 500 });
  }
}
