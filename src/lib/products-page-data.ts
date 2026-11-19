import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { publicProducts } from '@/lib/public-product';

/**
 * P5 (owner ruling 2026-09-22): ONE query implementation for the products
 * catalogue, shared by the server-rendered /products page and the public
 * /api/products route. Sharing the implementation is the point: the server
 * render and any client-side fetch can never drift apart, so the page a
 * crawler sees is exactly the page a JS user gets.
 *
 * Public read-only contract (unchanged from the route): published rows only,
 * soft-deleted rows never, public allow-list projection. There is no
 * ?status= or ?admin=true escape hatch here — admin reads use
 * /api/admin/products.
 */
export interface ProductsPageQuery {
  page?: number;
  limit?: number;
  search?: string;
  category?: string;
  brand?: string;
  sort?: string;
  featured?: string;
  trending?: string;
  editors_pick?: string;
  minPrice?: string;
  maxPrice?: string;
  minRating?: string;
}

export interface ProductsPageData {
  products: ReturnType<typeof publicProducts>;
  pagination: { page: number; limit: number; total: number; totalPages: number };
  /** The REAL catalogue total — the server render interpolates this. */
  total: number;
}

export async function getProductsPageData(q: ProductsPageQuery = {}): Promise<ProductsPageData> {
  ensureDbReady();
  const db = getDb();

  const requestedPage = Math.max(1, Math.floor(q.page || 1));
  const limit = Math.min(100, Math.max(1, Math.floor(q.limit || 20)));
  const search = q.search || '';
  const category = q.category || '';
  const brand = q.brand || '';
  const sort = q.sort || 'newest';
  const minPrice = q.minPrice || '';
  const maxPrice = q.maxPrice || '';
  const minRating = q.minRating || '';

  const where = ["p.status = 'published'", 'p.deleted_at IS NULL'];
  const params: any[] = [];

  if (search) {
    where.push('(p.name LIKE ? OR p.short_description LIKE ? OR b.name LIKE ? OR p.tags LIKE ?)');
    const s = `%${search}%`;
    params.push(s, s, s, s);
  }

  if (category) {
    where.push('(c.slug = ? OR c.parent_id = (SELECT id FROM categories WHERE slug = ?))');
    params.push(category, category);
  }

  if (brand) {
    where.push('b.slug = ?');
    params.push(brand);
  }

  if (q.featured === 'true') where.push('p.is_featured = 1');
  if (q.trending === 'true') where.push('p.is_trending = 1');
  if (q.editors_pick === 'true') where.push('p.is_editors_pick = 1');

  if (minPrice) {
    where.push('p.current_price >= ?');
    params.push(parseFloat(minPrice));
  }

  if (maxPrice) {
    where.push('p.current_price <= ?');
    params.push(parseFloat(maxPrice));
  }

  if (minRating) {
    where.push('p.rating >= ?');
    params.push(parseFloat(minRating));
  }

  const whereClause = `WHERE ${where.join(' AND ')}`;

  let orderBy = 'ORDER BY p.created_at DESC';
  switch (sort) {
    case 'price_asc': orderBy = 'ORDER BY p.current_price ASC'; break;
    case 'price_desc': orderBy = 'ORDER BY p.current_price DESC'; break;
    case 'rating': orderBy = 'ORDER BY p.rating DESC'; break;
    case 'popular': orderBy = 'ORDER BY p.click_count DESC'; break;
    case 'featured': orderBy = 'ORDER BY p.is_featured DESC, p.created_at DESC'; break;
    case 'name_asc': orderBy = 'ORDER BY p.name ASC'; break;
    case 'oldest': orderBy = 'ORDER BY p.created_at ASC'; break;
  }

  const countResult = db.prepare(`
    SELECT COUNT(*) as total FROM products p
    LEFT JOIN brands b ON p.brand_id = b.id
    LEFT JOIN categories c ON p.category_id = c.id
    ${whereClause}
  `).get(...params) as any;

  // Clamp past-the-end pages to the last real page: /products?page=999 renders
  // page N with 200 (and the page's own canonical), never an empty grid.
  const totalPages = Math.max(1, Math.ceil(countResult.total / limit));
  const page = Math.min(requestedPage, totalPages);
  const offset = (page - 1) * limit;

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

  const parsed = products.map((p: any) => ({
    ...p,
    benefits: JSON.parse(p.benefits || '[]'),
    pros: JSON.parse(p.pros || '[]'),
    cons: JSON.parse(p.cons || '[]'),
    gallery_images: JSON.parse(p.gallery_images || '[]'),
    tags: JSON.parse(p.tags || '[]'),
    specifications: JSON.parse(p.specifications || '{}'),
    additional_retailers: JSON.parse(p.additional_retailers || '[]'),
  }));

  return {
    products: publicProducts(parsed),
    pagination: {
      page,
      limit,
      total: countResult.total,
      totalPages,
    },
    total: countResult.total,
  };
}

/**
 * Filter facets for the server-rendered filter bar. Public-safe columns
 * only (id/name/slug/parent linkage — no admin fields).
 */
/**
 * 2026-11-19 (Amazon-grammar pass): facets carry their COUNTS and only
 * surfaces that can actually return rows. A department with no published
 * product is not a filter — it is a dead end that also advertises how empty
 * the catalogue is. Counts are computed from the same published-only
 * predicate the grid uses, so a facet can never promise rows it cannot show.
 */
export function getFilterFacets(): {
  categories: any[];
  brands: any[];
  hasRatings: boolean;
  hasPrices: boolean;
} {
  ensureDbReady();
  const db = getDb();
  const categories = db.prepare(`
    SELECT c.id, c.name, c.slug, c.parent_id, pc.name as parent_name,
           COUNT(DISTINCT p.id) as product_count
    FROM categories c
    LEFT JOIN categories pc ON c.parent_id = pc.id
    LEFT JOIN products p
      ON (p.category_id = c.id OR p.subcategory_id = c.id)
     AND p.status = 'published' AND p.deleted_at IS NULL
    GROUP BY c.id
    HAVING product_count > 0
    ORDER BY product_count DESC, c.name
  `).all();
  const brands = db.prepare(`
    SELECT b.id, b.name, b.slug, COUNT(DISTINCT p.id) as product_count
    FROM brands b
    JOIN products p ON p.brand_id = b.id
      AND p.status = 'published' AND p.deleted_at IS NULL
    GROUP BY b.id
    HAVING product_count > 0
    ORDER BY product_count DESC, b.name
  `).all();
  // Sort/filter options that need a populated column: the UI must never offer
  // a control the data cannot answer.
  const hasRatings = (db.prepare(
    "SELECT count(*) as n FROM products WHERE rating IS NOT NULL AND status = 'published' AND deleted_at IS NULL",
  ).get() as any).n > 0;
  const hasPrices = (db.prepare(
    "SELECT count(*) as n FROM products WHERE current_price IS NOT NULL AND status = 'published' AND deleted_at IS NULL",
  ).get() as any).n > 0;
  return { categories, brands, hasRatings, hasPrices };
}
