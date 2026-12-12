/**
 * Admin-namespaced brands twin (owner brand-bug, step 2 — 2026-09-21).
 *
 * THE FIX for the reproduced defect (FINDINGS-BATCH2.md pass C, C1): the
 * product editor's brand <select> sources options from a list that carried
 * NO id, so <option value={b.id}> rendered value-less and the browser
 * submitted the brand NAME — which FK validation rejects with "Selected
 * brand does not exist — choose a brand from the list".
 *
 * This GET intentionally does NOT project through BRAND_PUBLIC_FIELDS:
 * admin option lists need the resolvable id. Writes (POST) re-export the
 * canonical handler verbatim (owner decision #2 convention). The public
 * /api/brands GET stays projection-only and unchanged.
 */
import { NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';

export async function GET() {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.products)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const db = getDb();
  const brands = db.prepare(`
    SELECT b.*,
      (SELECT COUNT(*) FROM products p WHERE p.brand_id = b.id AND p.status = 'published' AND p.deleted_at IS NULL) as product_count
    FROM brands b
    ORDER BY b.name ASC
  `).all();
  return NextResponse.json({ brands });
}

export { POST } from '../../brands/route';
