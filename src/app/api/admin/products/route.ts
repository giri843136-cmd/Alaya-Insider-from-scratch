import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { clampInt } from '@/lib/query-int';
import { normalizeSearchInput, searchPattern } from '@/lib/search-input';
import { v4 as uuid } from 'uuid';
import slugify from 'slugify';
import { getPurgedSlug } from '@/lib/product-purge';
import { normalizeImageSource } from '@/lib/image-provenance';
import { recycleDaysLeft } from '@/lib/admin-products-display';
import {
  validateProductDraft,
  validateProductPublish,
  validateReferences,
} from '@/lib/product-write-validation';
import { scanStoredClaims } from '@/lib/claim-flag';
import { invalidateSearchIndex } from '@/lib/search-index';
import { invalidateContent } from '@/lib/revalidate';
import { splitTaxonomy, type TaxonomyNode } from '@/lib/admin-product-taxonomy';

/**
 * WAVE 0.5 (2026-09-19): authenticated product CREATE for the admin editor.
 *
 * ProductEditor.tsx has always POSTed here ("Save Draft" on /admin/products/new)
 * but this module only ever exported GET, so Add-Product answered a bare 405
 * in production. The create logic is ported from the public POST that
 * WAVE 0.5 deleted, with three changes:
 *   1. validation FIRST, with per-field human-readable messages (400),
 *   2. commercial fields are NULL-safe: absent means NULL — never ||0,
 *   3. it lives behind the double gate (middleware 401 + this getAuthUser).
 */
