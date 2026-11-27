import { initializeDatabase, seedRoles, seedAdmin, seedHomepageSections, seedSettings, seedArticleCategories, seedPages, seedHeroSlides } from './schema';
import { seedDemoData } from './seed-demo';
import { seedShippedCatalogue } from './seed-catalogue';
import { populateCategoryContent } from './populate-category-content';
import { populateProductContent } from './populate-product-content';
import { seedChrome } from './chrome';
import getDb from './db';
import { startOffsiteBackupSchedule } from './offsite-backup';

let initialized = false;

export function ensureDbReady() {
  if (initialized) return;
  try {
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
    seedShippedCatalogue();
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
  } catch (e) {
    console.error('Database initialization error:', e);
    throw e;
  }
}
