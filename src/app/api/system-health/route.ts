import { NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { isEmailConfigured, testSmtpConnection } from '@/lib/email';
import { resolveImportBudget, hostMemoryLimitMiB, suggestedBudgetMiB } from '@/lib/import-budget';
import { checkImageIntegrity } from '@/lib/image-integrity';
import fs from 'fs';
import path from 'node:path';
import { ensureMediaStorage, resolveMediaStorage } from '@/lib/media-storage';

export async function GET() {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !user.permissions.all) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const db = getDb();

  // Database
  let dbStatus = 'healthy';
  try { db.prepare('SELECT 1').get(); } catch { dbStatus = 'error'; }

  // Storage: inspect the same persistent directory used by uploads.
  // Cap the scan so this admin health check remains bounded.
  let storageUsed = 0;
  let storageFilesChecked = 0;
  let storageScanCapped = false;
  let mediaStoragePersistent = false;
  let mediaStorageReason: string | null = null;
  try {
    const resolvedMedia = resolveMediaStorage();
    mediaStoragePersistent = resolvedMedia.persistent;
    mediaStorageReason = resolvedMedia.reason || null;
    const mediaDir = ensureMediaStorage().dir;
    const directory = fs.opendirSync(mediaDir);
    try {
      let entry: import('node:fs').Dirent | null;
      while ((entry = directory.readSync()) !== null) {
        if (storageFilesChecked >= 10_000) {
          storageScanCapped = true;
          break;
        }
        if (!entry.isFile() || entry.isSymbolicLink()) continue;
        storageFilesChecked += 1;
        try {
          const stat = fs.statSync(path.join(mediaDir, entry.name));
          if (stat.isFile()) storageUsed += stat.size;
        } catch {
          // One unreadable file must not blank the health page.
        }
      }
    } finally {
      directory.closeSync();
    }
  } catch {
    mediaStorageReason = 'Media storage could not be read.';
  }

  // Email
  const emailConfigured = isEmailConfigured();
  let emailStatus = 'not_configured';
  if (emailConfigured) {
    const smtp = await testSmtpConnection();
    emailStatus = smtp.connected ? 'connected' : 'error';
  }

  // Analytics
  const analyticsConfigured = !!process.env.NEXT_PUBLIC_ANALYTICS_ID;

  // Affiliate redirects
  const totalLinks = (db.prepare('SELECT COUNT(*) as cnt FROM affiliate_links WHERE is_active = 1').get() as any).cnt;
  const productLinks = (db.prepare("SELECT COUNT(*) as cnt FROM products WHERE (global_affiliate_url != '' OR india_affiliate_url != '') AND status = 'published' AND deleted_at IS NULL").get() as any).cnt;

  // Import readiness (owner report, 2026-11-26: "it's not importing" with no
  // way to see why). The gate refuses EVERY upload — preview included — while
  // IMPORT_MEM_BUDGET_MIB is unset, and the refusal only ever appeared as a
  // toast on the import page. Reading it through the same accessor the gate
  // uses means this tile can never drift from the gate's own decision.
  const resolvedBudget = resolveImportBudget(db);
  const importBudget = resolvedBudget.budgetMiB;
  const hostLimit = hostMemoryLimitMiB();
  const servingBaselineMiB = +(process.memoryUsage().rss / (1024 * 1024)).toFixed(1);

  // Image integrity (owner report, 2026-11-26: images opened in one place and
  // not on other devices). The catalogue travels by database; the FILES travel
  // with the build. This reports the difference instead of leaving it to a
  // customer's broken <img>.
  // Keep routine diagnostics bounded as the catalogue grows. Select an
  // evenly-spaced sample by slug rather than the first N rows, which would
  // otherwise keep checking only one part of the catalogue. The exhaustive
  // audit remains available via GET /api/version?full=1 for an operator.
  const IMAGE_SAMPLE_SIZE = 400;
  const imageRowCount = Number(
    (db.prepare(
      "SELECT COUNT(*) AS n FROM products WHERE deleted_at IS NULL AND (primary_image IS NOT NULL OR gallery_images IS NOT NULL)"
    ).get() as any)?.n ?? 0,
  );
  const imageStep = Math.max(1, Math.ceil(imageRowCount / IMAGE_SAMPLE_SIZE));
  const imageRows = db.prepare(`
    SELECT slug, primary_image, gallery_images
    FROM (
      SELECT slug, primary_image, gallery_images,
             ROW_NUMBER() OVER (ORDER BY slug) AS rn
      FROM products
      WHERE deleted_at IS NULL AND (primary_image IS NOT NULL OR gallery_images IS NOT NULL)
    )
    WHERE (rn - 1) % ? = 0
    LIMIT ?
  `).all(imageStep, IMAGE_SAMPLE_SIZE) as any[];
  const images = checkImageIntegrity(imageRows);
  const imagesSampled = imageRowCount > imageRows.length;

  // Errors
  const errorCount = (db.prepare("SELECT COUNT(*) as cnt FROM activity_logs WHERE action LIKE '%error%' AND created_at >= datetime('now','-7 days')").get() as any).cnt;

  // Counts
  const totalProducts = (db.prepare("SELECT COUNT(*) as cnt FROM products WHERE deleted_at IS NULL").get() as any).cnt;
  const publishedProducts = (db.prepare("SELECT COUNT(*) as cnt FROM products WHERE status = 'published' AND deleted_at IS NULL").get() as any).cnt;

  return NextResponse.json({
    database: dbStatus,
    storage: { used: storageUsed, formatted: `${(storageUsed / 1024 / 1024).toFixed(2)} MB`, filesChecked: storageFilesChecked, scanCapped: storageScanCapped, persistent: mediaStoragePersistent, reason: mediaStorageReason },
    application: 'running',
    email: emailStatus,
    analytics: analyticsConfigured ? 'configured' : 'not_configured',
    affiliateRedirects: { totalLinks, productLinks },
    auth: 'active',
    cache: 'not_configured',
    environment: process.env.NODE_ENV || 'development',
    siteUrl: process.env.NEXT_PUBLIC_SITE_URL || 'not set',
    errorCount,
    uptime: process.uptime(),
    counts: { totalProducts, publishedProducts },
    images: {
      checked: images.checked,
      productsWithImages: images.productsWithImages,
      missing: images.missing.slice(0, 20),
      missingCount: images.missing.length,
      ok: images.ok,
      sampled: imagesSampled,
      sampleSize: imageRows.length,
      productsConsidered: imageRowCount,
    },
    import: {
      budgetMiB: importBudget,
      source: resolvedBudget.source,
      ready: importBudget !== null,
      hostLimitMiB: hostLimit,
      servingBaselineMiB,
      suggestedBudgetMiB: suggestedBudgetMiB(hostLimit, servingBaselineMiB),
      blocker: importBudget !== null
        ? null
        : 'No memory ceiling has been read for this host, so Admin → Products → Import refuses every file with HTTP 413 (Preview included, Apply stays locked). Set IMPORT_MEM_BUDGET_MIB in hPanel (Hosting → hPanel → Advanced → Environment Variables), or record the figure here in Admin → Import — an operator-read number either way, never a default.',
    },
  });
}
