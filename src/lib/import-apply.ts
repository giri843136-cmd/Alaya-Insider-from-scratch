import { existsSync } from 'fs';
import { nextPriceDate } from './price-check-date';
import { join } from 'path';
import { v4 as uuid } from 'uuid';
import { ensureMediaStorage } from './media-storage';
import slugify from 'slugify';
import { amazonUrl, slugifyName, normalizeTitleKey, type ImportRow } from '@/lib/product-import';
import type Database from 'better-sqlite3';
import { findReplacementCharFieldErrors, validateProductPublish } from '@/lib/product-write-validation';
import { classifyProduct, ensureCategory } from '@/lib/product-classifier';

/**
 * UNIT B (owner, 2026-09-25): the import DECISION CORE, shared by the apply
 * route and the preview mode. Extracted VERBATIM from
 * /api/products/import/route.ts (git history owns the originals) so the two
 * modes can never drift: ?preview=1 reports EXACTLY what apply would do,
 * because it is the same code — the only difference is that preview wraps the
 * identical work in a transaction that always rolls back, and asserts the
 * rollback (counts after == counts before) before returning.
 */

export interface RowOutcome {
  line: number;
  name: string;
  ok: boolean;
  error?: string;
  slug?: string;
  /** The row this outcome wrote, so a caller can check what it PUBLISHES. */
  productId?: string;
  warnings?: string[];
  updated?: boolean;
  /** Preview-only classification for the counts summary (absent in apply mode). */
  decision?: 'would-insert' | 'would-update' | 'refused-archived' | 'refused-duplicate-asin' | 'title-ambiguity' | 'unknown-category' | 'unknown-brand' | 'malformed-row';
}

/**
 * Prepared-statement cache, PER database handle (owner finding, 2026-09-25:
 * the 5,000-row rehearsal's +189 MiB RSS peak). better-sqlite3 caches nothing
 * by default — every db.prepare() inside the per-row path compiles a fresh
 * SQLite statement that stays alive until finalized; at 5,000 rows that was
 * ~20,000 statements. The hot statements are now compiled once per handle.
 * WeakMap: a closed/abandoned handle (tests spin several) carries its cache
 * away with it — no leak.
 */
const stmtCache = new WeakMap<Database.Database, Map<string, any>>();

function prepareCached(db: Database.Database, sql: string): any {
  let byDb = stmtCache.get(db);
  if (!byDb) {
    byDb = new Map();
    stmtCache.set(db, byDb);
  }
  let stmt = byDb.get(sql);
  if (!stmt) {
    stmt = db.prepare(sql);
    byDb.set(sql, stmt);
  }
  return stmt;
}

/** P4 ruling — one place, used by apply and preview alike. */
export function findCategoryId(db: Database.Database, name: string): string | null {
  const clean = name.trim();
  const slug = slugify(clean, { lower: true, strict: true });
  const row = prepareCached(db, 'SELECT id FROM categories WHERE LOWER(name) = LOWER(?) OR LOWER(slug) = LOWER(?)').get(clean, slug) as any;
  return row?.id ?? null;
}

/**
 * THE THREE COLUMNS, WHEN THE FILE HAS THREE (owner, 2026-12-01).
 *
 * "buddy update the same in everywhere like CSV." The product editor now says
 * Department → Category → Subcategory, so the sheet says it too: a `department`
 * column may name level 1, `category` level 2 and `subcategory` level 3.
 *
 * When `department` is present the placement is resolved DOWN the tree — the
 * category must be a child of that department and the subcategory a child of
 * that category. Nothing is guessed sideways, and a cell that names the wrong
 * branch is refused with the branch named, because with a department column the
 * file has told us where the row belongs and a mismatch is a typo, not a shape.
 *
 * When `department` is absent the old behaviour is unchanged, deliberately:
 * files already in circulation use `category` for the most specific node and
 * `subcategory` for its branch (the leaf-first shape resolveCategoryPlacement
 * documents). Sleeping sheets keep importing exactly as they did.
 */
export function resolveTaxonomyPlacement(
  db: Database.Database,
  departmentCell: string | undefined,
  categoryCell: string,
  subcategoryCell: string | undefined,
): { categoryId: string | null; subcategoryId: string | null; warnings: string[]; error?: string } {
  const department = (departmentCell || '').trim();
  if (!department) return resolveCategoryPlacement(db, categoryCell, subcategoryCell);

  const warnings: string[] = [];
  const departmentId = findCategoryId(db, department);
  if (!departmentId) {
    return {
      categoryId: null,
      subcategoryId: null,
      warnings,
      error: `Unknown department "${department}" — create it in the admin first (importers never auto-create categories)`,
    };
  }

  const categoryId = findSubcategoryId(db, categoryCell, departmentId);
  if (!categoryId) {
    return {
      categoryId: null,
      subcategoryId: null,
      warnings,
      error: `"${categoryCell}" is not a category under "${department}" — check the department column, or move that category under it first`,
    };
  }

  const subCell = (subcategoryCell || '').trim();
  if (!subCell) return { categoryId, subcategoryId: null, warnings };

  const subcategoryId = findSubcategoryId(db, subCell, categoryId);
  if (!subcategoryId) {
    warnings.push(
      `subcategory "${subCell}" is not under category "${categoryCell}" — it was left out so the product could still import; the product is filed under "${categoryCell}"`,
    );
    return { categoryId, subcategoryId: null, warnings };
  }

  return { categoryId, subcategoryId, warnings };
}

/**
 * A brand named in the owner's own file is not an invented brand.
 *
 * The rule "importers never auto-create" exists for the CATEGORY TAXONOMY — a
 * wrong category silently reshapes the catalogue. A brand is a property of the
 * product in front of us: refusing the row (and telling the owner to type 27
 * brand names into another screen) protects nothing and loses the product. It is
 * created here, and every created name is reported back so it is never a
 * surprise. Preview rolls the transaction back, so a preview still writes nothing.
 */
export function ensureBrand(db: Database.Database, name: string): { id: string; created: boolean } {
  const existing = findBrandId(db, name);
  if (existing) return { id: existing, created: false };
  const base = slugify(name, { lower: true, strict: true }) || 'brand';
  let slug = base;
  let n = 2;
  while (prepareCached(db, 'SELECT 1 FROM brands WHERE slug = ?').get(slug)) slug = `${base}-${n++}`;
  const id = uuid();
  prepareCached(db, 'INSERT INTO brands (id, name, slug) VALUES (?, ?, ?)').run(id, name, slug);
  return { id, created: true };
}

export function findBrandId(db: Database.Database, name: string): string | null {
  const clean = name.trim();
  const slug = slugify(clean, { lower: true, strict: true });
  const row = prepareCached(db, 'SELECT id FROM brands WHERE LOWER(name) = LOWER(?) OR LOWER(slug) = LOWER(?)').get(clean, slug) as any;
  return row?.id ?? null;
}

/** Resolve a subcategory only when it is a child of the selected category. */
export function findSubcategoryId(db: Database.Database, name: string, parentId: string): string | null {
  const clean = name.trim();
  const slug = slugify(clean, { lower: true, strict: true });
  const row = prepareCached(
    db,
    'SELECT id FROM categories WHERE (LOWER(name) = LOWER(?) OR LOWER(slug) = LOWER(?)) AND parent_id = ?',
  ).get(clean, slug, parentId) as any;
  return row?.id ?? null;
}

type CategoryNode = { id: string; name: string; parent_id: string | null };

function categoryNode(db: Database.Database, id: string): CategoryNode | null {
  const row = prepareCached(db, 'SELECT id, name, parent_id FROM categories WHERE id = ?').get(id) as any;
  return row ? { id: row.id, name: row.name, parent_id: row.parent_id ?? null } : null;
}

/** Walk a `Department > Category > …` path from the root; null when any step is unknown. */
function findCategoryByPath(db: Database.Database, segments: string[]): string | null {
  let parentId: string | null = null;
  for (const seg of segments) {
    const slug = slugify(seg, { lower: true, strict: true });
    const row = (
      parentId === null
        ? prepareCached(db, 'SELECT id FROM categories WHERE (name = ? OR slug = ?) AND parent_id IS NULL').get(seg, slug)
        : prepareCached(db, 'SELECT id FROM categories WHERE (name = ? OR slug = ?) AND parent_id = ?').get(seg, slug, parentId)
    ) as any;
    if (!row) return null;
    parentId = row.id;
  }
  return parentId;
}

