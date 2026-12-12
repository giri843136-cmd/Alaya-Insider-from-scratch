import targets from './approved-gallery-backfill.json';
import getDb from './db';
import { intakeImages } from './image-intake';
import { expandImageList } from './product-gallery';
import { runOffsiteBackupNow } from './offsite-backup';
import { verificationStatus } from './backup-verify';
import { invalidateContent } from './revalidate';

/** One-time repair of the specific gallery images omitted from the owner's sheet.
 * Only the gallery changes, and only while the product still has the exact
 * primary and single gallery image recorded in that sheet. Other edits win.
 */
type Target = { slug: string; primaryId: string; existingId: string; missingId: string };
type Row = { id: string; slug: string; primary_image: string; gallery_images: string | null };
type Planned = { target: Target; row: Row; existing: string };
const SETTINGS_KEY = 'approved_gallery_backfill_v1';
let started = false;

function isDrivePath(path: string, id: string): boolean {
  return new RegExp(`^/api/uploads/drive-${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.[a-z0-9]+$`, 'i').test(path);
}

export function planGalleryRepair(row: Row | undefined, target: Target): Planned | null {
  if (!row || row.slug !== target.slug || !isDrivePath(row.primary_image || '', target.primaryId)) return null;
  const gallery = expandImageList(row.gallery_images);
  if (gallery.length !== 1 || !isDrivePath(gallery[0], target.existingId)) return null;
  return { target, row, existing: gallery[0] };
}

function report(state: object) {
  getDb().prepare(`INSERT INTO site_settings (key, value, group_name) VALUES (?, ?, 'maintenance')
    ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(SETTINGS_KEY, JSON.stringify(state));
}

export function approvedGalleryBackfillStatus(): object | null {
  try {
    const row = getDb().prepare('SELECT value FROM site_settings WHERE key = ?').get(SETTINGS_KEY) as {value?: string} | undefined;
    return row?.value ? JSON.parse(row.value) : null;
  } catch { return null; }
}

function claimRun(at: string): boolean {
  const db = getDb();
  return db.transaction(() => {
    const previous = approvedGalleryBackfillStatus() as { state?: string; at?: string } | null;
    const age = Date.now() - Date.parse(previous?.at || '');
    if (previous?.state === 'running' && Number.isFinite(age) && age >= 0 && age < 10 * 60 * 1000) return false;
    report({ state: 'running', at });
    return true;
  }).immediate();
}

export async function runApprovedGalleryBackfill(): Promise<void> {
  if (process.env.NODE_ENV !== 'production' || (process.env.DB_BACKEND || 'sqlite').toLowerCase() === 'postgres') return;
  const db = getDb();
  const load = db.prepare('SELECT id, slug, primary_image, gallery_images FROM products WHERE slug = ? AND deleted_at IS NULL');
  const plan = targets.map(t => planGalleryRepair(load.get(t.slug) as Row | undefined, t)).filter((p): p is Planned => p !== null);
  if (!plan.length) return;
  const at = new Date().toISOString();
  if (!claimRun(at)) return;
  const backup = await runOffsiteBackupNow();
  const verification = verificationStatus();
  if (!backup.ok || !backup.manifest || !verification.verified || verification.backup !== backup.manifest) {
    report({ state: 'blocked', at, reason: 'A fresh verified catalogue backup was not available; no galleries were changed.' });
    return;
  }
  const links = plan.map(p => `https://lh3.googleusercontent.com/d/${p.target.missingId}=w1024`).join('\n');
  const intake = await intakeImages(links, { maxImages: plan.length, concurrency: 3, timeBudgetMs: 30000 });
  const updated: string[] = [];
  const failed: string[] = [];
  for (const p of plan) {
    const local = intake.byId[p.target.missingId];
    if (!local || !isDrivePath(local, p.target.missingId)) { failed.push(p.target.slug); continue; }
    // Compare-and-swap: a concurrent editor or another worker always wins.
    const result = db.prepare(`UPDATE products SET gallery_images = ?, updated_at = datetime('now')
      WHERE id = ? AND deleted_at IS NULL AND primary_image = ? AND COALESCE(gallery_images, '') = ?`)
      .run(JSON.stringify([p.existing, local]), p.row.id, p.row.primary_image, p.row.gallery_images ?? '');
    if (result.changes === 1) updated.push(p.target.slug);
  }
  if (updated.length) invalidateContent('product');
  report({ state: failed.length ? 'partial' : 'completed', at, checked: targets.length, eligible: plan.length, updated: updated.length, failed: failed.length, unchanged: plan.length - updated.length - failed.length });
}

export function startApprovedGalleryBackfill(): void {
  if (started || process.env.NODE_ENV !== 'production') return;
  started = true;
  void runApprovedGalleryBackfill().catch(error => {
    console.error('[approved-gallery-backfill]', error);
    try { report({ state: 'blocked', at: new Date().toISOString(), reason: 'Gallery repair encountered an error; see server logs.' }); } catch { /* best effort */ }
  });
}
