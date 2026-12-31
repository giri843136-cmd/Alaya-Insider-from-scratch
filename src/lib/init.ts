import { repairCategories } from './verified-categories';
import { initializeDatabase, seedRoles, seedAdmin, seedHomepageSections, seedSettings, seedArticleCategories, seedPages, seedHeroSlides } from './schema';
import { seedDemoData } from './seed-demo';
import { publishJournalSeeds } from './journal-publish';
import { seedShippedCatalogue } from './seed-catalogue';
import { populateCategoryContent } from './populate-category-content';
import { populateProductContent } from './populate-product-content';
import { seedChrome } from './chrome';
import getDb from './db';
import { startOffsiteBackupSchedule } from './offsite-backup';
import { startAuthorizedDummyCleanup } from './authorized-dummy-cleanup';
import { startApprovedGalleryBackfill } from './approved-gallery-backfill';
import fs from 'fs';
import { resolveDbLocation } from './db-path';

let initialized = false;

export function ensureDbReady() {
  if (initialized) return;
  try {
    // Did a database already exist before this process opened it? Asked BEFORE
    // initializeDatabase(), because that call creates the file. The answer is
    // what stops an empty (or wiped) database from being quietly repopulated
    // with the build-time catalogue — owner brief 2026-11-27, §8.
    let dbFileExisted = false;
    try {
      dbFileExisted = fs.existsSync(resolveDbLocation().path);
    } catch {
      /* unresolvable location: fall through with the conservative answer */
    }
    initializeDatabase();
    seedRoles();
    seedAdmin();
    seedHomepageSections();
    seedSettings();
    seedArticleCategories();
    seedPages();
    seedHeroSlides();
    // JOB B (2026-11-20): menus + announcement settings, idempotently. Runs
    // after the schema so a pre-populated production DB gets the chrome rows.
    seedChrome(getDb());
    // The catalogue that ships with the build (owner decision 2026-11-26):
    // loads once, only on a production boot whose products table is empty, so
    // the storefront and the autocomplete have products to show. Runs BEFORE
    // seedDemoData, which then sees a catalogue and stands down.
    seedShippedCatalogue(getDb(), { dbFileExisted });
    seedDemoData();
    // SMART SHOPPING GUIDES (owner, 2026-12-11). Idempotent by slug and it never
    // overwrites an edited article, so this is safe on every boot. Runs after the
    // article categories exist and through the real claim gate.
    try {
      publishJournalSeeds();
    } catch {
      /* a journal seed must never prevent the site from booting */
    }
    // Content population is idempotent but not free; re-run only when the
    // last run is older than a week (new categories/products need filling).
    try {
      const last = getDb().prepare("SELECT value FROM site_settings WHERE key = 'content_populated_at'").get() as any;
      const stale = !last || Date.now() - Date.parse(last.value) > 7 * 24 * 3_600_000;
      if (stale) {
        populateCategoryContent();
        populateProductContent();
        getDb().prepare("INSERT OR REPLACE INTO site_settings (key, value) VALUES ('content_populated_at', ?)").run(new Date().toISOString());
      }
    } catch {
      populateCategoryContent();
      populateProductContent();
    }
    try {
      repairCategories(getDb());
    } catch {
      console.warn('[catalogue] Category repair rolled back. Check the recorded assignments.');
    }
    initialized = true;
    // The off-host copy of the catalogue starts itself. A no-op unless the host
    // has SUPABASE_URL and a service key, so an unconfigured install is silent.
    try {
      startOffsiteBackupSchedule();
    } catch {
      /* a backup scheduler must never prevent the site from booting */
    }
    // MARKETPLACE SYNC (owner, 2026-12-10: "Automatic").
    //
    // TWO independent triggers, because "automatic" must survive either of them
    // being unavailable:
    //
    //   1. an in-process hourly timer (this call) — works with no secret, no
    //      second dashboard, nothing to configure;
    //   2. the host cron hitting /api/cron/marketplace-sync, and the GitHub
    //      workflow that exists as a public run record.
    //
    // Both paths call the SAME writer, and the writer keeps its own timestamps,
    // so two triggers cannot double-write a price. Same class as the backup
    // scheduler above: hourly, unref'd, does nothing when no row is tracked, and
    // never prevents boot.
    //
    // The boot pass runs on a timer rather than inline: initializeDatabase() is
    // on the critical path of the first request, and downloading a 3 MB feed
    // there would slow the site's first paint for a maintenance task.
    try {
      const { startMarketplaceSyncSchedule } = require('./marketplace-sync/scheduler');
      if (!process.env.JEST_WORKER_ID) startMarketplaceSyncSchedule();
    } catch {
      /* a sync scheduler must never prevent the site from booting */
    }
    if (process.env.NODE_ENV === 'production' && process.env.NEXT_PHASE !== 'phase-production-build' && !process.env.JEST_WORKER_ID) {
      void import('./insider-mail').then(m => m.startLetterSchedule()).catch(() => console.warn('[newsletter] Scheduler unavailable'));
    }
    if (!process.env.JEST_WORKER_ID) void import('./discovery/recovery').then(m=>m.startDiscoveryRecovery()).catch(()=>console.warn('[discovery] Recovery scheduler unavailable'));
    if (!process.env.JEST_WORKER_ID) void import('./discovery/photo-sync').then(m=>m.startPhotoSync()).catch(()=>console.warn('[discovery] Photo sync unavailable'));
    try {
      startAuthorizedDummyCleanup();
    } catch {
      /* a guarded one-time catalogue cleanup must never prevent the site from booting */
    }
    try {
      startApprovedGalleryBackfill();
    } catch {
      /* a guarded gallery repair must never prevent the site from booting */
    }
  } catch (e) {
    console.error('Database initialization error:', e);
    throw e;
  }
}
