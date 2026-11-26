import { NextRequest, NextResponse } from 'next/server';
import { getProductsPageData } from '@/lib/products-page-data';
import { serviceUnavailable } from '@/lib/api-failure';
import { logEvent } from '@/lib/log';

/**
 * WAVE 0.5 (2026-09-19): the public write path is DELETED, not gated.
 *
 * This route used to carry an authenticated POST that created products.
 * Product add/edit belongs exclusively to the double-gated admin route
 * (middleware 401 + in-handler getAuthUser on /api/admin/products), which is
 * what src/components/admin/ProductEditor.tsx already calls. Keeping a second
 * write route behind a single auth check here meant one stolen session cookie
 * allowed writes without the admin middleware layer, and every unauthenticated
 * write attempt reached the handler before its 401. There is no caller left:
 * admin writes go to /api/admin/products, CSV import to /api/products/import.
 * Mutating methods on this URL answer 401 (never a handler run), see the
 * [id] route for PUT/PATCH/DELETE stubs.
 *
 * P5 (owner ruling 2026-09-22): the GET handler now delegates to the SAME
 * query implementation the server-rendered /products page uses
 * (src/lib/products-page-data.ts) — one implementation, so the catalogue a
 * crawler sees and the JSON the page's filters can request can never drift.
 * Published rows only, soft-deleted rows never, public allow-list
 * projection: all enforced inside the shared query.
 */

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  try {
    return await respond(url);
  } catch (error) {
    // Part 10 fix: a database outage used to answer 500 with an empty body.
    logEvent('error', 'api.products.failed', { route: 'api.products', error });
    return serviceUnavailable({
      products: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
      filters: { brands: [], categories: [] },
    });
  }
}

async function respond(url: URL) {

  const data = await getProductsPageData({
    page: parseInt(url.searchParams.get('page') || '1') || 1,
    limit: parseInt(url.searchParams.get('limit') || '20') || 20,
    search: url.searchParams.get('search') || '',
    category: url.searchParams.get('category') || '',
    brand: url.searchParams.get('brand') || '',
    sort: url.searchParams.get('sort') || 'newest',
    featured: url.searchParams.get('featured') || undefined,
    trending: url.searchParams.get('trending') || undefined,
    editors_pick: url.searchParams.get('editors_pick') || undefined,
    minPrice: url.searchParams.get('min_price') || '',
    maxPrice: url.searchParams.get('max_price') || '',
    minRating: url.searchParams.get('min_rating') || '',
  });

  return NextResponse.json({
    products: data.products,
    pagination: data.pagination,
  });
}

/**
 * WAVE 0.5: every mutating method on the public collection route answers a
 * uniform 401 with no handler logic and no DB access — writes belong to the
 * double-gated /api/admin/products. A missing export would 405; these stubs
 * make the closure explicit and uniform.
 */
async function writeNotAllowed(): Promise<NextResponse> {
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
}

export { writeNotAllowed as POST };
export { writeNotAllowed as PUT };
export { writeNotAllowed as PATCH };
export { writeNotAllowed as DELETE };