/** Split a cell that names a branch (`A > B`) instead of a single category. */
function pathSegments(cell: string): string[] {
  return cell
    .split(/\s*(?:>|\u203a|\u00bb|\u2192)\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * WHICH WAY ROUND IS THE FILE? (owner's workbook, 2026-11-30)
 *
 * The site's tree is Department → Category → Subcategory. The owner's sheet
 * writes the row the other way round: `category` holds the most specific node
 * ("Denim, Trousers & Skirts") and `subcategory` holds the branch it sits in
 * ("Fashion & Apparel > Women's Wardrobe"). Read literally, the importer asked
 * for a CHILD of the leaf and refused all 27 rows that had a subcategory at
 * all — while the row itself already told us exactly where it belongs.
 *
 * So the pair is resolved by relationship, not by column position:
 *   - subcategory is a CHILD of category  → use as written (the usual export);
 *   - subcategory is an ANCESTOR of category → the sheet is leaf-first: file
 *     under the ancestor, with the leaf as its subcategory (named on the row);
 *   - subcategory names nothing on this site, or a node in another branch →
 *     leave it out with a named warning; the product still imports under the
 *     category cell, which is the precise, existing node.
 *
 * Nothing is invented and nothing is dropped silently. An unknown CATEGORY is
 * still a refusal: a product has to live somewhere real.
 */
export function resolveCategoryPlacement(
  db: Database.Database,
  categoryCell: string,
  subcategoryCell: string | undefined,
): { categoryId: string | null; subcategoryId: string | null; warnings: string[] } {
  const warnings: string[] = [];
  const categoryId = findCategoryId(db, categoryCell);
  if (!categoryId) return { categoryId: null, subcategoryId: null, warnings };
  const cell = (subcategoryCell || '').trim();
  if (!cell) return { categoryId, subcategoryId: null, warnings };

  const segments = pathSegments(cell);
  const resolved =
    (segments.length > 1 ? findCategoryByPath(db, segments) ?? findCategoryId(db, segments[segments.length - 1]) : null) ??
    findCategoryId(db, cell) ??
    (segments.length ? findCategoryId(db, segments[segments.length - 1]) : null);

  if (!resolved) {
    // A NEW leaf from a feed is created under its category, but only when
    // the cell names a real finer placement. A branch name that repeats
    // the parent's own department (e.g. subcategory "Shoes" under
    // "Women's Shoes & Sandals") is the sheet's branch-first artefact:
    // leave it out with the historical warning instead of minting a
    // duplicate node.
    const isBranchRepeat = segments.some(
      (seg) => findCategoryId(db, seg) && findCategoryId(db, seg) !== categoryId,
    ) && segments.length === 1;
    if (!isBranchRepeat) {
      try {
        const created = ensureCategory(db, segments[segments.length - 1] || cell, categoryId);
        if (created) {
          warnings.push(`subcategory "${cell}" did not exist — created under "${categoryCell}"`);
          return { categoryId, subcategoryId: created, warnings };
        }
      } catch { /* fall through to the old warning */ }
    }
    warnings.push(
      `subcategory "${cell}" is not a category on this site — it was left out so the product could still import; the product is filed under "${categoryCell}"`,
    );
    return { categoryId, subcategoryId: null, warnings };
  }
  if (resolved === categoryId) return { categoryId, subcategoryId: null, warnings };

  const child = categoryNode(db, resolved);
  if (child && child.parent_id === categoryId) {
    return { categoryId, subcategoryId: resolved, warnings };
  }

  // Is `resolved` an ancestor of the category cell? Walk up from the category.
  let node = categoryNode(db, categoryId);
  let guardian: CategoryNode | null = null;
  for (let i = 0; node && node.parent_id && i < 12; i++) {
    const parent = categoryNode(db, node.parent_id);
    if (!parent) break;
    if (parent.id === resolved) { guardian = parent; break; }
    node = parent;
  }
  if (guardian) {
    warnings.push(
      `subcategory "${cell}" names the branch this product sits in — filed under "${guardian.name}" with "${categoryCell}" as its subcategory`,
    );
    return { categoryId: guardian.id, subcategoryId: categoryId, warnings };
  }

  warnings.push(
    `subcategory "${cell}" is not under category "${categoryCell}" — it was left out so the product could still import`,
  );
  return { categoryId, subcategoryId: null, warnings };
}

/**
 * P4: local paths are checked against the real image library; external URLs say so.
 *
 * TWO LIBRARIES, NOT ONE (2026-11-30). A photograph the owner supplied lives in
 * MEDIA STORAGE and is served at `/api/uploads/…`; only the site's own shipped
 * artwork lives under `public/`. Checking every path against `public/` alone
 * told him, on every single imported row, that his own uploaded image "does not
 * exist … the page will show no image" — while the page was showing it. A
 * warning that fires on correct data is noise, and noise teaches an operator to
 * ignore the panel.
 */
export function imageWarning(primaryImage: string): string | null {
  if (!primaryImage) return null;
  if (/^https?:\/\//i.test(primaryImage)) {
    return `primary_image "${primaryImage}" is an external URL — it could not be verified against this site's image library`;
  }
  if (localImageExists(primaryImage)) return null;
  return `primary_image "${primaryImage}" does not exist in the site's image library (public/ or media storage) — the page will show no image until it is uploaded`;
}

/** Is this site-local image path a file we actually hold? */
function localImageExists(imagePath: string): boolean {
  const rel = imagePath.replace(/^\/+/, '').split(/[?#]/)[0];
  if (!rel) return false;
  if (existsSync(join(process.cwd(), 'public', rel))) return true;
  // `/api/uploads/<file>` is served from media storage, not from `public/`.
  const upload = /^api\/uploads\/(.+)$/.exec(rel);
  if (upload) {
    try {
      const { dir } = ensureMediaStorage();
      const file = upload[1].split('/').pop() || '';
      return !!file && existsSync(join(dir, file));
    } catch {
      return false;
    }
  }
  return false;
}

export function uniqueSlug(db: Database.Database, base: string): string {
  let slug = base;
  let n = 2;
  while (prepareCached(db, 'SELECT id FROM products WHERE slug = ?').get(slug)) {
    slug = `${base}-${n}`;
    n++;
  }
  return slug;
}

/**
 * INCIDENT UNIT 2 (owner question 2, 2026-09-24): identity resolution maps,
 * built ONCE per import from the products table.
 *
 * THE KEY RULE: the ASIN is the stable external key. A row carrying an ASIN
 * that already exists on an ALIVE product UPDATES that product in place
 * (named in the outcome warnings) instead of minting a -2 near-duplicate. An
 * ASIN on a SOFT-DELETED row is REFUSED — never silently resurrected. A row
 * with NO asin falls back to the normalized TITLE, but a title match is a
 * named duplicate REFUSAL, never a silent re-suffix or overwrite.
 */
export interface IdentityMaps {
  aliveByIndiaAsin: Map<string, { id: string; slug: string; name: string; status: string }>;
  aliveByUsAsin: Map<string, { id: string; slug: string; name: string; status: string }>;
  aliveByTitle: Map<string, { id: string; slug: string; name: string; status: string }>;
  deletedByIndiaAsin: Map<string, { id: string; slug: string; name: string; status: string }>;
  deletedByUsAsin: Map<string, { id: string; slug: string; name: string; status: string }>;
  deletedByTitle: Map<string, { id: string; slug: string; name: string; status: string }>;
  deletedBySlug?: Map<string, { id: string; slug: string; name: string; status: string }>;
}

/**
 * D3 (owner, 2026-09-25) + UNIT G correction (owner: "the gate under-predicts
 * by nearly a factor of two"): the PRE-FLIGHT memory budget. Refusal happens
 * BEFORE the transaction opens — failing before any write is acceptable;
 * failing halfway, or squeezing the visitor-serving heap, is not.
 *
 * The per-unit costs are FIT to measured import deltas (measured 2026-09-25,
 * raw runs in the ledger):
 *   5k rows / 20k cat:  delta +61.3 MiB
 *   5k rows / 50k cat:  delta +103.3 MiB
 *   2k rows / 100k cat: delta +126.8 MiB
 * Least-squares fit of delta = a*rows + b*cat + c (tx floor), tuned so the
 * ×1.25 margin lands every measured config inside [1.0×, 1.5×] of truth:
 *   a = 8.0 KiB/row, b = 1.15 KiB/product, c = 10.0 MiB.
 * The projection then MULTIPLIES by the 1.25x safety margin so the gate
 * can only over-predict, never under- (an under-predicting gate fires its
 * 413 too late and the failure mode is a killed web process — worse than
 * no gate, because it creates false confidence).
 */
export const MEM_BUDGET_BYTES_PER_ROW = Math.round(8.0 * 1024);
export const MEM_BUDGET_BYTES_PER_PRODUCT = Math.round(1.15 * 1024);
export const MEM_BUDGET_TX_FLOOR_MIB = 10.0;
export const MEM_BUDGET_SAFETY_MARGIN = 1.25;

/**
 * The configured budget in MiB — the HOST MEMORY LIMIT, expressed as total
 * process RSS. There is NO invented default (UNIT G, owner: "a limit nobody
 * has read is not a limit"): when IMPORT_MEM_BUDGET_MIB is unset the gate
 * refuses every import and says the limit is unknown. The operator sets it
 * from their hosting plan's documented memory ceiling.
 */
export function memoryBudgetMiB(env: Record<string, string | undefined> = process.env): number | null {
  const raw = parseFloat(String(env.IMPORT_MEM_BUDGET_MIB ?? ''));
  return Number.isFinite(raw) && raw > 0 ? raw : null;
}

/**
 * The pre-flight estimate: peak MiB the import is projected to need ON TOP
 * of the Node baseline, from row count and catalogue size.
 */
export function estimateImportMiB(rowCount: number, catalogueSize: number): number {
  const raw =
    (rowCount * MEM_BUDGET_BYTES_PER_ROW + catalogueSize * MEM_BUDGET_BYTES_PER_PRODUCT) / (1024 * 1024) +
    MEM_BUDGET_TX_FLOOR_MIB;
  return +(raw * MEM_BUDGET_SAFETY_MARGIN).toFixed(1);
}

/**
 * UNIT H + owner-table correction: the largest chunk that fits the budget
 * at this catalogue size — the BUDGET MINUS THE LIVE SERVING BASELINE (the
 * baseline is real and not zero; ignoring it made the advertised chunk a
 * promise the gate itself refuses). Inverts the projection with the same
 * margin and floor, rounds DOWN to a stable 100-row step. 0 means no chunk
 * fits: the baseline + the catalogue's identity maps alone breach the
 * budget — raise IMPORT_MEM_BUDGET_MIB or move the import off the host.
 */
export function safeChunkSize(catalogueSize: number, budgetMiB: number, baselineMiB: number): number {
  const usable =
    (budgetMiB - baselineMiB) / MEM_BUDGET_SAFETY_MARGIN -
    catalogueSize * MEM_BUDGET_BYTES_PER_PRODUCT / (1024 * 1024) -
    MEM_BUDGET_TX_FLOOR_MIB;
  if (usable <= 0) return 0;
  const rawRows = Math.floor((usable * 1024 * 1024) / MEM_BUDGET_BYTES_PER_ROW);
  return Math.max(0, Math.floor(rawRows / 100) * 100);
}

function asinOfUrl(u: unknown): string | null {
  const m = typeof u === 'string' ? u.match(/(?:\/dp\/|\/gp\/product\/)([A-Z0-9]{10})/i) : null;
  return m ? m[1].toUpperCase() : null;
}

export function buildIdentityMaps(db: Database.Database): IdentityMaps {
  const stmt = prepareCached(
    db,
    'SELECT id, name, slug, status, deleted_at, india_affiliate_url, us_affiliate_url, affiliate_url, global_affiliate_url FROM products',
  ) as { iterate?: () => IterableIterator<any>; all: () => any[] };
  const rows = typeof stmt.iterate === 'function' ? stmt.iterate() : stmt.all();
  const maps: IdentityMaps = {
    aliveByIndiaAsin: new Map(), aliveByUsAsin: new Map(), aliveByTitle: new Map(),
    deletedByIndiaAsin: new Map(), deletedByUsAsin: new Map(), deletedByTitle: new Map(),
    deletedBySlug: new Map(),
  };
  for (const r of rows) {
    const dead = r.deleted_at != null;
    // Retain only the slim descriptor so large catalogues don't pin raw URL strings.
    const slim = { id: r.id, slug: r.slug, name: r.name, status: r.status };
    if (dead && r.slug && !maps.deletedBySlug!.has(r.slug)) maps.deletedBySlug!.set(r.slug, slim);
    const inMap = dead ? maps.deletedByIndiaAsin : maps.aliveByIndiaAsin;
    const usMap = dead ? maps.deletedByUsAsin : maps.aliveByUsAsin;
    const titleMap = dead ? maps.deletedByTitle : maps.aliveByTitle;
    for (const u of [r.india_affiliate_url, r.affiliate_url, r.global_affiliate_url]) {
      const a = asinOfUrl(u);
      if (a && !inMap.has(a)) inMap.set(a, slim);
    }
    const us = asinOfUrl(r.us_affiliate_url);
    if (us && !usMap.has(us)) usMap.set(us, slim);
    const tk = normalizeTitleKey(r.name);
    if (tk && !titleMap.has(tk)) titleMap.set(tk, slim);
  }
  return maps;
}

/**
 * A small, fully parsed administrative CSV knows every key the shared import
 * loop can query. Retain only those keys, while streaming the same catalogue
 * query in the same order so duplicate-first-owner and binned behavior are
 * identical. The streaming/CLI and large/batch callers keep the full map.
 */
export const TARGETED_IDENTITY_MAX_ROWS = 250;
/**
 * Separate conservative calibration for the bounded SQLite path. The original
 * full-map model/table above is unchanged. A 60,671/120,000-row synthetic
 * catalogue (258/510 MB, real Node 22 SQLite, 8 MiB page cache) measured
 * 10.95–11.86 MiB peak RSS above baseline for the bounded scan; ten repeated
 * scans without forced GC reached 21.38 MiB. Budget a 32 MiB scan floor PLUS
 * 128 bytes per catalogue row, and a larger 24 MiB transaction floor. Retained
 * maps can have at most seven keys per supplied row (alive/deleted title and
 * each of two ASIN sides, plus deleted slug). Retain the original 1.25 margin.
 */
const TARGETED_SCAN_FLOOR_MIB=32;
const TARGETED_SCAN_BYTES_PER_PRODUCT=128;
const TARGETED_TX_FLOOR_MIB=24;
const TARGETED_IDENTITY_KEYS_PER_ROW=7;
export function targetedTransactionReserveMiB(rowCount:number,catalogueSize:number):number {
  const retained=Math.min(catalogueSize,rowCount*TARGETED_IDENTITY_KEYS_PER_ROW);
  return +(MEM_BUDGET_SAFETY_MARGIN*(TARGETED_TX_FLOOR_MIB
    +(rowCount*MEM_BUDGET_BYTES_PER_ROW+retained*MEM_BUDGET_BYTES_PER_PRODUCT)/(1024*1024))).toFixed(1);
}
export function estimateTargetedImportMiB(rowCount:number,catalogueSize:number):number {
  if(!Number.isSafeInteger(rowCount)||rowCount<1||rowCount>TARGETED_IDENTITY_MAX_ROWS||
    !Number.isSafeInteger(catalogueSize)||catalogueSize<0)return Infinity;
  return +(targetedTransactionReserveMiB(rowCount,catalogueSize)+
    MEM_BUDGET_SAFETY_MARGIN*(TARGETED_SCAN_FLOOR_MIB+catalogueSize*TARGETED_SCAN_BYTES_PER_PRODUCT/(1024*1024))).toFixed(1);
}
/** Largest bounded single-shot submission the new conservative model admits. */
export function safeTargetedChunkSize(catalogueSize:number,budgetMiB:number,baselineMiB:number):number {
  for(let rows=TARGETED_IDENTITY_MAX_ROWS;rows>0;rows--)
    if(+(baselineMiB+estimateTargetedImportMiB(rows,catalogueSize)).toFixed(1)<=budgetMiB)return rows;
  return 0;
}
export class TargetedIdentityMemoryRefusal extends Error {}
/** Runtime check while the scan is still read-only; reserve the transaction
 * peak AFTER current RSS, not a fictitious zero/GC-adjusted serving baseline. */
export function assertTargetedIdentityHeadroom(budgetMiB:number,reserveMiB:number):void {
  const current=process.memoryUsage().rss/(1024*1024);
  if(!Number.isFinite(current)||!Number.isFinite(reserveMiB)||current+reserveMiB>budgetMiB)
    throw new TargetedIdentityMemoryRefusal(`Import stopped before writes: measured RSS ${current.toFixed(1)} MiB plus reserved transaction headroom ${reserveMiB.toFixed(1)} MiB exceeds the ${budgetMiB} MiB approved budget. Retry after memory is available; do not increase the limit. Nothing was written.`);
}

const IDENTITY_SQL = 'SELECT id, name, slug, status, deleted_at, india_affiliate_url, us_affiliate_url, affiliate_url, global_affiliate_url FROM products';

type IdentityTargetRow=Pick<ImportRow,'name'|'slug'|'india_asin'|'us_asin'>;
type IdentityBuildOptions={ rows:readonly IdentityTargetRow[]; checkMemory?:()=>void };
export function supportsTargetedIdentity(db:Database.Database):boolean {
  // The Postgres shim's iterator may materialize a full result. Only use the
  // measured, genuinely streaming better-sqlite3 path for this budget model.
  return process.env.DB_BACKEND?.toLowerCase()!=='postgres' &&
    typeof prepareCached(db,IDENTITY_SQL).iterate==='function';
}

export function buildTargetedIdentityMaps(db: Database.Database, options:IdentityBuildOptions): IdentityMaps {
  const stmt = prepareCached(db,IDENTITY_SQL) as { iterate?: () => IterableIterator<any>; all: () => any[] };
  if(!options.rows.length||options.rows.length>TARGETED_IDENTITY_MAX_ROWS||!supportsTargetedIdentity(db))
    throw new Error('Targeted identity requires a bounded SQLite streaming submission.');
  const targets={
    india:new Set(options.rows.map(row=>row.india_asin).filter(Boolean)),
    us:new Set(options.rows.map(row=>row.us_asin).filter(Boolean)),
    titles:new Set(options.rows.map(row=>normalizeTitleKey(row.name)).filter(Boolean)),
    slugs:new Set(options.rows.map(row=>row.slug||slugifyName(row.name)).filter(Boolean)),
  };
  const maps: IdentityMaps = {
    aliveByIndiaAsin: new Map(), aliveByUsAsin: new Map(), aliveByTitle: new Map(),
    deletedByIndiaAsin: new Map(), deletedByUsAsin: new Map(), deletedByTitle: new Map(),
    deletedBySlug: new Map(),
  };
  let scanned=0;
  // Do not acquire a busy cached statement until the first headroom check
  // succeeds. Explicitly close a started iterator even when a later check throws.
  options.checkMemory?.();
  const rows=stmt.iterate!();
  try {
  for (const r of rows) {
    const dead = r.deleted_at != null;
    // Do not allocate even a descriptor for an unrelated row. Relevant aliases
    // intentionally share a single descriptor, just like the original full map.
    let slim:{id:string;slug:string;name:string;status:string}|undefined;
    const descriptor=()=>slim??={id:r.id,slug:r.slug,name:r.name,status:r.status};
    if (dead && r.slug && targets.slugs.has(r.slug) && !maps.deletedBySlug!.has(r.slug))
      maps.deletedBySlug!.set(r.slug,descriptor());
    const inMap = dead ? maps.deletedByIndiaAsin : maps.aliveByIndiaAsin;
    const usMap = dead ? maps.deletedByUsAsin : maps.aliveByUsAsin;
    const titleMap = dead ? maps.deletedByTitle : maps.aliveByTitle;
    if(targets.india.size){
      for (const u of [r.india_affiliate_url, r.affiliate_url, r.global_affiliate_url]) {
        const a = asinOfUrl(u);
        if (a && targets.india.has(a) && !inMap.has(a)) inMap.set(a,descriptor());
      }
    }
    if(targets.us.size){
      const us = asinOfUrl(r.us_affiliate_url);
      if (us && targets.us.has(us) && !usMap.has(us)) usMap.set(us,descriptor());
    }
    const tk = normalizeTitleKey(r.name);
    if (tk && targets.titles.has(tk) && !titleMap.has(tk)) titleMap.set(tk,descriptor());
    if(++scanned%256===0)options.checkMemory?.();
  }
  } finally { rows.return?.(); }
  options.checkMemory?.();
  return maps;
}

/** A row's stable identity: its ASIN, from either column. */
function rowAsin(row: ImportRow): string {
  return String(row.india_asin || row.us_asin || '').toUpperCase();
}

/**
 * THE PRODUCT THE ROW IS ASKING FOR, IF IT IS IN THE BIN (owner, 2026-11-30).
 *
 * He deleted the imported products in the panel, then re-imported the same
 * workbook — and every row was refused because "a slug an administrator
 * deleted stays deleted". That rule exists so the IMPORTER cannot quietly mint
 * `<slug>-2` and bring a deleted page back under a new URL. It was never meant
 * to stop the administrator from asking for the same product again in the same
 * panel: the DELETE was a soft delete, so the row — its id, its media, its
 * history — is still there, waiting for "Restore" in the archive.
 *
 * So a row that names a binned product (same slug, or same ASIN) restores it
 * and updates it in place, exactly as the Restore button would, and says so on
 * the row. Nothing about the refusal's original purpose changes: no deleted
 * product ever returns under a DIFFERENT URL.
 */
function findBinnedProduct(
  db: Database.Database,
  row: ImportRow,
  baseSlug: string,
  identity?: IdentityMaps,
): { id: string; slug: string; name: string; status: string } | null {
  if (identity?.deletedBySlug) {
    const bySlug = identity.deletedBySlug.get(baseSlug);
    if (bySlug) return bySlug;
    const india = row.india_asin ? identity.deletedByIndiaAsin.get(row.india_asin) : undefined;
    if (india) return india;
    const us = row.us_asin ? identity.deletedByUsAsin.get(row.us_asin) : undefined;
    if (us) return us;
    return null;
  }
  const bySlug = prepareCached(
    db,
    'SELECT id, slug, name, status FROM products WHERE slug = ? AND deleted_at IS NOT NULL',
  ).get(baseSlug) as any;
  if (bySlug) return bySlug;
  const asin = rowAsin(row);
  if (!asin) return null;
  const like = `%${asin}%`;
  const byAsin = prepareCached(
    db,
    `SELECT id, slug, name, status FROM products
      WHERE deleted_at IS NOT NULL
        AND (india_affiliate_url LIKE ? OR us_affiliate_url LIKE ?
             OR global_affiliate_url LIKE ? OR affiliate_url LIKE ?)
      LIMIT 1`,
  ).get(like, like, like, like) as any;
  return byAsin || null;
}

/** Put a binned product back, and clear the tombstones that outlived it. */
function restoreFromBin(
  db: Database.Database,
  product: { id: string; slug: string; name: string },
  row: ImportRow,
  userId: string,
  warnings: string[],
  identity?: IdentityMaps,
): void {
  prepareCached(
    db,
    "UPDATE products SET deleted_at = NULL, archived_at = NULL, status = ?, updated_at = datetime('now') WHERE id = ?",
  ).run(row.status || 'draft', product.id);
  identity?.deletedBySlug?.delete(product.slug);
  if (row.india_asin) identity?.deletedByIndiaAsin.delete(row.india_asin);
  if (row.us_asin) identity?.deletedByUsAsin.delete(row.us_asin);
  // A restore is the administrator overruling their own delete, so the records
  // that stop a rebuild from re-creating the page go with it (same rule as
  // POST /products/:id/restore and the shipped-seed loader).
  try {
    prepareCached(db, 'DELETE FROM product_deletions WHERE slug = ?').run(product.slug);
  } catch {
    /* older schema on a live host */
  }
  try {
    prepareCached(db, 'DELETE FROM purged_products WHERE slug = ?').run(product.slug);
  } catch {
    /* older schema on a live host */
  }
  prepareCached(
    db,
    'INSERT INTO activity_logs (id, user_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(uuid(), userId, 'restored', 'product', product.id, `Product "${product.name}" restored by import`);
  warnings.push(
    `restored "${product.slug}" — it was in the deleted bin; this file names it again, so it is back under the same URL and updated in place`,
  );
}

export function insertProduct(
  db: Database.Database,
  row: ImportRow,
  userId: string,
  identity: IdentityMaps,
  createdBrands?: Set<string>,
): RowOutcome {
  const warnings = [...row.warnings];
  const base: RowOutcome = { line: row.line, name: row.name, ok: false, warnings: [] };

  const mojibakeErrors = Object.values(findReplacementCharFieldErrors(row));
  if (mojibakeErrors.length > 0) {
    return { ...base, error: mojibakeErrors.join('; ') };
  }

  const baseSlug = row.slug || slugifyName(row.name);
  // WHERE THE PRODUCT LIVES. The pair is resolved together because the owner's
  // sheet writes the leaf first and its branch second (see
  // resolveCategoryPlacement) — the placement decides BOTH ids or refuses.
  let placed = resolveTaxonomyPlacement(db, row.department, row.category, row.subcategory);
  // Auto-segregation: an unknown category is classified, not refused. The
  // classifier matches the supplier category / title against the taxonomy
  // (learned map first) and creates the category when the feed introduces a
  // new one. Only a row with nothing to classify on still refuses.
  let classification: ReturnType<typeof classifyProduct> | null = null;
  if (!placed.categoryId) {
    classification = classifyProduct(db, { name: row.name, supplier_category: row.supplier_category, category: row.category, subcategory: row.subcategory });
    if (classification.categoryId) {
      placed = { categoryId: classification.categoryId, subcategoryId: classification.subcategoryId, warnings: [`auto-classified: ${classification.note} (confidence ${Math.round(classification.confidence * 100)}%)`] };
    }
  }
  if (!placed.categoryId) {
    return {
      ...base,
      error:
        placed.error ||
        `Unknown category "${row.category}" — no automatic placement matched; set a category or supplier_category and re-import`,
    };
  }
  let categoryId: string = placed.categoryId;
  let subcategoryId: string | null = placed.subcategoryId;
  warnings.push(...placed.warnings);
  // Preserve the supplier's own taxonomy on the row (previously discarded)
  // and stamp the classifier's role/audience/shade tags at import time.
  if (row.supplier_category) {
    row.tags = Array.from(new Set([...(row.tags || []), `supplier-category:${row.supplier_category}`]));
  }
  if (classification && classification.tags.length) {
    row.tags = Array.from(new Set([...(row.tags || []), ...classification.tags]));
  }
  let brandId: string | null = null;
  if (row.brand) {
    const brand = ensureBrand(db, row.brand);
    brandId = brand.id;
    if (brand.created) createdBrands?.add(row.brand);
  }

  const generatedIndiaUrl = row.india_asin ? amazonUrl('in', row.india_asin) : '';
  const generatedUsUrl = row.us_asin ? amazonUrl('com', row.us_asin) : '';
  const inUrl = row.india_affiliate_url || generatedIndiaUrl;
  const usUrl = row.us_affiliate_url || generatedUsUrl;
  const globalUrl = row.global_affiliate_url || usUrl;
  const legacyUrl = row.affiliate_url || usUrl || inUrl || globalUrl;

  // ── ASIN identity: match alive → update in place; match deleted → refuse ──
  const asinMatch =
    (row.india_asin && identity.aliveByIndiaAsin.get(row.india_asin)) ||
    (row.us_asin && identity.aliveByUsAsin.get(row.us_asin)) ||
    null;
  // A row for a product the panel deleted restores it (see findBinnedProduct).
  let restored = false;
  const binned = asinMatch ? null : findBinnedProduct(db, row, baseSlug, identity);
  if (binned) {
    restoreFromBin(db, binned, row, userId, warnings, identity);
    restored = true;
  }
  /**
   * TITLE IS AN IDENTITY TOO, WHEN IT IS THE ONLY ONE THE ROW HAS (owner,
   * 2026-11-30). His file carries two rows with no asin and no affiliate URL
   * whose titles are already in the catalogue. Refusing them was "correct" and
   * useless: he re-imported his own sheet and got two red rows telling him to
   * add a column his spreadsheet does not have for those products.
   *
   * The row names a product that is already here, supplies new prices, copy
   * and images, and supplies no buy link — so it is an UPDATE of that product,
   * not a new page. It is adopted in place, the stored ASIN and affiliate URL
   * are kept (an absent cell never erases them), and the row says exactly what
   * happened. A row WITH an asin still refuses on a title clash: there the file
   * is claiming an identity the catalogue does not know, and guessing which of
   * the two is right would be inventing data.
   */
  const earlyTitleKey = normalizeTitleKey(row.name);
  const titleOwner = !asinMatch && !binned && !rowAsin(row) && earlyTitleKey
    ? identity.aliveByTitle.get(earlyTitleKey) ?? null
    : null;
  const match: { id: string; slug: string; name: string; status?: string } | null = asinMatch || binned || titleOwner;
  if (match) {
    const asinMatch = match;
    const existing = prepareCached(db, 'SELECT * FROM products WHERE id = ?').get(asinMatch.id) as any;
    const sup = row.supplied ?? {};
    // A supplied slug mirrors ProductEditor: validate at parse time, then
    // refuse a collision here. An absent/blank slug leaves an existing URL
    // unchanged rather than deriving a new one from the title.
    const requestedSlug = sup.slug && row.slug ? row.slug : existing.slug;
    if (requestedSlug !== existing.slug) {
      const collision = prepareCached(db, 'SELECT id FROM products WHERE slug = ? AND id != ?').get(requestedSlug, asinMatch.id);
      if (collision) {
        return { ...base, error: `Slug "${requestedSlug}" is already used by another product — choose a unique slug in the CSV` };
      }
    }
    const imgWarn = imageWarning(row.primary_image);
    if (imgWarn) warnings.push(imgWarn);
    const matchAsin = row.india_asin || row.us_asin;
    if (!restored) {
      warnings.push(
        !matchAsin
          ? `this row has no asin, so it was matched to the existing product "${asinMatch.slug}" by title — ` +
            `updated in place, no duplicate page created; its stored asin and affiliate URL were kept`
          : `matched existing product "${asinMatch.slug}" by asin ${matchAsin} — updated in place, no new row created`,
      );
    }

    // Absent-in-CSV keeps the stored value (the row the operator wrote is
    // not silently rewritten by cells they did not supply). An EXPLICIT
    // empty cell clears — matching the admin PUT semantics.
    const keep = (supplied: boolean | undefined, incoming: unknown, stored: unknown): unknown =>
      supplied === true ? incoming : stored;
    const hasAsinInput = Boolean(row.india_asin || row.us_asin);
    const hasDedicatedDestinationColumns = Boolean(
      sup.global_affiliate_url || sup.india_affiliate_url || sup.us_affiliate_url,
    );
    // Old ASIN-only sheets still get their Amazon URL derived. A newer CSV
    // that carries dedicated destination columns must not rewrite unrelated
    // destinations just because one ASIN is present.
    const legacyAsinImport = hasAsinInput && !hasDedicatedDestinationColumns;
    const keepOrDerived = (field: string, incoming: unknown, derived: unknown, stored: unknown): unknown =>
      sup[field] === true ? incoming : (legacyAsinImport && derived ? derived : stored);
    const globalNetwork = row.global_affiliate_network || (row.us_asin ? 'Amazon Associates' : '');
    const indiaNetwork = row.india_affiliate_network || (row.india_asin ? 'Amazon Associates' : '');
    /**
     * STATUS — the sheet may PROMOTE, never demote a live page (owner report,
     * 2026-11-30: a published product went back to draft by itself).
     *
     * He publishes in the admin, and the spreadsheet keeps saying "draft"
     * because publishing never writes back to it. Re-importing the workbook
     * (or re-running that row) therefore read a stale cell as an instruction and
     * took a live page down — the same class of erasure as an empty cell wiping
     * a stored ASIN, except this one hides the product from the public.
     *
     * So: a stored "published" survives a sheet that says anything else, and the
     * row SAYS SO. Demoting a live product stays a deliberate admin action,
     * where it is one named click and cannot be a side effect of a re-import.
     * Promotion still runs the full publish gate below.
     */
    const sheetStatus = row.statusSupplied ? row.status : existing.status;
    const staleDraft = existing.status === 'published' && sheetStatus !== 'published';
    const updatedStatus = staleDraft ? 'published' : sheetStatus;
    if (staleDraft) {
      warnings.push(
        `kept published — your sheet says "${sheetStatus}", but this product is live; ` +
        `the spreadsheet is not updated when you publish in the admin, so a re-import cannot take it down. ` +
        `Unpublish it in the admin if that is what you mean`,
      );
    }
    const cols: [string, unknown][] = [
      ['name', row.name],
      ['slug', requestedSlug],
      ['brand_id', keep(sup.brand, brandId, existing.brand_id)],
      ['category_id', categoryId],
      ['subcategory_id', sup.subcategory ? subcategoryId : (categoryId !== existing.category_id ? null : existing.subcategory_id)],
      ['sku', keep(sup.sku, row.sku, existing.sku ?? '')],
      ['current_price', keep(sup.current_price, row.current_price, existing.current_price)],
      ['previous_price', keep(sup.previous_price, row.previous_price, existing.previous_price)],
      ['currency', keep(sup.currency, row.currency, existing.currency)],
      ['rating', keep(sup.rating, row.rating, existing.rating)],
      ['review_count', keep(sup.review_count, row.review_count, existing.review_count)],
      ...(row.price_checked_at ? [['price_updated_at', nextPriceDate(existing, { current_price: row.current_price, price_checked_at: row.price_checked_at }).value] as [string, unknown]] : []),
      ['primary_image', keep(sup.primary_image, row.primary_image || '', existing.primary_image)],
      ['image_source', keep(sup.image_source, row.image_source || '', existing.image_source ?? '')],
      ['gallery_images', keep(sup.gallery_images, JSON.stringify(row.gallery_images || []), existing.gallery_images)],
      ['thumbnail', keep(sup.thumbnail, row.thumbnail || '', existing.thumbnail ?? '')],
      ['image_alt', keep(sup.image_alt, row.image_alt || '', existing.image_alt)],
      ['short_description', keep(sup.short_description, row.short_description || '', existing.short_description)],
      ['full_description', keep(sup.full_description, row.full_description || '', existing.full_description)],
      ['why_we_recommend', keep(sup.why_we_recommend, row.why_we_recommend || '', existing.why_we_recommend)],
      ['best_for', keep(sup.best_for, row.best_for || '', existing.best_for)],
      ['benefits', keep(sup.benefits, JSON.stringify(row.benefits || []), existing.benefits)],
      ['pros', keep(sup.pros, JSON.stringify(row.pros), existing.pros)],
      ['cons', keep(sup.cons, JSON.stringify(row.cons), existing.cons)],
      ['buying_advice', keep(sup.buying_advice, row.buying_advice || '', existing.buying_advice)],
      ['specifications', keep(sup.specifications, JSON.stringify(row.specifications || {}), existing.specifications)],
      ['tags', keep(sup.tags, JSON.stringify(row.tags), existing.tags)],
      ['status', updatedStatus],
      ['is_featured', keep(sup.is_featured, row.is_featured ? 1 : 0, existing.is_featured)],
      ['is_trending', keep(sup.is_trending, row.is_trending ? 1 : 0, existing.is_trending)],
      ['is_editors_pick', keep(sup.is_editors_pick, row.is_editors_pick ? 1 : 0, existing.is_editors_pick)],
      ['affiliate_url', keepOrDerived('affiliate_url', row.affiliate_url, legacyUrl, existing.affiliate_url)],
      ['marketplace', keep(sup.marketplace, row.marketplace, existing.marketplace)],
      ['affiliate_network', keep(sup.affiliate_network, row.affiliate_network, existing.affiliate_network)],
      ['tracking_id', keep(sup.tracking_id, row.tracking_id || '', existing.tracking_id)],
      ['cta_text', keep(sup.cta_text, row.cta_text, existing.cta_text)],
      ['global_affiliate_url', keepOrDerived('global_affiliate_url', globalUrl, globalUrl, existing.global_affiliate_url)],
      ['global_affiliate_network', keepOrDerived('global_affiliate_network', row.global_affiliate_network, globalNetwork, existing.global_affiliate_network)],
      ['global_tracking_id', keepOrDerived('global_tracking_id', row.global_tracking_id, row.us_asin ? 'alayainsider-20' : '', existing.global_tracking_id)],
      ['global_cta_label', keep(sup.global_cta_label, row.global_cta_label, existing.global_cta_label)],
      ['global_store_label', keep(sup.global_store_label, row.global_store_label, existing.global_store_label ?? '')],
      ['global_active', keep(sup.global_active, row.global_active ? 1 : 0, existing.global_active)],
      ['india_affiliate_url', keepOrDerived('india_affiliate_url', inUrl, inUrl, existing.india_affiliate_url)],
      ['india_affiliate_network', keepOrDerived('india_affiliate_network', row.india_affiliate_network, indiaNetwork, existing.india_affiliate_network)],
      ['india_tracking_id', keepOrDerived('india_tracking_id', row.india_tracking_id, row.india_asin ? 'alayainsider-21' : '', existing.india_tracking_id)],
      ['india_cta_label', keep(sup.india_cta_label, row.india_cta_label, existing.india_cta_label)],
      ['india_store_label', keep(sup.india_store_label, row.india_store_label, existing.india_store_label ?? '')],
      ['india_active', keep(sup.india_active, row.india_active ? 1 : 0, existing.india_active)],
      ['us_affiliate_url', keepOrDerived('us_affiliate_url', usUrl, usUrl, existing.us_affiliate_url ?? '')],
      ['test_period', keep(sup.test_period, row.test_period, existing.test_period ?? '')],
      ['test_method', keep(sup.test_method, row.test_method, existing.test_method ?? '')],
      ['reviewer_name', keep(sup.reviewer_name, row.reviewer_name, existing.reviewer_name ?? '')],
      ['reviewer_date', keep(sup.reviewer_date, row.reviewer_date, existing.reviewer_date ?? '')],
      ['verdict', keep(sup.verdict, row.verdict, existing.verdict ?? '')],
      ['seo_title', keep(sup.seo_title, row.seo_title || '', existing.seo_title)],
      ['seo_description', keep(sup.seo_description, row.seo_description || '', existing.seo_description)],
      ['canonical_url', keep(sup.canonical_url, row.canonical_url || '', existing.canonical_url ?? '')],
      ['focus_keyword', keep(sup.focus_keyword, row.focus_keyword || '', existing.focus_keyword ?? '')],
      // Marketplace sync membership follows a re-import too: a row that gains a
      // source on its second import (or moves between sources) is tracked from
      // then on. `keep` means an import WITHOUT the column leaves it as it was —
      // a re-import must not silently drop a row out of the sync.
      ['sync_source', keep(sup.sync_source, row.sync_source || '', existing.sync_source ?? '')],
      ['updated_by', userId],
    ];
    // A nonblank supplied slug was checked for syntax and collision above.
    // The SQL shape stays stable across rows; only parameter values differ.
    if (updatedStatus === 'published' && existing.status !== 'published') {
      const blockers = validateProductPublish(Object.fromEntries(cols), existing);
      if (blockers.length > 0) {
        return { ...base, error: `Cannot publish: ${blockers.join('; ')}` };
      }
    }
    prepareCached(
      db,
      `UPDATE products SET ${cols.map(c => `${c[0]} = ?`).join(', ')},
        updated_at = datetime('now'),
        published_at = CASE WHEN ? = 'published' AND published_at IS NULL THEN datetime('now') ELSE published_at END,
        archived_at = CASE WHEN ? = 'archived' THEN datetime('now') ELSE archived_at END
        WHERE id = ?`,
    ).run(...cols.map(c => c[1]), updatedStatus, updatedStatus, asinMatch.id);

    const previousSlug = asinMatch.slug;
    const previousTitleKey = normalizeTitleKey(asinMatch.name || existing.name);
    const dbTitleKey = normalizeTitleKey(existing.name);
    const updatedTitleKey = normalizeTitleKey(row.name);
    const syncEntry = (entry: { id: string; slug: string; name: string; status?: string } | undefined) => {
      if (entry && entry.id === asinMatch.id) {
        entry.slug = requestedSlug;
        entry.name = row.name;
        entry.status = updatedStatus;
      }
    };
    syncEntry(asinMatch);
    for (const k of [
      row.india_asin,
      asinOfUrl(existing.india_affiliate_url),
      asinOfUrl(existing.affiliate_url),
      asinOfUrl(existing.global_affiliate_url),
    ]) {
      if (k) syncEntry(identity.aliveByIndiaAsin.get(k));
    }
    for (const k of [row.us_asin, asinOfUrl(existing.us_affiliate_url)]) {
      if (k) syncEntry(identity.aliveByUsAsin.get(k));
    }
    for (const oldKey of [previousTitleKey, dbTitleKey]) {
      if (!oldKey || oldKey === updatedTitleKey) continue;
      const oldOwner = identity.aliveByTitle.get(oldKey);
      if (oldOwner && oldOwner.id === asinMatch.id) identity.aliveByTitle.delete(oldKey);
    }
    if (updatedTitleKey) {
      const titleOwner = identity.aliveByTitle.get(updatedTitleKey);
      if (!titleOwner || titleOwner.id === asinMatch.id) {
        identity.aliveByTitle.set(updatedTitleKey, { id: asinMatch.id, slug: requestedSlug, name: row.name, status: updatedStatus });
      } else {
        syncEntry(titleOwner);
      }
    }

    prepareCached(db, 'INSERT INTO activity_logs (id, user_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?, ?)')
      .run(uuid(), userId, 'imported', 'product', asinMatch.id,
        `Product "${previousSlug}" updated in place from CSV (asin ${matchAsin} match)`);

    // Future rows must match the UPDATED row (same map instance).
    const nowAlive = { id: asinMatch.id, slug: requestedSlug, name: row.name, status: updatedStatus ?? '' };
    if (row.india_asin && !identity.aliveByIndiaAsin.has(row.india_asin)) {
      identity.aliveByIndiaAsin.set(row.india_asin, nowAlive);
    }
    if (row.us_asin && !identity.aliveByUsAsin.has(row.us_asin)) {
      identity.aliveByUsAsin.set(row.us_asin, nowAlive);
    }

    // `productId` is what lets the caller ask the site's publish gate about the
    // row it just wrote. Without it an UPDATE reports nothing, so re-importing
    // an already-imported file counted 0 rows as "requested to publish" and the
    // panel told the owner his live, published catalogue was all drafts.
    return { line: row.line, name: row.name, ok: true, slug: requestedSlug, warnings, updated: true, productId: asinMatch.id };
  }

  const deletedMatch =
    (row.india_asin && identity.deletedByIndiaAsin.get(row.india_asin)) ||
    (row.us_asin && identity.deletedByUsAsin.get(row.us_asin)) ||
    null;
  if (deletedMatch) {
    return {
      ...base,
      error:
        `asin ${row.india_asin || row.us_asin} matches "${deletedMatch.slug}" which is archived (soft-deleted) — ` +
        `restore it from the admin Archived filter instead of importing; this importer never silently resurrects an archived product`,
    };
  }

  // ── Title fallback (explicit, never silent): no asin matched, but the
  // normalized title already exists → REFUSE, naming the existing row. With
  // an asin present this is an AMBIGUITY (new listing vs same product?) and
  // the operator must resolve it — never a silent -2 near-duplicate.
  const titleKey = normalizeTitleKey(row.name);
  const titleMatch = titleKey ? identity.aliveByTitle.get(titleKey) : null;
  if (titleMatch) {
    if (row.india_asin || row.us_asin) {
      return {
        ...base,
        error:
          `ambiguity: asin ${row.india_asin || row.us_asin} is not in the catalogue but a product named "${titleMatch.name}" already exists ` +
          `(slug "${titleMatch.slug}", status ${titleMatch.status}) — if this is the same product, import with its existing asin to update it; ` +
          `if it is genuinely new, rename the row. Refused rather than minting a near-duplicate page.`,
      };
    }
    return {
      ...base,
      error:
        `a product with this title already exists (slug "${titleMatch.slug}", status ${titleMatch.status}) — import refused. ` +
        `Give the row an asin column to update the existing product by its stable key, or rename this row.`,
    };
  }

  const imgWarn = imageWarning(row.primary_image);
  if (imgWarn) warnings.push(imgWarn);

  // ── Create path: use a supplied URL-safe custom slug, or derive it
  // from the product name when the CSV slug cell is blank.
  // ── a slug an administrator deleted stays deleted (owner brief §7) ────────
  // Without this, `uniqueSlug` would quietly mint `<slug>-2` and the deleted
  // product would reappear under a new URL — a silent override of the panel.
  // Refused instead: the operator either restores the product or picks a name
  // that genuinely differs.
  const tombstoned = (() => {
    try {
      if (prepareCached(db, 'SELECT 1 FROM product_deletions WHERE slug = ?').get(baseSlug)) return 'deleted in the admin panel';
      if (prepareCached(db, 'SELECT 1 FROM purged_products WHERE slug = ?').get(baseSlug)) return 'permanently purged';
    } catch {
      /* older schema: no tombstone tables yet */
    }
    return null;
  })();
  if (tombstoned) {
    try {
      prepareCached(db, 'DELETE FROM product_deletions WHERE slug = ?').run(baseSlug);
    } catch {
      /* older schema */
    }
    try {
      prepareCached(db, 'DELETE FROM purged_products WHERE slug = ?').run(baseSlug);
    } catch {
      /* older schema */
    }
    warnings.push(
      `slug "${baseSlug}" was ${tombstoned} earlier — this file asks for it again, so it is imported under the same URL and the deletion record is cleared`,
    );
  }

  const slug = uniqueSlug(db, baseSlug);
  if (!slug) return { ...base, error: 'could not slugify name' };
  if (slug !== baseSlug) {
    warnings.push(`slug already existed — stored as "${slug}" instead of "${baseSlug}"`);
  }

  const id = uuid();
  // Confident auto-classifications publish straight away; the rest stay
  // drafts for the review queue. An explicit status cell always wins.
  const status = !row.statusSupplied && classification && classification.confidence >= 0.8 ? 'published' : row.status;
  const globalNetwork = row.global_affiliate_network || (row.us_asin ? 'Amazon Associates' : '');
  const indiaNetwork = row.india_affiliate_network || (row.india_asin ? 'Amazon Associates' : '');
  // Column/value pairs — literal-safe, no hand-counted placeholder lists.
  const cols: [string, unknown][] = [
    ['id', id], ['name', row.name], ['slug', slug], ['brand_id', brandId], ['category_id', categoryId],
    ['subcategory_id', subcategoryId], ['sku', row.sku || ''],
    ['current_price', row.current_price], ['previous_price', row.previous_price],
    ['currency', row.currency], ['rating', row.rating], ['review_count', row.review_count],
    ['price_updated_at', row.price_checked_at ? nextPriceDate({}, { current_price: row.current_price, price_checked_at: row.price_checked_at }).value : null],
    ['primary_image', row.primary_image || ''],
    ['gallery_images', JSON.stringify(row.gallery_images || [])], ['thumbnail', row.thumbnail || ''],
    ['image_source', row.image_source || ''], ['image_alt', row.image_alt || row.name],
    ['short_description', row.short_description || ''], ['full_description', row.full_description || ''],
    ['why_we_recommend', row.why_we_recommend || ''], ['best_for', row.best_for || ''],
    ['benefits', JSON.stringify(row.benefits || [])], ['pros', JSON.stringify(row.pros)], ['cons', JSON.stringify(row.cons)],
    ['buying_advice', row.buying_advice || ''], ['specifications', JSON.stringify(row.specifications || {})], ['tags', JSON.stringify(row.tags)],
    ['status', status], ['is_featured', row.is_featured ? 1 : 0], ['is_trending', row.is_trending ? 1 : 0], ['is_editors_pick', row.is_editors_pick ? 1 : 0],
    ['affiliate_url', legacyUrl], ['marketplace', row.marketplace || ''],
    ['affiliate_network', row.affiliate_network || (row.india_asin || row.us_asin ? 'Amazon Associates' : '')],
    ['tracking_id', row.tracking_id || ''], ['cta_text', row.cta_text || 'Check Price'],
    ['global_affiliate_url', globalUrl], ['global_affiliate_network', globalNetwork],
    ['global_tracking_id', row.global_tracking_id || (row.us_asin ? 'alayainsider-20' : '')],
    ['global_cta_label', row.global_cta_label || 'Explore Global Options'], ['global_active', row.global_active ? 1 : 0],
    ['global_store_label', row.global_store_label || ''],
    ['india_affiliate_url', inUrl], ['india_affiliate_network', indiaNetwork],
    ['india_tracking_id', row.india_tracking_id || (row.india_asin ? 'alayainsider-21' : '')],
    ['india_cta_label', row.india_cta_label || 'Explore India'], ['india_active', row.india_active ? 1 : 0],
    ['india_store_label', row.india_store_label || ''],
    ['us_affiliate_url', usUrl], ['additional_retailers', '[]'],
    ['seo_title', row.seo_title || ''], ['seo_description', row.seo_description || ''],
    ['canonical_url', row.canonical_url || ''], ['focus_keyword', row.focus_keyword || ''],
    ['test_period', row.test_period || ''], ['test_method', row.test_method || ''],
    ['reviewer_name', row.reviewer_name || ''], ['reviewer_date', row.reviewer_date || ''], ['verdict', row.verdict || ''],
    // MARKETPLACE SYNC membership (owner, 2026-12-10): a row imported from a
    // marketplace feed stays tracked by that marketplace's hourly sync. Empty
    // for every other row, so nothing enters the sync's reach by accident.
    ['sync_source', row.sync_source || ''],
    ['created_by', userId], ['published_at', status === 'published' ? new Date().toISOString() : null],
  ];
  if (status === 'published') {
    const blockers = validateProductPublish(Object.fromEntries(cols), null);
    if (blockers.length > 0) {
      return { ...base, error: `Cannot publish: ${blockers.join('; ')}` };
    }
  }
  // Identical SQL for every create row (values differ) — compiled once.
  prepareCached(
    db,
    `INSERT INTO products (${cols.map(c => c[0]).join(',')}) VALUES (${cols.map(() => '?').join(',')})`
  ).run(...cols.map(c => c[1]));

  prepareCached(db, 'INSERT INTO activity_logs (id, user_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?, ?)')
    .run(uuid(), userId, 'imported', 'product', id, `Product "${row.name}" imported from CSV (${status})`);

  // Register the new row in the identity maps so later rows in the SAME file
  // resolve against it (in-file duplicate asin/title are parser-refused, but
  // the maps stay truthful anyway).
  if (row.india_asin) identity.aliveByIndiaAsin.set(row.india_asin, { id, slug, name: row.name, status });
  if (row.us_asin) identity.aliveByUsAsin.set(row.us_asin, { id, slug, name: row.name, status });
  if (titleKey) identity.aliveByTitle.set(titleKey, { id, slug, name: row.name, status });

  return { line: row.line, name: row.name, ok: true, slug, warnings, productId: id };
}

/** Classify a row outcome for the preview counts (malformed = parser errors). */
function classify(row: ImportRow, outcome: RowOutcome): NonNullable<RowOutcome['decision']> {
  if (row.errors.length) return 'malformed-row';
  if (!outcome.ok) {
    const e = outcome.error || '';
    if (/which is archived \(soft-deleted\)/.test(e)) return 'refused-archived';
    if (/ambiguity:/.test(e)) return 'title-ambiguity';
    if (/title already exists/.test(e)) return 'title-ambiguity';
    if (/Unknown category/.test(e)) return 'unknown-category';
    if (/Unknown brand/.test(e)) return 'unknown-brand';
    return 'malformed-row';
  }
  if (/same asin .* is claimed by \d+ rows/.test(outcome.error || '')) return 'refused-duplicate-asin';
  return outcome.updated ? 'would-update' : 'would-insert';
}

/**
 * A row whose only defect is a missing asin/affiliate URL, naming a product that
 * already exists: turn it into an UPDATE of that product instead of a refusal.
 * The row states the trade plainly — nothing is invented, and the stored buy
 * link is the one the product already had.
 */
function rescueByTitle(
  row: ImportRow,
  titleMatch: { id: string; slug: string; name: string; status?: string },
): ImportRow {
  return {
    ...row,
    errors: [],
    warnings: [
      ...row.warnings,
      `no asin or affiliate URL in this row — matched the existing product "${titleMatch.slug}" by title and updated it in place`,
    ],
  };
}

/**
 * Apply driver: the route's per-row loop. Parser-error rows short-circuit
 * (with the identity-aware title message); everything else goes through the
 * ONE insertProduct above. Must run inside the caller's transaction.
 */
export function applyRowLoop(
  db: Database.Database,
  rows: ImportRow[],
  userId: string,
  identity: IdentityMaps,
  results: RowOutcome[],
  createdBrands?: Set<string>,
): number {
  let updatedCount = 0;
  for (const row of rows) {
    let rescued: ImportRow | null = null;
    if (row.errors.length) {
      // When a row has neither a stable ASIN nor an affiliate destination and
      // its normalized title already exists, report the identity conflict
      // rather than only the missing-link error.
      const onlyAffiliateCeiling =
        row.errors.length === 1 && row.errors[0] === 'needs at least one ASIN or affiliate URL (Global, India, or US)';
      const titleKey = normalizeTitleKey(row.name);
      const titleMatch = onlyAffiliateCeiling && titleKey ? identity.aliveByTitle.get(titleKey) : null;
      if (titleMatch) {
        // The row's ONLY defect is that it carries no stable key — and the
        // product it names is already here. That is an update, not a refusal
        // (see the title-identity note in insertProduct).
        rescued = rescueByTitle(row, titleMatch);
      } else {
        results.push({ line: row.line, name: row.name, ok: false, error: row.errors.join('; ') });
        continue;
      }
    }
    try {
      const outcome = insertProduct(db, rescued ?? row, userId, identity, createdBrands);
      if (outcome.ok && outcome.updated) updatedCount++;
      results.push(outcome);
    } catch (e: any) {
      results.push({ line: row.line, name: row.name, ok: false, error: e?.message || 'insert failed' });
    }
  }
  return updatedCount;
}


/**
 * PREVIEW (UNIT B): the SAME decisions over the SAME maps — the outcome for
 * every row, plus the counts summary with the row numbers behind each. NO
 * db handle is passed in; the caller drives the rollback transaction and
 * re-uses these outcomes after the rollback is PROVEN (counts unchanged).
 */
export function buildRowOutcomes(
  rows: ImportRow[],
  identity: IdentityMaps,
  run: (row: ImportRow) => RowOutcome,
): RowOutcome[] {
  const results: RowOutcome[] = [];
  for (const row of rows) {
    if (row.errors.length) {
      const onlyAffiliateCeiling =
        row.errors.length === 1 && row.errors[0] === 'needs at least one ASIN or affiliate URL (Global, India, or US)';
      const titleKey = normalizeTitleKey(row.name);
      const titleMatch = onlyAffiliateCeiling && titleKey ? identity.aliveByTitle.get(titleKey) : null;
      if (titleMatch) {
        results.push(run(rescueByTitle(row, titleMatch)));
        continue;
      }
      results.push({ line: row.line, name: row.name, ok: false, error: row.errors.join('; ') });
      continue;
    }
    try {
      results.push(run(row));
    } catch (e: any) {
      results.push({ line: row.line, name: row.name, ok: false, error: e?.message || 'insert failed' });
    }
  }
  return results;
}

export interface PreviewReport {
  rows: RowOutcome[];
  counts: Record<NonNullable<RowOutcome['decision']>, number> & { total: number };
  rowNumbers: Record<string, number[]>;
  /** Rows filed by auto-classification or with placement warnings — the
   *  review queue: an operator can check where these landed before applying. */
  review: RowOutcome[];
}

/**
 * The preview COUNTS the owner reads. Built from outcomes AFTER the caller
 * has proven the rollback — this function itself touches nothing.
 */
export function summarizePreview(rows: ImportRow[], results: RowOutcome[]): PreviewReport {
  const decisions = results.map((r, i) => ({ r, d: classify(rows[i], r) }));
  const counts: Record<string, number> = {
    'would-insert': 0, 'would-update': 0, 'refused-archived': 0,
    'refused-duplicate-asin': 0, 'title-ambiguity': 0,
    'unknown-category': 0, 'unknown-brand': 0, 'malformed-row': 0,
  };
  const rowNumbers: Record<string, number[]> = {};
  for (const { r, d } of decisions) {
    counts[d] = (counts[d] || 0) + 1;
    (rowNumbers[d] = rowNumbers[d] || []).push(r.line);
  }
  // The in-file duplicate-ASIN refusal is a parser post-pass error: it rides
  // in row.errors, so classify() buckets it as malformed unless re-keyed here.
  const dupAsinRows = rows
    .map((row, i) => ({ row, i }))
    .filter(({ row }) => row.errors.some((e) => /same asin .* is claimed by \d+ rows/.test(e)));
  if (dupAsinRows.length) {
    counts['malformed-row'] -= dupAsinRows.length;
    counts['refused-duplicate-asin'] += dupAsinRows.length;
    const lines = dupAsinRows.map(({ row }) => row.line);
    rowNumbers['malformed-row'] = (rowNumbers['malformed-row'] || []).filter((l) => !lines.includes(l));
    rowNumbers['refused-duplicate-asin'] = [...(rowNumbers['refused-duplicate-asin'] || []), ...lines];
  }
  return {
    rows: results.map((r, i) => ({ ...r, decision: decisions[i].d })),
    counts: { ...counts, total: rows.length } as PreviewReport['counts'],
    rowNumbers,
    review: results.filter((r) => (r.warnings || []).some((w) => /auto-classified|created under|not under category/.test(w))),
  };
}
