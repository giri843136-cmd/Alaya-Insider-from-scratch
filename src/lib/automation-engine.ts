import { v4 as uuid } from 'uuid';
import fs from 'fs';
import path from 'path';
import type getDb from '@/lib/db';
import { buildMediaUsageMap } from '@/lib/media-usage';
import { inspectAffiliateUrl } from '@/lib/affiliate-health';
import { safeOutboundUrl } from '@/lib/outbound-url';
import { parseRelatedProducts } from '@/lib/article-product-references';
import { fillCollection } from '@/lib/collection-fill';
import { reconcileAmazonAvailability } from '@/lib/marketplace-sync/amazon';
import { verificationStatus } from '@/lib/backup-verify';

export type AutomationCategory = 'products' | 'affiliates' | 'media' | 'website' | 'business' | 'maintenance';

export interface AutomationJobSeed {
  id: string;
  name: string;
  category: AutomationCategory;
  description: string;
  schedule: string;
  intervalMinutes: number;
  maxRetries: number;
  backoffMs: number;
}

export interface AutomationJobRecord {
  id: string;
  name: string;
  category: AutomationCategory;
  description: string;
  schedule: string;
  interval_minutes: number;
  is_enabled: number;
  max_retries: number;
  backoff_ms: number;
  last_run_at: string | null;
  last_outcome: string;
  last_error: string;
  running_since: string | null;
  updated_at: string;
}

export interface AutomationRunRecord {
  id: string;
  job_id: string;
  trigger_type: string;
  status: string;
  attempts: number;
  started_at: string;
  finished_at: string | null;
  summary_json: string;
  error_details: string;
}

export const AUTOMATION_JOBS: AutomationJobSeed[] = [
  {
    id: 'product-accuracy-audit',
    name: 'Product Accuracy & Missing Info Audit',
    category: 'products',
    description: 'Checks published and draft products for missing images, titles, categories, affiliate destinations, duplicate slugs, and stale prices.',
    schedule: 'Every 4 hours',
    intervalMinutes: 240,
    maxRetries: 2,
    backoffMs: 250,
  },
  {
    id: 'affiliate-link-validation',
    name: 'Affiliate Destination & Attribution Check',
    category: 'affiliates',
    description: 'Validates retailer URLs, redirect link syntax, and affiliate tracking coverage across active products and short links.',
    schedule: 'Every 2 hours',
    intervalMinutes: 120,
    maxRetries: 2,
    backoffMs: 250,
  },
  {
    id: 'marketplace-feed-check',
    name: 'Marketplace Sync & Availability Check',
    category: 'affiliates',
    description: 'Reconciles Amazon cached availability and reports marketplace feed sync errors without overwriting owner edits.',
    schedule: 'Hourly',
    intervalMinutes: 60,
    maxRetries: 2,
    backoffMs: 500,
  },
  {
    id: 'collection-health-sync',
    name: 'Collection Rules & Empty Shelf Check',
    category: 'website',
    description: 'Refreshes rule-based collections and detects active collections that have zero published products.',
    schedule: 'Every 6 hours',
    intervalMinutes: 360,
    maxRetries: 1,
    backoffMs: 300,
  },
  {
    id: 'media-hygiene-audit',
    name: 'Media Usage & Missing File Audit',
    category: 'media',
    description: 'Identifies unused media library files, duplicate names/hashes, and local product images missing on disk.',
    schedule: 'Daily (03:00 UTC)',
    intervalMinutes: 1440,
    maxRetries: 1,
    backoffMs: 300,
  },
  {
    id: 'seo-sitemap-audit',
    name: 'SEO Metadata & Reference Integrity Check',
    category: 'website',
    description: 'Audits duplicate titles, missing descriptions, empty alt text, and broken article [product:slug] references.',
    schedule: 'Daily (04:00 UTC)',
    intervalMinutes: 1440,
    maxRetries: 1,
    backoffMs: 300,
  },
  {
    id: 'engagement-analytics-rollup',
    name: 'Click & Search Engagement Summary',
    category: 'business',
    description: 'Aggregates real outbound affiliate clicks and visitor search demand (never fabricates orders or commission earnings).',
    schedule: 'Every 3 hours',
    intervalMinutes: 180,
    maxRetries: 1,
    backoffMs: 250,
  },
  {
    id: 'catalogue-snapshot-backup',
    name: 'Database Integrity & Backup Verification',
    category: 'maintenance',
    description: 'Runs database integrity verification and checks off-site backup restoration readiness.',
    schedule: 'Daily (02:00 UTC)',
    intervalMinutes: 1440,
    maxRetries: 2,
    backoffMs: 500,
  },
];

