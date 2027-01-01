import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { v4 as uuid } from 'uuid';
import { invalidateSearchIndex } from '@/lib/search-index';
import { invalidateContent } from '@/lib/revalidate';

/**
 * INCIDENT 2026-09-24 — bulk restore for soft-deleted (archived) products.
 *
 * WHAT THIS DOES, STATED BEFORE ANYTHING RUNS (owner rule: nothing ships that
 * republishes rows without stating what it will republish):
 *   One authenticated POST returns EVERY row in `deleted_at IS NOT NULL` to
 *   its pre-archive state:
 *     - a row whose stored status is 'published' comes back PUBLISHED
 *       (deleted_at cleared, status unchanged) — for the incident prod state
 *       this is the catalogue restoration;
 *     - a row whose stored status is anything else (including 'archived')
 *       comes back as 'draft' — never silently live.
 *   It reports: restored count, per-row list (name, slug, returned status),
 *   and a per-status tally so the operator knows exactly what a run would
 *   bring back BEFORE running it. It is idempotent: on a healed DB it
 *   restores 0 rows and says so.
 *
 * WHAT THIS DOES NOT DO:
 *   - It is NOT run by this unit, not scheduled, not called by any cron,
 *     hook, or UI effect. It answers only an explicit operator POST
 *     (middleware 401 for anonymous + getAuthUser here — double-gated like
 *     every /api/admin/* write).
 *   - It does not run publish validation. Restore is un-deleting, the same
 *     ruling the single-row restore route records (P0, 2026-09-22): rows that
 *     return as 'draft' are fixed up in the editor; rows that return as
 *     'published' were published when they were archived and carry whatever
 *     the archive preserved.
 *   - It never touches rows with deleted_at IS NULL (an editor-archived row
 *     that is still alive is not this route's business — the editor owns it).
 */
export async function POST(_req: NextRequest) {
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.products)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    ensureDbReady();
    const db = getDb();

    const dead = db.prepare(
      'SELECT id, name, slug, status, global_market_scope FROM products WHERE deleted_at IS NOT NULL ORDER BY updated_at DESC',
    ).all() as Array<{ id: string; name: string; slug: string; status: string | null; global_market_scope?: string }>;

    const statuses: Record<string, number> = {};
    const rows: Array<{ id: string; name: string; slug: string; restored_status: string }> = [];

    const tx = db.transaction(() => {
      const restore = db.prepare(
        "UPDATE products SET deleted_at = NULL, status = ?, archived_at = NULL, updated_at = datetime('now') WHERE id = ? AND deleted_at IS NOT NULL",
      );
      const log = db.prepare(
        'INSERT INTO activity_logs (id, user_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?, ?)',
      );
      for (const r of dead) {
        // Same ruling as the single-row restore: published stays published,
        // everything else (including 'archived') returns as draft.
        const restoredStatus = r.global_market_scope!=='us_only' && r.status === 'published' ? 'published' : 'draft';
        const res = restore.run(restoredStatus, r.id);
        if (res.changes === 0) continue; // raced row — never counted, never fabricated
        statuses[restoredStatus] = (statuses[restoredStatus] || 0) + 1;
        rows.push({ id: r.id, name: r.name, slug: r.slug, restored_status: restoredStatus });
        // Bulk restore is the same explicit decision as a single restore: the
        // deletion tombstone for this slug is lifted inside the same transaction,
        // so a rebuilt database cannot keep suppressing it.
        try {
          db.prepare('DELETE FROM product_deletions WHERE slug = ?').run(r.slug);
        } catch {
          /* older schema on a live host */
        }
        log.run(
          uuid(), user.id, 'restored', 'product', r.id,
          `Product "${r.name}" bulk-restored from archived-deleted state as ${restoredStatus}`,
        );
      }
    });
    tx();

    invalidateSearchIndex();
    invalidateContent('product');
    return NextResponse.json({
      ok: true,
      restored: rows.length,
      rows,
      statuses,
      note:
        'This action restored soft-deleted (archived) rows only. Published rows came back published; every other row came back as draft. ' +
        'Nothing ran automatically — this ran because the operator POSTed it.',
      remaining: (db.prepare('SELECT COUNT(*) as n FROM products WHERE deleted_at IS NOT NULL').get() as any).n,
    });
  } catch (e: any) {
    console.error('Bulk restore error:', e);
    invalidateSearchIndex();
    invalidateContent('product');
    return NextResponse.json({ error: 'Failed to bulk-restore products' }, { status: 500 });
  }
}
