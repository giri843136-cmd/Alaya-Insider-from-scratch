import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { v4 as uuid } from 'uuid';
import { invalidateSearchIndex } from '@/lib/search-index';
import { invalidateContent } from '@/lib/revalidate';

/**
 * P0 (owner ruling 2026-09-22): restore a soft-deleted product.
 *
 * WHY A DEDICATED ROUTE: the list's archive path soft-deletes
 * (deleted_at + status='archived'), and the main PUT refuses to even load a
 * deleted row (`WHERE ... deleted_at IS NULL`) — so restore needs its own
 * handler that operates on soft-deleted rows. Publish validation (brand,
 * image, affiliate destination) belongs to PUBLISHING, not to un-deleting:
 * restore returns the row to its pre-delete status as a draft-ready state the
 * editor can fix up, instead of blocking the undo with 422 blockers.
 *
 * Contract:
 *   200 { success, status }  — row restored (deleted_at cleared)
 *   409 { error }            — row exists but is NOT soft-deleted (use the
 *                              status filter / editor for editor-archives)
 *   404 { error }            — no such row at all
 *   401                      — unauthenticated (defence in depth over the
 *                              middleware gate)
 */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.products)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const { id } = await params;
    const db = getDb();

    const row = db.prepare('SELECT id, name, slug, status, global_market_scope, deleted_at FROM products WHERE id = ?').get(id) as any;
    if (!row) return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    if (!row.deleted_at) {
      return NextResponse.json(
        { error: 'Product is not archived-deleted — use the status filter or the editor for status changes' },
        { status: 409 },
      );
    }

    // Return to the stored pre-archive status unless it was 'archived' itself
    // (an archived-and-then-deleted row comes back as a draft, never silently
    // live), and always clear the soft-delete.
    const restoredStatus = row.global_market_scope!=='us_only' && row.status && row.status !== 'archived' ? row.status : 'draft';

    db.prepare(
      "UPDATE products SET deleted_at = NULL, status = ?, archived_at = NULL, updated_at = datetime('now') WHERE id = ? AND deleted_at IS NOT NULL",
    ).run(restoredStatus, id);

    db.prepare('INSERT INTO activity_logs (id, user_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?, ?)')
      .run(uuid(), user.id, 'restored', 'product', id, `Product "${row.name}" restored from archived-deleted state`);

    // An explicit restore overrides the administrator's own delete, so the
    // deletion tombstone goes with it — otherwise a rebuilt database would keep
    // suppressing a product they deliberately brought back.
    try {
      db.prepare('DELETE FROM product_deletions WHERE slug = ?').run(row.slug);
    } catch {
      /* older schema on a live host */
    }

    invalidateSearchIndex();
    invalidateContent('product');
    return NextResponse.json({ success: true, status: restoredStatus });
  } catch (e: any) {
    console.error('Product restore error:', e);
    return NextResponse.json({ error: 'Failed to restore product' }, { status: 500 });
  }
}
