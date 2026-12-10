import { initializeDatabase, seedRoles, seedAdmin, seedHomepageSections, seedSettings, seedArticleCategories, seedPages, seedHeroSlides } from './schema';
import { seedDemoData } from './seed-demo';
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
    populateCategoryContent();
    populateProductContent();
    initialized = true;
    // The off-host copy of the catalogue starts itself. A no-op unless the host
    // has SUPABASE_URL and a service key, so an unconfigured install is silent.
    try {
      startOffsiteBackupSchedule();
    } catch {
      /* a backup scheduler must never prevent the site from booting */
    }
    // MARKETPLACE SYNC (owner, 2026-12-10): the catalogue follows the
    // marketplace from inside the running process, so it does not depend on a
    // GitHub secret being copied between dashboards. Same class as the backup
    // scheduler above: hourly, unref'd, does nothing when no row is tracked, and
    // never prevents boot.
    try {
      const { startMarketplaceSyncSchedule } = require('./marketplace-sync/scheduler');
      startMarketplaceSyncSchedule();
    } catch {
      /* a sync scheduler must never prevent the site from booting */
    }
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
