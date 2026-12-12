import { NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';

/**
 * Admin-namespaced collections list (owner #2 convention: admin surfaces read
 * AND write via /api/admin/*).
 *
 * POST stays the canonical handler, re-exported verbatim. GET does NOT: the
 * public list is `WHERE is_active = 1`, which is right for the storefront and
 * wrong for the panel — a collection switched off in the editor would vanish
 * from the screen that switched it off, and there would be no way back. So the
 * admin read is its own handler: every row, still behind the same gate, plus the
 * member ids the editor needs to re-open a collection and re-save it.
 *
 * Added 2026-11-30 with the collections editor (owner: "i cant able to add
 * collections, in admin pannel").
 */
export { POST } from '../../collections/route';

export async function GET() {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.collections || user.permissions.products)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const db = getDb();
  const collections = db
    .prepare(
      `SELECT c.*,
              (SELECT COUNT(*) FROM collection_products cp WHERE cp.collection_id = c.id) AS product_count
         FROM collections c
        ORDER BY c.sort_order ASC, c.name ASC`,
    )
    .all() as any[];

  const memberStmt = db.prepare(
    `SELECT cp.product_id, p.name, p.slug, p.primary_image
       FROM collection_products cp
       JOIN products p ON p.id = cp.product_id
      WHERE cp.collection_id = ?
      ORDER BY cp.sort_order ASC`,
  );

  return NextResponse.json({
    collections: collections.map((c) => ({
      ...c,
      products: memberStmt.all(c.id),
    })),
  });
}
