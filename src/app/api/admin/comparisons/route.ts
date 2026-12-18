import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/comparisons — full comparison rows for the admin UI.
 *
 * The admin comparisons page previously consumed the PUBLIC /api/comparisons
 * list (and depended on its leaked id/status/product_ids fields). When that
 * public list was allow-listed down, this session-gated endpoint became the
 * admin's source: it returns the complete row, drafts included — the same
 * shape the editor needs, reachable only with a session.
 */
export async function GET(req: NextRequest) {
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.collections || user.permissions.products)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  ensureDbReady();

  const rows = getDb()
    .prepare('SELECT * FROM comparisons ORDER BY created_at DESC')
    .all() as any[];

  return NextResponse.json(
    {
      comparisons: rows.map((c) => ({
        ...c,
        product_ids: JSON.parse(c.product_ids || '[]'),
        comparison_fields: JSON.parse(c.comparison_fields || '[]'),
      })),
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } },
  );
}
