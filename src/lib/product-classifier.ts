/**
 * PRODUCT AUTO-CLASSIFICATION — import segregation without a code change
 * per feed.
 *
 * A raw feed arrives with titles and, often, the supplier's own category
 * string, but no site category. Instead of refusing the batch (or filing
 * everything under one default), the importer asks this module:
 *
 *   1. LEARNED MAP — a previous import (or an admin) already placed this
 *      supplier category before; reuse that placement. The map is data
 *      (`import_category_map`), never a hand-edited file, and it grows with
 *      every successful classification.
 *   2. SUPPLIER MATCH — score the supplier category string against the
 *      existing taxonomy (token overlap on names/slugs).
 *   3. TITLE RULES — keyword → department/category rules over the product
 *      name, falling back to the fashion/footwear/beauty roots the site
 *      already uses.
 *
 * Unknown categories are CREATED (as a child of the best-matching root) with
 * a warning, never refused. Every result carries a confidence; the importer
 * only auto-publishes at high confidence and keeps everything else a draft
 * for one-click review.
 *
 * The classifier also tags the row at import time (wardrobe role, audience,
 * shade) via the shared `describe`/`shadeOf` vocabulary, so 3D and looks
 * filtering works on stored attributes instead of re-deriving them per render.
 */
import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { describe, shadeOf } from './wardrobe';

export type Classification = {
  categoryId: string | null;
  subcategoryId: string | null;
  confidence: number; // 0..1
  source: 'learned' | 'supplier' | 'title' | 'none';
  tags: string[];
  role: string | null;
  audience: string | null;
  shade: string;
  note: string;
};