export async function POST(req: NextRequest) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.products)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const data = await req.json();
    const db = getDb();

    // Draft-safety validation: per-field messages, nothing demands prices.
    // requireName: POST creates a row — the name must be present.
    const draft = validateProductDraft(data, { requireName: true });
    if (Object.keys(draft.field_errors).length > 0) {
      return NextResponse.json(
        { error: 'Please fix the highlighted fields', field_errors: draft.field_errors, errors: draft.errors },
        { status: 400 },
      );
    }
    const refErrors = validateReferences(db, data);
    if (Object.keys(refErrors).length > 0) {
      return NextResponse.json(
        { error: 'Please fix the highlighted fields', field_errors: refErrors, errors: Object.values(refErrors) },
        { status: 400 },
      );
    }

    // Server-side publish validation for create-as-published (the editor's
    // Publish button on a NEW product POSTs with status=published). Same
    // blockers as the editor modal and the PUT path — no silent publishes.
    if (data.status === 'published') {
      const blockers = validateProductPublish(data, null);
      if (blockers.length > 0) {
        return NextResponse.json(
          { error: 'Cannot publish', errors: blockers, blockers },
          { status: 422 },
        );
      }
    }

    // UNIT AC3 (V3c, owner ruling 2026-09-28): the SOFT-FLAG scan — stored
    // claim language without basis is ANSWERED (200 + flags), never blocked,
    // never rewritten. The editor renders the amber flag naming field +
    // sentence; the owner rewords in their own time.
    const claimFlags = scanStoredClaims(data);

    const name = String(data.name).trim();
    const id = uuid();
    const slug = data.slug || slugify(name, { lower: true, strict: true });
    if (!slug) {
      return NextResponse.json(
        { error: 'Please fix the highlighted fields', field_errors: { slug: 'Could not generate a valid URL slug from the product name — type one manually' }, errors: ['Could not generate a valid URL slug from the product name — type one manually'] },
        { status: 400 },
      );
    }

    // Slug uniqueness with a field-targeted message.
    // OWNER RULING 2026-09-24: a slug reserved by a PURGE tombstone can
    // never be reused by a future row — that URL has been told "gone"
    // permanently.
    if (getPurgedSlug(slug)) {
      return NextResponse.json(
        { error: 'Please fix the highlighted fields', field_errors: { slug: 'This URL slug was permanently deleted (purged) and can never be reused — pick a different one' }, errors: ['This URL slug was permanently deleted (purged) and can never be reused — pick a different one'] },
        { status: 400 },
      );
    }
    const existing = db.prepare('SELECT id FROM products WHERE slug = ?').get(slug);
    if (existing) {
      return NextResponse.json(
        { error: 'Please fix the highlighted fields', field_errors: { slug: 'Another product already uses this URL slug — pick a different one' }, errors: ['Another product already uses this URL slug — pick a different one'] },
        { status: 400 },
      );
    }

    // An admin re-creating a slug they once deleted is an explicit decision, and
    // explicit beats the tombstone: otherwise a rebuilt database would keep
    // suppressing the product they just re-added on purpose.
    try {
      db.prepare('DELETE FROM product_deletions WHERE slug = ?').run(slug);
    } catch {
      /* older schema on a live host */
    }

    const cols = [
      'id','name','slug','brand_id','category_id','subcategory_id','sku',
      'current_price','previous_price','currency','rating','review_count',
      'primary_image','gallery_images','thumbnail','image_alt','image_source',
      'short_description','full_description','why_we_recommend','best_for',
      'benefits','pros','cons','buying_advice','specifications','tags',
      'status','is_featured','is_trending','is_editors_pick',
      'affiliate_url','marketplace','affiliate_network','tracking_id','cta_text',
      'global_affiliate_url','global_affiliate_network','global_tracking_id','global_cta_label','global_store_label','global_market_scope','global_active',
      'india_affiliate_url','india_affiliate_network','india_tracking_id','india_cta_label','india_store_label','india_active',
      'us_affiliate_url',
      'additional_retailers','seo_title','seo_description','canonical_url','focus_keyword',
      'test_period','test_method','reviewer_name','reviewer_date','verdict',
      'created_by','published_at'
    ];
    const vals = [
      id, name, slug, data.brand_id||null, data.category_id||null, data.subcategory_id||null, data.sku||'',
      // WAVE 0.5 / TASK 4: commercial fields are absent-or-explicit only.
      // Absent (undefined/null/'') stores NULL — never a fabricated 0 price
      // or 0 rating. An explicit 0 the operator typed is stored as 0.
      data.current_price ?? null, data.previous_price ?? null, data.currency || 'USD', data.rating ?? null, data.review_count ?? null,
      data.primary_image||'', JSON.stringify(data.gallery_images||[]), data.thumbnail||'', data.image_alt||'',
      // UNIT J: provenance recorded at the write path; '' = UNVERIFIED (flagged, never blocked).
      normalizeImageSource(data.image_source),
      data.short_description||'', data.full_description||'', data.why_we_recommend||'', data.best_for||'',
      typeof data.benefits === 'string' ? data.benefits : JSON.stringify(data.benefits||[]),
      typeof data.pros === 'string' ? data.pros : JSON.stringify(data.pros||[]),
      typeof data.cons === 'string' ? data.cons : JSON.stringify(data.cons||[]),
      data.buying_advice||'',
      typeof data.specifications === 'string' ? data.specifications : JSON.stringify(data.specifications||{}),
      typeof data.tags === 'string' ? data.tags : JSON.stringify(data.tags||[]),
      data.status||'draft', data.is_featured?1:0, data.is_trending?1:0, data.is_editors_pick?1:0,
      data.affiliate_url||'', data.marketplace||'', data.affiliate_network||'', data.tracking_id||'', data.cta_text||'Check Price',
      data.global_affiliate_url||'', data.global_affiliate_network||'', data.global_tracking_id||'', data.global_cta_label||'Explore Global Options', String(data.global_store_label||'').trim().slice(0,40), data.global_market_scope||'worldwide', data.global_active!==false?1:0,
      data.india_affiliate_url||'', data.india_affiliate_network||'', data.india_tracking_id||'', data.india_cta_label||'Explore India', String(data.india_store_label||'').trim().slice(0,40), data.global_market_scope==='us_only'?0:(data.india_active!==false?1:0),
      data.us_affiliate_url||'',
      JSON.stringify(data.additional_retailers||[]), data.seo_title||'', data.seo_description||'', data.canonical_url||'', data.focus_keyword||'',
      // UNIT R: the five review-basis fields (empty = no recorded basis).
      data.test_period||'', data.test_method||'', data.reviewer_name||'', data.reviewer_date||'', data.verdict||'',
      user.id, data.status === 'published' ? new Date().toISOString() : null,
    ];
    db.prepare(`INSERT INTO products (${cols.join(',')}) VALUES (${cols.map(()=>'?').join(',')})`).run(...vals);

    // Create affiliate link — use a unique slug to avoid UNIQUE constraint collisions
    if (data.affiliate_url) {
      try {
        db.prepare(`INSERT INTO affiliate_links (id, product_id, slug, destination_url, marketplace, affiliate_network, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)`)
          .run(uuid(), id, `link-${slug}`, data.affiliate_url, data.marketplace || '', data.affiliate_network || '');
      } catch (linkErr: any) {
        console.error('Affiliate link creation failed:', linkErr.message);
      }
    }

    // Log
    db.prepare('INSERT INTO activity_logs (id, user_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?, ?)')
      .run(uuid(), user.id, 'created', 'product', id, `Product "${name}" created`);

    // 2026-11-26: the autocomplete snapshot must not outlive a catalogue write.
    invalidateSearchIndex();
    invalidateContent('product');
    const res = NextResponse.json({ id, slug, claimFlags }, { status: 201 });
    res.headers.set('Cache-Control', 'no-store');
    return res;
  } catch (e: any) {
    console.error('Product create error:', e);
    return NextResponse.json({ error: 'Failed to create product' }, { status: 500 });
  }
}