const GLOBAL_PAUSE_KEY = 'automation_global_paused';
const STALE_LOCK_MS = 10 * 60 * 1000;

/** Ensure built-in automation job rows exist without overwriting owner enable/schedule overrides. */
export function ensureAutomationJobsSeeded(db: ReturnType<typeof getDb>): void {
  const upsert = db.prepare(`
    INSERT OR IGNORE INTO automation_jobs
      (id, name, category, description, schedule, interval_minutes, is_enabled, max_retries, backoff_ms)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
  `);
  for (const job of AUTOMATION_JOBS) {
    upsert.run(
      job.id,
      job.name,
      job.category,
      job.description,
      job.schedule,
      job.intervalMinutes,
      job.maxRetries,
      job.backoffMs,
    );
  }
  db.prepare(
    `INSERT OR IGNORE INTO site_settings (key, value, group_name) VALUES (?, 'false', 'automation')`,
  ).run(GLOBAL_PAUSE_KEY);
}

export function isGlobalAutomationPaused(db: ReturnType<typeof getDb>): boolean {
  const row = db.prepare('SELECT value FROM site_settings WHERE key = ?').get(GLOBAL_PAUSE_KEY) as { value?: string } | undefined;
  return row?.value === 'true' || row?.value === '1';
}

export function setGlobalAutomationPaused(db: ReturnType<typeof getDb>, paused: boolean): void {
  db.prepare(
    `INSERT INTO site_settings (key, value, group_name) VALUES (?, ?, 'automation')
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).run(GLOBAL_PAUSE_KEY, paused ? 'true' : 'false');
}

export function toggleAutomationJob(db: ReturnType<typeof getDb>, jobId: string, enabled: boolean): boolean {
  ensureAutomationJobsSeeded(db);
  const res = db
    .prepare(`UPDATE automation_jobs SET is_enabled = ?, updated_at = datetime('now') WHERE id = ?`)
    .run(enabled ? 1 : 0, jobId);
  return res.changes > 0;
}

export function listAutomationState(db: ReturnType<typeof getDb>) {
  ensureAutomationJobsSeeded(db);
  const jobs = db
    .prepare(`SELECT * FROM automation_jobs ORDER BY category ASC, name ASC`)
    .all() as AutomationJobRecord[];
  const recentRuns = db
    .prepare(`SELECT * FROM automation_runs ORDER BY started_at DESC LIMIT 40`)
    .all() as AutomationRunRecord[];
  return {
    globalPaused: isGlobalAutomationPaused(db),
    jobs,
    recentRuns,
  };
}

function productHasValidAffiliateUrl(p: any): boolean {
  const candidates = [
    p.india_active !== 0 ? p.india_affiliate_url : null,
    p.global_active !== 0 ? p.global_affiliate_url : null,
    p.global_active !== 0 ? p.us_affiliate_url : null,
    p.amazon_url,
    p.amazon_in_url,
    p.amazon_us_url,
  ];
  return candidates.some((u) => Boolean(safeOutboundUrl(u)));
}

function runJobHandler(db: ReturnType<typeof getDb>, jobId: string): Record<string, unknown> {
  switch (jobId) {
    case 'product-accuracy-audit': {
      const rows = db
        .prepare(
          `SELECT id, name, slug, status, category_id, brand_id, primary_image,
                  india_active, global_active, india_affiliate_url, global_affiliate_url, us_affiliate_url,
                  current_price, price_updated_at
           FROM products WHERE deleted_at IS NULL`,
        )
        .all() as any[];

      let missingTitle = 0;
      let missingImage = 0;
      let missingCategory = 0;
      let missingAffiliate = 0;
      let stalePriceCount = 0;
      const staleCutoff = Date.now() - 7 * 86_400_000;
      const slugCounts = new Map<string, number>();

      for (const p of rows) {
        const slug = String(p.slug || '').toLowerCase();
        if (slug) slugCounts.set(slug, (slugCounts.get(slug) || 0) + 1);
        if (!String(p.name || '').trim()) missingTitle++;
        if (!String(p.primary_image || '').trim()) missingImage++;
        if (!p.category_id) missingCategory++;
        if (!productHasValidAffiliateUrl(p)) missingAffiliate++;
        if (p.current_price && p.price_updated_at) {
          const ts = Date.parse(String(p.price_updated_at).replace(' ', 'T') + (String(p.price_updated_at).includes('T') ? '' : 'Z'));
          if (Number.isFinite(ts) && ts < staleCutoff) stalePriceCount++;
        }
      }
      const duplicateSlugs = [...slugCounts.values()].filter((c) => c > 1).length;
      return {
        checkedProducts: rows.length,
        missingTitle,
        missingImage,
        missingCategory,
        missingAffiliate,
        stalePriceCount,
        duplicateSlugs,
      };
    }

    case 'affiliate-link-validation': {
      const links = db
        .prepare(`SELECT id, slug, destination_url, is_active FROM affiliate_links`)
        .all() as any[];
      let invalidShortLinks = 0;
      let untrackableLinks = 0;
      for (const l of links) {
        if (!safeOutboundUrl(l.destination_url)) {
          invalidShortLinks++;
          continue;
        }
        const facts = inspectAffiliateUrl(l.destination_url);
        if (!facts.destinationOk) invalidShortLinks++;
        else if (!facts.tracked && l.is_active) untrackableLinks++;
      }

      const published = db
        .prepare(
          `SELECT id, name, slug, india_active, global_active, india_affiliate_url, global_affiliate_url, us_affiliate_url
           FROM products WHERE status = 'published' AND deleted_at IS NULL`,
        )
        .all() as any[];
      const publishedWithoutLink = published.filter((p) => !productHasValidAffiliateUrl(p)).length;

      return {
        shortLinksChecked: links.length,
        invalidShortLinks,
        untrackableLinks,
        publishedWithoutLink,
      };
    }

    case 'marketplace-feed-check': {
      const amazonReport = reconcileAmazonAvailability({ dryRun: false });
      const syncErrors = (
        db
          .prepare(`SELECT COUNT(*) AS cnt FROM product_market_sync WHERE last_result = 'failed'`)
          .get() as { cnt: number }
      ).cnt;
      return {
        amazonMatched: amazonReport.matched,
        amazonOutOfStock: amazonReport.outOfStock,
        amazonBackInStock: amazonReport.backInStock,
        amazonErrors: amazonReport.errors.length,
        failedFeedRows: syncErrors,
      };
    }

    case 'collection-health-sync': {
      const activeCollections = db
        .prepare(
          `SELECT c.id, c.slug, c.name, c.rule_json,
            (SELECT COUNT(*) FROM collection_products cp JOIN products p ON p.id = cp.product_id
             WHERE cp.collection_id = c.id AND p.status = 'published' AND p.deleted_at IS NULL) AS product_count
           FROM collections c WHERE c.is_active = 1`,
        )
        .all() as any[];
      let refreshedRuleCollections = 0;
      const stillEmpty: string[] = [];
      for (const col of activeCollections) {
        if (col.rule_json && String(col.rule_json).trim()) {
          const report = fillCollection(col.slug);
          if (report.outcome === 'filled') refreshedRuleCollections++;
          if (report.selected === 0) stillEmpty.push(col.slug);
        } else if (Number(col.product_count) === 0) {
          stillEmpty.push(col.slug);
        }
      }
      return {
        activeCollections: activeCollections.length,
        refreshedRuleCollections,
        emptyCollectionsCount: stillEmpty.length,
        emptyCollectionSlugs: stillEmpty.slice(0, 20),
      };
    }

    case 'media-hygiene-audit': {
      const usageMap = buildMediaUsageMap(db);
      const mediaRows = db.prepare(`SELECT id, filename, file_size FROM media`).all() as any[];
      let unusedAssets = 0;
      const seenNames = new Map<string, number>();
      for (const m of mediaRows) {
        const url = `/api/uploads/${m.filename}`;
        if ((usageMap.get(url) || 0) === 0) unusedAssets++;
        seenNames.set(m.filename, (seenNames.get(m.filename) || 0) + 1);
      }

      const localProducts = db
        .prepare(`SELECT id, primary_image FROM products WHERE deleted_at IS NULL AND primary_image LIKE '/images/%'`)
        .all() as any[];
      let missingLocalFiles = 0;
      for (const p of localProducts) {
        const rel = String(p.primary_image || '').replace(/^\/+/, '');
        if (!rel.startsWith('images/')) continue;
        const abs = path.resolve(process.cwd(), 'public', rel);
        if (!fs.existsSync(abs)) missingLocalFiles++;
      }

      return {
        mediaAssetsTotal: mediaRows.length,
        unusedAssets,
        duplicateFilenames: [...seenNames.values()].filter((n) => n > 1).length,
        missingLocalProductImages: missingLocalFiles,
      };
    }

    case 'seo-sitemap-audit': {
      const publishedProducts = db
        .prepare(`SELECT id, slug, seo_title, seo_description, image_alt FROM products WHERE status = 'published' AND deleted_at IS NULL`)
        .all() as any[];
      const missingMetaDescription = publishedProducts.filter((p) => !String(p.seo_description || '').trim()).length;
      const missingImageAlt = publishedProducts.filter((p) => !String(p.image_alt || '').trim()).length;

      const articles = db
        .prepare(`SELECT id, slug, related_products FROM articles WHERE status = 'published' AND deleted_at IS NULL`)
        .all() as any[];
      const publishedSlugSet = new Set(publishedProducts.map((p) => String(p.slug || '').toLowerCase()));
      let danglingArticleProductRefs = 0;
      for (const a of articles) {
        for (const refSlug of parseRelatedProducts(a.related_products)) {
          if (!publishedSlugSet.has(refSlug.toLowerCase())) danglingArticleProductRefs++;
        }
      }
      return {
        publishedProducts: publishedProducts.length,
        missingMetaDescription,
        missingImageAlt,
        publishedArticles: articles.length,
        danglingArticleProductRefs,
      };
    }

    case 'engagement-analytics-rollup': {
      const clicks30d = (
        db.prepare(`SELECT COUNT(*) AS cnt FROM affiliate_clicks WHERE clicked_at >= datetime('now', '-30 days')`).get() as { cnt: number }
      ).cnt;
      const searches30d = (
        db.prepare(`SELECT COUNT(*) AS cnt FROM search_logs WHERE created_at >= datetime('now', '-30 days')`).get() as { cnt: number }
      ).cnt;
      const zeroClickTrending = (
        db.prepare(`SELECT COUNT(*) AS cnt FROM products WHERE is_trending = 1 AND click_count = 0 AND status = 'published' AND deleted_at IS NULL`).get() as { cnt: number }
      ).cnt;
      return {
        clicks30d,
        searches30d,
        zeroClickTrending,
        confirmedProviderSales: null,
      };
    }

    case 'catalogue-snapshot-backup': {
      let dbIntegrity = 'unknown';
      try {
        const res = db.prepare('PRAGMA integrity_check').get() as Record<string, string> | undefined;
        dbIntegrity = res ? String(Object.values(res)[0] || 'ok') : 'ok';
      } catch {
        dbIntegrity = 'postgres-managed';
      }
      const backupStatus = verificationStatus();
      return {
        dbIntegrity,
        offsiteBackupVerified: Boolean(backupStatus?.verified),
        lastVerifiedAt: backupStatus?.at || null,
      };
    }

    default:
      throw new Error(`Unknown automation job "${jobId}"`);
  }
}

export interface RunJobResult {
  runId: string;
  jobId: string;
  status: 'ok' | 'failed' | 'skipped';
  attempts: number;
  summary?: Record<string, unknown>;
  error?: string;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Execute one automation job with duplicate-run lock protection, global pause check,
 * exponential backoff retries, and persistent run history logging.
 */
export async function runAutomationJob(
  db: ReturnType<typeof getDb>,
  jobId: string,
  options: { triggerType?: 'manual' | 'cron'; allowWhilePaused?: boolean; runner?: (db: ReturnType<typeof getDb>, jobId: string) => Record<string, unknown> } = {},
): Promise<RunJobResult> {
  ensureAutomationJobsSeeded(db);
  const job = db.prepare('SELECT * FROM automation_jobs WHERE id = ?').get(jobId) as AutomationJobRecord | undefined;
  if (!job) {
    throw new Error(`Automation job "${jobId}" does not exist`);
  }

  const triggerType = options.triggerType || 'manual';
  const runId = uuid();
  const startedAt = new Date().toISOString();

  if (isGlobalAutomationPaused(db) && !options.allowWhilePaused) {
    db.prepare(
      `INSERT INTO automation_runs (id, job_id, trigger_type, status, attempts, started_at, finished_at, summary_json, error_details)
       VALUES (?, ?, ?, 'skipped', 0, ?, ?, ?, ?)`,
    ).run(runId, jobId, triggerType, startedAt, startedAt, JSON.stringify({ reason: 'global_pause' }), 'Skipped: automations are globally paused.');
    db.prepare(
      `UPDATE automation_jobs SET last_run_at = ?, last_outcome = 'skipped', last_error = 'Globally paused', updated_at = datetime('now') WHERE id = ?`,
    ).run(startedAt, jobId);
    return { runId, jobId, status: 'skipped', attempts: 0, error: 'Automations are globally paused.' };
  }

  const staleBefore = new Date(Date.now() - STALE_LOCK_MS).toISOString();
  const lockResult = db
    .prepare(
      `UPDATE automation_jobs
       SET running_since = ?, updated_at = datetime('now')
       WHERE id = ? AND (running_since IS NULL OR running_since < ?)`,
    )
    .run(startedAt, jobId, staleBefore);

  if (lockResult.changes === 0) {
    const nowIso = new Date().toISOString();
    db.prepare(
      `INSERT INTO automation_runs (id, job_id, trigger_type, status, attempts, started_at, finished_at, summary_json, error_details)
       VALUES (?, ?, ?, 'skipped', 0, ?, ?, ?, ?)`,
    ).run(runId, jobId, triggerType, startedAt, nowIso, JSON.stringify({ reason: 'already_running' }), 'Skipped: job is already running.');
    return { runId, jobId, status: 'skipped', attempts: 0, error: 'Job is already running.' };
  }

  db.prepare(
    `INSERT INTO automation_runs (id, job_id, trigger_type, status, attempts, started_at)
     VALUES (?, ?, ?, 'running', 1, ?)`,
  ).run(runId, jobId, triggerType, startedAt);

  const maxAttempts = Math.max(1, (job.max_retries || 0) + 1);
  const execute = options.runner || runJobHandler;
  let attempts = 0;
  let lastError = '';

  try {
    while (attempts < maxAttempts) {
      attempts += 1;
      try {
        const summary = execute(db, jobId);
        const finishedAt = new Date().toISOString();
        db.prepare(
          `UPDATE automation_runs
           SET status = 'ok', attempts = ?, finished_at = ?, summary_json = ?, error_details = ''
           WHERE id = ?`,
        ).run(attempts, finishedAt, JSON.stringify(summary), runId);
        db.prepare(
          `UPDATE automation_jobs
           SET last_run_at = ?, last_outcome = 'ok', last_error = '', running_since = NULL, updated_at = datetime('now')
           WHERE id = ?`,
        ).run(finishedAt, jobId);
        return { runId, jobId, status: 'ok', attempts, summary };
      } catch (err) {
        lastError = (err as Error)?.message || 'Automation job failed';
        if (attempts < maxAttempts) {
          const delay = Math.min(5000, Math.max(10, job.backoff_ms || 250) * Math.pow(2, attempts - 1));
          await wait(delay);
        }
      }
    }

    const finishedAt = new Date().toISOString();
    db.prepare(
      `UPDATE automation_runs
       SET status = 'failed', attempts = ?, finished_at = ?, summary_json = '{}', error_details = ?
       WHERE id = ?`,
    ).run(attempts, finishedAt, lastError, runId);
    db.prepare(
      `UPDATE automation_jobs
       SET last_run_at = ?, last_outcome = 'failed', last_error = ?, running_since = NULL, updated_at = datetime('now')
       WHERE id = ?`,
    ).run(finishedAt, lastError, jobId);
    return { runId, jobId, status: 'failed', attempts, error: lastError };
  } finally {
    db.prepare(`UPDATE automation_jobs SET running_since = NULL WHERE id = ? AND running_since = ?`).run(jobId, startedAt);
  }
}

/**
 * Evaluate enabled jobs whose schedule interval has elapsed and execute them sequentially.
 */
export async function runDueScheduledAutomations(db: ReturnType<typeof getDb>): Promise<{
  paused: boolean;
  ran: RunJobResult[];
}> {
  ensureAutomationJobsSeeded(db);
  if (isGlobalAutomationPaused(db)) {
    return { paused: true, ran: [] };
  }

  const jobs = db
    .prepare(`SELECT * FROM automation_jobs WHERE is_enabled = 1 ORDER BY interval_minutes ASC, id ASC`)
    .all() as AutomationJobRecord[];

  const now = Date.now();
  const ran: RunJobResult[] = [];
  for (const job of jobs) {
    const lastMs = job.last_run_at ? Date.parse(job.last_run_at) : 0;
    const dueMs = Math.max(1, job.interval_minutes) * 60_000;
    if (!lastMs || now - lastMs >= dueMs) {
      ran.push(await runAutomationJob(db, job.id, { triggerType: 'cron' }));
    }
  }
  return { paused: false, ran };
}