export function ensureClassifierTables(db: Database.Database): void {
  db.exec(`CREATE TABLE IF NOT EXISTS import_category_map (
    key TEXT PRIMARY KEY,
    category_id TEXT NOT NULL,
    subcategory_id TEXT,
    hits INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
}

export function slugifyClassifier(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\x00-\x7F]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function findBySlug(db: Database.Database, slug: string, parentId: string | null = null): string | null {
  const row = parentId
    ? db.prepare('SELECT id FROM categories WHERE slug = ? AND parent_id = ? LIMIT 1').get(slug, parentId)
    : db.prepare('SELECT id FROM categories WHERE slug = ? LIMIT 1').get(slug);
  return (row as { id: string } | undefined)?.id ?? null;
}

function createRoot(db: Database.Database, slug: string): string | null {
  const name = slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  return ensureCategory(db, name, null);
}

export function ensureCategory(db: Database.Database, name: string, parentId: string | null): string | null {
  const clean = name.trim();
  if (!clean) return null;
  const slug = slugifyClassifier(clean);
  if (!slug) return null;
  const existing = findBySlug(db, slug, parentId) ?? findBySlug(db, slug);
  if (existing) return existing;
  const id = randomUUID();
  db.prepare(
    'INSERT INTO categories (id, name, slug, description, parent_id, image, sort_order, is_featured) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  ).run(id, clean, slug, '', parentId, '', 0, 0);
  return id;
}

function tokenize(text: string): string[] {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(/\s+/).filter((t) => t.length > 2);
}

function bestTaxonomyMatch(db: Database.Database, text: string): { id: string; score: number } | null {
  const tokens = tokenize(text);
  if (!tokens.length) return null;
  const rows = db.prepare('SELECT id, name, slug FROM categories').all() as { id: string; name: string; slug: string }[];
  let best: { id: string; score: number } | null = null;
  for (const row of rows) {
    const words = new Set([...tokenize(row.name), ...tokenize(row.slug)]);
    const hits = tokens.filter((t) => words.has(t)).length;
    if (!hits) continue;
    const score = hits / Math.max(tokens.length, words.size);
    if (!best || score > best.score) best = { id: row.id, score };
  }
  return best && best.score >= 0.4 ? best : null;
}

// Title keyword rules → [department slug, category name]. Order matters:
// specific garments before broad roots.
const titleRules: [RegExp, string, string][] = [
  [/\b(sarees?|saris?|lehenga|salwar suit|anarkali|kurta|kurti|palazzo|churidar)\b/i, 'fashion', 'Ethnic wear'],
  [/\b(dress(?:es)?|gowns?|jumpsuits?)\b/i, 'fashion', 'Dresses'],
  [/\b(jeans|trousers?|pants|chinos?|shorts?)\b/i, 'fashion', 'Bottoms'],
  [/\b(t[- ]?shirts?|polo shirts?|blouses?|tops?|shirts?)\b/i, 'fashion', 'Tops and shirts'],
  [/\b(blazers?|jackets?|coats?|cardigans?)\b/i, 'fashion', 'Outerwear'],
  [/\b(sneakers?|trainers?|loafers?|heels?|sandals?|flats?|juttis?|shoes?)\b/i, 'fashion', 'Footwear'],
  [/\b(earrings?|necklaces?|bangles?|bracelets?|watches?|sunglasses?|belts?)\b/i, 'fashion', 'Jewellery and accessories'],
  [/\b(handbags?|tote|satchel|clutch|backpacks?|suitcase|luggage)\b/i, 'travel', 'Bags and luggage'],
  [/\b(headphones|earbuds|speaker|smartphone|phone|charger|power bank|tablet|laptop)\b/i, 'electronics', 'Electronics'],
  [/\b(perfume|fragrance|lipstick|foundation|skincare|face wash|serum)\b/i, 'beauty', 'Beauty and care'],
  [/\b(washing machine|dryer|vacuum|mixer|air fryer|television|tv)\b/i, 'home-appliances', 'Home appliances'],
  [/\b(chair|sofa|armchair|lamp|table|bed|sofa set)\b/i, 'home-kitchen', 'Furniture and home'],
  [/\b(yoga mat|dumbbell|gym|fitness|treadmill)\b/i, 'sports-fitness-outdoors', 'Sports and fitness'],
  [/\b(toy|puzzle|action figure|board game)\b/i, 'toys-games', 'Toys and games'],
  [/\b(drill|screwdriver|tool kit|hammer)\b/i, 'tools-home-improvement-industrial', 'Tools'],
  [/\b(planter|pot|gardening|seed)\b/i, 'lawn-garden', 'Garden'],
];

export function classifyProduct(
  db: Database.Database,
  input: { name: string; supplier_category?: string; category?: string; subcategory?: string },
): Classification {
  ensureClassifierTables(db);
  const tags: string[] = [];
  const described = describe(input.name || '');
  if (described) {
    tags.push(`role:${described.role}`);
    if (described.audience !== 'any') tags.push(`audience:${described.audience}`);
  }
  const shade = shadeOf(input.name || '');
  if (shade) tags.push(`shade:${shade}`);
  const base = { tags, role: described?.role ?? null, audience: described?.audience ?? null, shade };

  const supplierKey = (input.supplier_category || '').trim().toLowerCase();
  if (supplierKey) {
    const learned = db.prepare('SELECT category_id, subcategory_id FROM import_category_map WHERE key = ?').get(supplierKey) as
      | { category_id: string; subcategory_id: string | null }
      | undefined;
    if (learned) {
      db.prepare('UPDATE import_category_map SET hits = hits + 1, updated_at = datetime(\'now\') WHERE key = ?').run(supplierKey);
      return { ...base, categoryId: learned.category_id, subcategoryId: learned.subcategory_id ?? null, confidence: 0.95, source: 'learned', note: `learned placement for "${input.supplier_category}"` };
    }
    const match = bestTaxonomyMatch(db, input.supplier_category || '');
    if (match) {
      recordLearned(db, supplierKey, match.id, null);
      return { ...base, categoryId: match.id, subcategoryId: null, confidence: Math.min(0.9, 0.55 + match.score * 0.35), source: 'supplier', note: `matched supplier category "${input.supplier_category}"` };
    }
  }

  for (const [pattern, department, categoryName] of titleRules) {
    if (!pattern.test(input.name || '')) continue;
    let root = findBySlug(db, department);
    if (!root) root = createRoot(db, department);
    if (!root) continue;
    const categoryId = ensureCategory(db, categoryName, root);
    if (categoryId) {
      if (supplierKey) recordLearned(db, supplierKey, root, categoryId);
      return { ...base, categoryId: root, subcategoryId: categoryId, confidence: 0.8, source: 'title', note: `classified from title into ${categoryName}` };
    }
  }

  // Last resort: the supplier string itself as a new category under the best
  // root we can find (fashion first), rather than refusing the batch.
  if (supplierKey) {
    const root = findBySlug(db, 'fashion') ?? createRoot(db, 'fashion');
    const created = ensureCategory(db, input.supplier_category || '', root);
    if (created) {
      recordLearned(db, supplierKey, root ?? created, root ? created : null);
      return { ...base, categoryId: root ?? created, subcategoryId: root ? created : null, confidence: 0.5, source: 'supplier', note: `created category "${input.supplier_category}"` };
    }
  }
  return { ...base, categoryId: null, subcategoryId: null, confidence: 0, source: 'none', note: 'no classification matched' };
}

function recordLearned(db: Database.Database, key: string, categoryId: string | null, subcategoryId: string | null): void {
  if (!key || !categoryId) return;
  db.prepare(
    `INSERT INTO import_category_map (key, category_id, subcategory_id, hits) VALUES (?, ?, ?, 1)
     ON CONFLICT(key) DO UPDATE SET category_id = excluded.category_id, subcategory_id = excluded.subcategory_id, hits = hits + 1, updated_at = datetime('now')`,
  ).run(key, categoryId, subcategoryId);
}