/**
 * Authenticated product reads for the admin UI (full rows).
 *
 * Reuses the existing session mechanism (JWT auth_token cookie via
 * getAuthUser) — no new auth system. The public /api/products keeps serving
 * the allow-listed public shape; everything here requires a valid session and
 * returns the complete product row, including draft/archived/soft-deleted rows
 * and the status filter the public endpoint no longer exposes.
 */
export async function GET(req: NextRequest) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.products || user.permissions.products_content)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const db = getDb();
  const url = new URL(req.url);

  const page = clampInt(url.searchParams.get('page'), 1, 1, 100000);
  const limit = clampInt(url.searchParams.get('limit'), 20, 1, 100);
  const offset = (page - 1) * limit;
  const search = normalizeSearchInput(url.searchParams.get('search')).query;
  const category = url.searchParams.get('category') || '';
  const brand = url.searchParams.get('brand') || '';
  const status = url.searchParams.get('status') || '';
  const sort = url.searchParams.get('sort') || 'newest';
  const featured = url.searchParams.get('featured');
  const trending = url.searchParams.get('trending');
  const editors_pick = url.searchParams.get('editors_pick');
  // P0 (owner ruling 2026-09-22): the list's own archive action soft-deletes
  // (deleted_at + status='archived'), so the pre-fix hard filter made those
  // rows unfindable from ANY list view — a soft-delete was the last thing the
  // user saw of their own row. ?deleted=1 is the explicit Archived view: it
  // reads ONLY soft-deleted rows. Default view semantics unchanged.
  const deletedMode = url.searchParams.get('deleted') === '1';

  const where = [deletedMode ? 'p.deleted_at IS NOT NULL' : 'p.deleted_at IS NULL'];
  const params: any[] = [];

  // Admin sees every status; ?status= filters when provided (kept for the
  // admin status dropdown — it never existed publicly).
  // In deleted-mode, status is derived from the archived row's stored status
  // column; the status filter still applies on top of it.
  if (status) {
    where.push('p.status = ?');
    params.push(status);
  }

  if (search) {
    // Supplier SKU, slug and internal id identify exact variants in the admin.
    // Escape LIKE wildcards rather than accidentally broadening a pasted SKU.
    where.push("(p.name LIKE ? ESCAPE '!' OR p.short_description LIKE ? ESCAPE '!' OR b.name LIKE ? ESCAPE '!' OR p.tags LIKE ? ESCAPE '!' OR p.sku LIKE ? ESCAPE '!' OR p.slug LIKE ? ESCAPE '!' OR p.id = ?)");
    const s = searchPattern(search);
    params.push(s, s, s, s, s, s, search);
  }

  if (category) {
    where.push('(c.slug = ? OR c.parent_id = (SELECT id FROM categories WHERE slug = ?))');
    params.push(category, category);
  }

  if (brand) {
    where.push('b.slug = ?');
    params.push(brand);
  }

  if (featured === 'true') {
    where.push('p.is_featured = 1');
  }

  if (trending === 'true') {
    where.push('p.is_trending = 1');
  }

  if (editors_pick === 'true') {
    where.push('p.is_editors_pick = 1');
  }

  const whereClause = `WHERE ${where.join(' AND ')}`;

  let orderBy = 'ORDER BY p.created_at DESC';
  switch (sort) {
    case 'name_asc': orderBy = 'ORDER BY p.name ASC'; break;
    case 'oldest': orderBy = 'ORDER BY p.created_at ASC'; break;
    case 'price_asc': orderBy = 'ORDER BY p.current_price ASC'; break;
    case 'price_desc': orderBy = 'ORDER BY p.current_price DESC'; break;
    case 'rating': orderBy = 'ORDER BY p.rating DESC'; break;
    case 'popular': orderBy = 'ORDER BY p.click_count DESC'; break;
    case 'featured': orderBy = 'ORDER BY p.is_featured DESC, p.created_at DESC'; break;
  }

  const countResult = db.prepare(`
    SELECT COUNT(*) as total FROM products p
    LEFT JOIN brands b ON p.brand_id = b.id
    LEFT JOIN categories c ON p.category_id = c.id
    ${whereClause}
  `).get(...params) as any;

  const products = db.prepare(`
    SELECT p.*, b.name as brand_name, b.slug as brand_slug,
           c.name as category_name, c.slug as category_slug,
           sc.name as subcategory_name, sc.slug as subcategory_slug
    FROM products p
    LEFT JOIN brands b ON p.brand_id = b.id
    LEFT JOIN categories c ON p.category_id = c.id
    LEFT JOIN categories sc ON p.subcategory_id = sc.id
    ${whereClause}
    ${orderBy}
    LIMIT ? OFFSET ?
  `).all(...params, limit, offset);

  // WHERE EACH ROW ACTUALLY SITS (owner, 2026-12-01). The list used to print the
  // raw `category_name` under the word "Category" — and for every row written
  // before today that column holds the DEPARTMENT, so the panel was mislabelling
  // the catalogue exactly as the editor was. The three levels are read with the
  // same helper the editor uses, so the list and the form can never disagree.
  const taxonomyNodes = db
    .prepare('SELECT id, name, parent_id, slug FROM categories')
    .all() as TaxonomyNode[];
  const parsed = products.map((p: any) => ({
    ...p,
    taxonomy: (() => {
      const triple = splitTaxonomy(p.category_id, p.subcategory_id, taxonomyNodes);
      const nameOf = (id: string) => taxonomyNodes.find((n) => n.id === id)?.name || '';
      return {
        department: nameOf(triple.department),
        category: nameOf(triple.category),
        subcategory: nameOf(triple.subcategory),
      };
    })(),
    benefits: JSON.parse(p.benefits || '[]'),
    pros: JSON.parse(p.pros || '[]'),
    cons: JSON.parse(p.cons || '[]'),
    gallery_images: JSON.parse(p.gallery_images || '[]'),
    tags: JSON.parse(p.tags || '[]'),
    specifications: JSON.parse(p.specifications || '{}'),
    additional_retailers: JSON.parse(p.additional_retailers || '[]'),
    // RULING 1 (2026-09-25): the visible expiry — whole days before this
    // recycle-bin row becomes a purge candidate (null on live rows).
    days_until_purge: recycleDaysLeft(p.deleted_at),
  }));

  // INCIDENT 2026-09-24: catalogue-health counts ride along on EVERY list
  // response, computed independently of this request's filters, so a
  // zero-published catalogue is REPORTED on every admin page load instead of
  // being discovered only when a visitor finds an empty site. The list page
  // renders a persistent warning when counts.published === 0.
  const countRows = db.prepare(`
    SELECT
      SUM(CASE WHEN status = 'published'    THEN 1 ELSE 0 END) AS published,
      SUM(CASE WHEN status = 'draft'        THEN 1 ELSE 0 END) AS draft,
      SUM(CASE WHEN status = 'in_review'    THEN 1 ELSE 0 END) AS in_review,
      SUM(CASE WHEN status = 'ready'        THEN 1 ELSE 0 END) AS ready,
      SUM(CASE WHEN status = 'archived'     THEN 1 ELSE 0 END) AS archived,
      SUM(CASE WHEN status = 'out_of_stock' THEN 1 ELSE 0 END) AS out_of_stock,
      SUM(CASE WHEN status = 'expired'      THEN 1 ELSE 0 END) AS expired,
      COUNT(*) AS total
    FROM products WHERE deleted_at IS NULL
  `).get() as Record<string, number | null>;
  const archivedDeleted = db.prepare(
    'SELECT COUNT(*) as n FROM products WHERE deleted_at IS NOT NULL',
  ).get() as { n: number };
  const counts = {
    published: countRows.published || 0,
    draft: countRows.draft || 0,
    in_review: countRows.in_review || 0,
    ready: countRows.ready || 0,
    archived: countRows.archived || 0,
    out_of_stock: countRows.out_of_stock || 0,
    expired: countRows.expired || 0,
    total: countRows.total || 0,
    archivedDeleted: archivedDeleted.n,
  };
  // OWNER RULING 2026-09-24 — LABELS FIRST: the soft-deleted pile is the
  // RECYCLE BIN, never "deleted". Archived is a status; a soft-deleted row
  // is not deleted; only a purge is a delete. The field rides every list
  // response so any surface can label it correctly.
  const recycle = {
    label: 'Recycle bin',
    restorable: true,
    count: archivedDeleted.n,
  };

  // no-store: authenticated data must never be cached by a reverse proxy.
  const res = NextResponse.json({
    products: parsed,
    pagination: {
      page,
      limit,
      total: countResult.total,
      totalPages: Math.ceil(countResult.total / limit),
    },
    counts,
    recycle,
  });
  res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.headers.set('Pragma', 'no-cache');
  return res;
}
