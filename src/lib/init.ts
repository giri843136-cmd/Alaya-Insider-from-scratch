import { initializeDatabase, seedRoles, seedAdmin, seedHomepageSections, seedSettings, seedArticleCategories, seedPages, seedHeroSlides } from './schema';
import { seedDemoData } from './seed-demo';
import { populateCategoryContent } from './populate-category-content';
import { populateProductContent } from './populate-product-content';
import { seedChrome } from './chrome';
import getDb from './db';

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
    seedDemoData();
    populateCategoryContent();
    populateProductContent();
    initialized = true;
  } catch (e) {
    console.error('Database initialization error:', e);
    throw e;
  }
}
