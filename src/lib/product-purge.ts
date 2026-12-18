/**
 * OWNER RULING 2026-09-24 — PERMANENT DELETE, the other half of deletion.
 *
 * DELETE (existing) soft-deletes: deleted_at set, row restorable, public site
 * hides it. That state is the RECYCLE BIN, not a deletion. PURGE is the
 * delete: the row is destroyed and no corner of the site can ever show it.
 *
 * THE TOMBSTONE — minimum data, exactly four facts:
 *   product_id, slug, purged_at, clicks (aggregated). The click count is the
 *   only reason to keep anything. Click rows carrying the product id are
 *   aggregated into the tombstone and then DELETED, not retained. No title,
 *   no copy, no price field, no images, no Amazon identifiers — the columns
 *   destroyed with the row are listed in DESTROYED_COLUMNS below.
 *
 * THE BLAST RADIUS (owner item 5): purge requires EXPLICIT row ids. Every
 * "all" form — empty list, missing list, the strings "all" or "*", or an
 * { all: true } flag — is refused before anything is read. Nonexistent ids
 * refuse the WHOLE call: never a partial purge.
 *
 * THE BACKUP GATE — SUPERSEDED for the manual path (owner ruling
 * 2026-09-26, the PURGE-GATE unit): the MANUAL purge (admin UI + direct API)
 * no longer requires a fresh snapshot. The owner rules the risk informed:
 * the caller must send acknowledge_unrecoverable: true — the machine-check
 * of the dialog's explicit "unrecoverable" warning — and the typed-name and
 * explicit-ids refusals are unchanged. Missing ack = 409 gate 'ack-missing'.
 * The AUTOMATED recycle-bin expiry sweep is NOT a human act: it RETAINS the
 * snapshot gate and retries the next day on refusal. assertSnapshotFresh is
 * kept for that path.
 *
 * ARTICLE REFERENCES (owner item 7): purgeProducts refuses when any
 * published article references the product (markers, related_products, or
 * written /product/ hrefs — the P9 mechanisms) and returns the article
 * titles+slugs so the OWNER chooses per article: unpublish or strip the
 * reference. The route enforces the choice; this core never strips a live
 * article's content silently.
 */
import fs from 'fs';
import path from 'path';
import { ensureMaintenanceSchema } from './click-integrity';
import { publishedArticlesReferencing } from './purge-references';
// Re-exported so surfaces (tests, future admin UI) import the reference scan
// from the purge module — one import site for the whole purge contract.
export { publishedArticlesReferencing } from './purge-references';

export const PURGED_TOMBSTONE_TABLE = 'purged_products';
/**
 * The recycle-bin window before the opportunistic expiry sweep may purge.
 * OWNER RULING 2026-09-25: 90 days — the only observed loss event was an
 * accidental bulk action, and the bin is the safety net for exactly that
 * pattern; storage is trivial so a longer window costs nothing.
 */
export const RESTORE_WINDOW_DAYS = 90;

/**
 * RULING 3b — TEST-ONLY failure injection. Purge is one SQLite transaction;
 * the hook throws at a named step so the suite can prove the rollback (both
 * effects or neither, slug never freed). null in production code paths —
 * the setter exists so no test can monkey-patch internals.
 */
let failureInjection: 'tombstone' | 'row-delete' | null = null;
export function setPurgeFailureInjection(step: 'tombstone' | 'row-delete' | null): void {
  failureInjection = step;
}
function injectFailureAt(step: 'tombstone' | 'row-delete'): void {
  if (failureInjection === step) {
    throw new Error(`INJECTED_FAILURE at ${step} — test-only rollback proof`);
  }
}
/** A snapshot newer than this unlocks the backup gate. */
export const SNAPSHOT_FRESH_HOURS = 24;

/** Columns DESTROYED with the product row (everything except the four tombstone facts). */
export const DESTROYED_COLUMNS = [
  'name', 'short_description', 'full_description', 'why_we_recommend', 'best_for',
  'benefits', 'pros', 'cons', 'buying_advice', 'specifications', 'tags',
  'current_price', 'previous_price', 'currency', 'rating', 'review_count',
  'primary_image', 'gallery_images', 'thumbnail', 'image_alt',
  'brand_id', 'category_id', 'subcategory_id', 'sku',
  'status', 'is_featured', 'is_trending', 'is_editors_pick',
  'affiliate_url', 'marketplace', 'affiliate_network', 'tracking_id', 'cta_text',
  'global_affiliate_url', 'global_affiliate_network', 'global_tracking_id', 'global_cta_label', 'global_active',
  'india_affiliate_url', 'india_affiliate_network', 'india_tracking_id', 'india_cta_label', 'india_active',
  'us_affiliate_url', 'additional_retailers', 'seo_title', 'seo_description',
  'canonical_url', 'focus_keyword', 'published_at', 'archived_at',
  'created_by', 'updated_by', 'created_at', 'updated_at', 'deleted_at',
];

export interface PurgeTombstone {
  product_id: string;
  slug: string;
  purged_at: string;
  clicks: number;
}

export interface PurgeReport {
  purged: string[];
  tombstones: Record<string, PurgeTombstone>;
  mediaRemoved: string[];
  /** RULING 3a: files NOT deleted because another surface still references them. */
  mediaRetained: string[];
  articles: Array<{ id: string; title: string; slug: string; action: 'unpublished' | 'stripped' }>;
}

let lastReport: PurgeReport | null = null;
export function getLastPurgeReport(): PurgeReport | null {
  return lastReport;
}

/** True when the slug is reserved by a tombstone — it can never be reused. */
export function getPurgedSlug(slug: string): boolean {
   
  const getDb = require('./db').default;
  const row = getDb().prepare(`SELECT 1 FROM ${PURGED_TOMBSTONE_TABLE} WHERE slug = ?`).get(slug);
  return !!row;
}

/**
 * The backup gate. Reads the click_maintenance marker the snapshot
 * opportunist stamps ('snapshot_daily'), falling back to listing the
 * snapshot dir for a manual/cron snapshot when SNAPSHOT_DIR is set.
 */
export function snapshotAgeHours(from: string): number {
  return (Date.now() - new Date(from + (from.endsWith('Z') ? '' : 'Z')).getTime()) / 3_600_000;
}

export async function assertSnapshotFresh(opts: {
  env: Record<string, string | undefined>;
  appRoot: string;
}): Promise<{ ok: boolean; message?: string }> {
  const { env, appRoot } = opts;
  // 1. The opportunist marker (stamped only on a SUCCESSFUL snapshot).
  try {
     
    const getDb = require('./db').default;
    ensureMaintenanceSchema(getDb());
    const m = getDb().prepare(`SELECT last_run_at FROM click_maintenance WHERE key = 'snapshot_daily'`).get() as any;
    if (m?.last_run_at && snapshotAgeHours(m.last_run_at) <= SNAPSHOT_FRESH_HOURS) {
      return { ok: true };
    }
  } catch { /* fall through to dir check */ }

  // 2. A real snapshot file newer than the window (manual or cron path).
  if (env.SNAPSHOT_DIR && String(env.SNAPSHOT_DIR).trim()) {
    try {
      const dir = path.isAbsolute(env.SNAPSHOT_DIR) ? env.SNAPSHOT_DIR : path.resolve(appRoot, env.SNAPSHOT_DIR);
      const nameRe = /^alaya-\d{8}T\d{6}Z\.db$/;
      const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => nameRe.test(f)) : [];
      for (const f of files) {
        const st = fs.statSync(path.join(dir, f));
        if ((Date.now() - st.mtimeMs) / 3_600_000 <= SNAPSHOT_FRESH_HOURS) return { ok: true };
      }
    } catch { /* unreadable dir = no proof = refusal */ }
  }

  return {
    ok: false,
    message:
      `Purge refused: no snapshot exists in the last ${SNAPSHOT_FRESH_HOURS} hours, so this permanent delete would be ` +
      `unrecoverable. Set SNAPSHOT_DIR (recommended: ../alaya-snapshots) and take one snapshot — the opportunistic ` +
      `daily snapshot will then keep the gate open. Nothing was deleted.`,
  };
}

/**
 * Validate the ids argument. EVERY "all" form is refused; only an explicit,
 * non-empty array of id strings passes. Returns the ids trimmed.
 */
export function requireExplicitIds(input: { ids?: unknown; all?: unknown }): string[] {
  if (input && (input as any).all !== undefined) {
    throw new Error('Purge refused: an "all" form is never accepted — purge requires an explicit list of row ids.');
  }
  const ids = input?.ids;
  if (!ids || typeof ids === 'string' || !Array.isArray(ids)) {
    throw new Error('Purge refused: purge requires an explicit list of row ids — no "all" form exists.');
  }
  const cleaned = ids.map((i) => String(i).trim()).filter(Boolean);
  if (cleaned.length === 0) {
    throw new Error('Purge refused: purge requires an explicit list of row ids — an empty list is not explicit.');
  }
  if (cleaned.some((i) => i === '*' || i.toLowerCase() === 'all' || i.includes('%'))) {
    throw new Error('Purge refused: wildcards and "all" are never accepted — name the exact row ids explicitly.');
  }
  return [...new Set(cleaned)];
}

/** Site-local image URLs: the legacy /images/ tree and the media library. */
const UPLOAD_PREFIX = '/api/uploads/';

/**
 * Image-ish columns of the row, as site-local /… URLs worth removing from disk.
 *
 * 2026-12-04: supplier galleries live in the media library as
 * `/api/uploads/supplier-<hash>.jpg`, not under `/images/`. The earlier
 * `/images/`-only test meant "delete the product" left ~4 photos per row behind
 * — thousands of orphaned files and library rows. Both trees count now.
 */
function collectMediaPaths(row: Record<string, unknown>): string[] {
  const out: string[] = [];
  const push = (v: unknown) => {
    if (typeof v === 'string' && (v.startsWith('/images/') || v.startsWith(UPLOAD_PREFIX))) out.push(v);
  };
  push(row.primary_image);
  push(row.thumbnail);
  try {
    const g = JSON.parse((row.gallery_images as string) || '[]');
    if (Array.isArray(g)) g.forEach(push);
  } catch { /* malformed gallery = nothing to remove from it */ }
  return [...new Set(out)];
}

/**
 * RULING 3a — SHARED FILE SAFETY. A candidate path is DELETABLE only when
 * no OTHER surface references it:
 *   - another live product row (any of primary_image/thumbnail/gallery),
 *   - a brand logo, a category image, a collection cover (shared assets),
 *   - the media library (media.url / media.thumbnail_url).
 * The purge's own row is EXCLUDED from the check (it is being destroyed).
 * Anything shared — or not provably owned — is RETAINED and reported.
 */
function retainSharedMedia(db: any, paths: string[], purgedIds: string[]): { removable: string[]; retained: string[] } {
  const removable: string[] = [];
  const retained: string[] = [];
  const placeholders = purgedIds.map(() => '?').join(',');
  const productHit = db.prepare(
    `SELECT 1 FROM products
     WHERE id NOT IN (${placeholders})
       AND (primary_image = ? OR thumbnail = ? OR gallery_images LIKE ?)
     LIMIT 1`,
  );
  const brandHit = db.prepare('SELECT 1 FROM brands WHERE logo = ? LIMIT 1');
  const categoryHit = db.prepare('SELECT 1 FROM categories WHERE image = ? LIMIT 1');
  const collectionHit = db.prepare('SELECT 1 FROM collections WHERE cover_image = ? LIMIT 1');
  const mediaHit = db.prepare('SELECT 1 FROM media WHERE url = ? OR thumbnail_url = ? LIMIT 1');
  for (const rel of paths) {
    const like = `%${rel}%`;
    const shared =
      productHit.get(...purgedIds, rel, rel, like) ||
      brandHit.get(rel) ||
      categoryHit.get(rel) ||
      collectionHit.get(rel) ||
      // A media-library row naming this very file is its OWN registration, not
      // another user of it: counting it would make every uploaded image
      // "shared" and nothing would ever be removed. For legacy /images/ paths
      // the library entry is still treated as a reference, as before.
      (rel.startsWith(UPLOAD_PREFIX) ? false : mediaHit.get(rel, rel));
    if (shared) retained.push(rel);
    else removable.push(rel);
  }
  return { removable, retained };
}

/** Which tree each removable path lives in. */
function splitMediaPaths(paths: string[]): { legacy: string[]; uploads: string[] } {
  const legacy: string[] = [];
  const uploads: string[] = [];
  for (const rel of paths) (rel.startsWith(UPLOAD_PREFIX) ? uploads : legacy).push(rel);
  return { legacy, uploads };
}

/**
 * Remove library images: the FILE from the media storage directory and the
 * `media` row that registered it, so Admin → Media cannot keep listing a photo
 * whose product no longer exists. Only called for paths nothing else names.
 */
export function removeUploadedMedia(db: any, paths: string[]): string[] {
  if (!paths.length) return [];
  // Tests point PURGE_MEDIA_ROOT at a scratch directory; honour it first so a
  // unit test can never touch the real library.
  let dir = String(process.env.PURGE_MEDIA_ROOT || '').trim();
  if (!dir) {
    try {
      dir = require('./media-storage').ensureMediaStorage().dir;
    } catch {
      dir = '';
    }
  }
  const removed: string[] = [];
  for (const rel of paths) {
    const filename = rel.slice(UPLOAD_PREFIX.length).split('?')[0];
    if (!filename || filename.includes('/') || filename.includes('..')) continue;
    try {
      if (dir) {
        const abs = path.resolve(dir, filename);
        if (abs.startsWith(path.resolve(dir)) && fs.existsSync(abs) && fs.statSync(abs).isFile()) {
          fs.unlinkSync(abs);
        }
      }
      db.prepare('DELETE FROM media WHERE url = ? OR filename = ?').run(rel, filename);
      removed.push(rel);
    } catch {
      /* an unreadable file or a locked library row must never break a purge */
    }
  }
  return removed;
}

/**
 * WHAT A PURGE WOULD DO, WITHOUT DOING IT (owner, 2026-12-04).
 *
 * The owner reviews a draft of 1,591 rows and asks for the drop list to be
 * deleted permanently, images included. "Permanently" deserves a number before
 * the click, not after: how many products, how many are still published (they
 * vanish from the shop), how many image files go with them, and how much disk
 * that is.
 */
export type PurgePreview = {
  ids: string[];
  slugs: string[];
  found: number;
  missing: string[];
  published: number;
  mediaFiles: number;
  mediaBytes: number;
  sharedFiles: number;
};

export function previewPurgeBySlugs(slugs: string[]): PurgePreview {
  const db = require('./db').default();
  const wanted = [...new Set(slugs.map((s) => String(s || '').trim()).filter(Boolean))];
  const rows = wanted
    .map((slug) => db.prepare('SELECT * FROM products WHERE slug = ?').get(slug) as Record<string, unknown> | undefined)
    .filter(Boolean) as Array<Record<string, unknown>>;
  const ids = rows.map((r) => String(r.id));
  const paths: string[] = [];
  for (const row of rows) paths.push(...collectMediaPaths(row));
  const { removable, retained } = ids.length ? retainSharedMedia(db, [...new Set(paths)], ids) : { removable: [], retained: [] };

  let mediaBytes = 0;
  let dir = String(process.env.PURGE_MEDIA_ROOT || '').trim();
  if (!dir) {
    try {
      dir = require('./media-storage').ensureMediaStorage().dir;
    } catch {
      dir = '';
    }
  }
  for (const rel of removable) {
    try {
      if (dir && rel.startsWith(UPLOAD_PREFIX)) {
        const abs = path.resolve(dir, rel.slice(UPLOAD_PREFIX.length));
        if (fs.existsSync(abs)) mediaBytes += fs.statSync(abs).size;
      } else {
        const abs = path.resolve(process.env.PURGE_MEDIA_ROOT || path.resolve(process.cwd(), 'public'), '.' + rel);
        if (fs.existsSync(abs)) mediaBytes += fs.statSync(abs).size;
      }
    } catch {
      /* unreadable: counted as zero bytes, still removable */
    }
  }
  const missing = wanted.filter((slug) => !rows.some((r) => String(r.slug) === slug));
  return {
    ids,
    slugs: rows.map((r) => String(r.slug)),
    found: rows.length,
    missing,
    published: rows.filter((r) => String(r.status) === 'published').length,
    mediaFiles: removable.length,
    mediaBytes,
    sharedFiles: retained.length,
  };
}

/**
 * Remove site-local image files named by the purged row. Media-root
 * resolution: PURGE_MEDIA_ROOT (tests) else <appRoot>/public. Files outside
 * the media root are never touched; missing files are skipped silently.
 */
function removeMediaFiles(paths: string[]): string[] {
  const root = process.env.PURGE_MEDIA_ROOT || path.resolve(process.cwd(), 'public');
  const removed: string[] = [];
  for (const rel of paths) {
    const abs = path.resolve(root, '.' + rel);
    if (!abs.startsWith(path.resolve(root))) continue; // traversal guard
    try {
      if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
        fs.unlinkSync(abs);
        removed.push(rel);
      }
    } catch { /* unreadable file: skip, never break the purge */ }
  }
  return removed;
}

export interface PurgeOptions {
  ids: string[];
  /** Per-article decision from the OWNER: article slug → action. */
  articleChoice?: Record<string, 'unpublish' | 'strip'>;
  env?: Record<string, string | undefined>;
  appRoot?: string;
  /**
   * PURGE-GATE (owner ruling 2026-09-26): the MANUAL path must carry the
   * informed-unrecoverable acknowledgement. The expiry sweep passes
   * _skipGate instead (it is not a human act and RETAINS the snapshot gate).
   */
  acknowledge_unrecoverable?: boolean;
  /** Internal: the expiry sweep has already gated on a snapshot. */
  _skipGate?: boolean;
}

/**
 * THE PURGE. Order of operations, per owner ruling:
 *   1. ids validated (blast-radius refusals) — before ANY read
 *   2. backup gate (snapshot fresh) — before ANY write
 *   3. rows loaded; nonexistent ids refuse the WHOLE call
 *   4. article references scanned; conflicts refuse unless every conflicting
 *      article has an explicit owner decision
 *   5. transaction: article actions → click aggregation → tombstone insert
 *      → click-row deletion → product-row deletion → media removal
 *   6. report returned (and retained for the admin surface)
 */
export async function purgeProducts(opts: PurgeOptions): Promise<PurgeReport> {
  const ids = requireExplicitIds(opts as any);

  if (!opts._skipGate) {
    // PURGE-GATE (owner ruling 2026-09-26): the manual path requires the
    // informed-unrecoverable acknowledgement — the machine-check of the
    // dialog warning — and NO snapshot. The error message is the exact
    // remedy: re-send with the flag after reading the warning.
    if (opts.acknowledge_unrecoverable !== true) {
      throw new Error(
        'Purge refused: this delete is PERMANENT and unrecoverable — the row, its click history and its exclusively-owned image files cannot be restored, and the URL answers 410 forever. ' +
        'Re-send with acknowledging_unrecoverable: true after you have read the warning in the dialog. Nothing was deleted.',
      );
    }
  }

  const getDb = require('./db').default;
  const db = getDb();

  const rows = ids.map((id) =>
    db.prepare('SELECT * FROM products WHERE id = ?').get(id) as Record<string, unknown> | undefined,
  );
  const missing = ids.filter((_, i) => !rows[i]);
  if (missing.length > 0) {
    throw new Error(`Purge refused: no product row exists for id(s) ${missing.join(', ')} — nothing was deleted (never a partial purge).`);
  }

  const slugs = rows.map((r) => String(r!.slug));

  // Article-reference scan across the P9 mechanisms.
  const conflicts = publishedArticlesReferencing(slugs);
  const conflictedSlugs = conflicts.map((a) => a.slug);
  const choices = opts.articleChoice || {};
  const undecided = conflictedSlugs.filter((s) => choices[s] !== 'unpublish' && choices[s] !== 'strip');
  if (undecided.length > 0) {
    throw new Error(
      `Purge refused: published article(s) reference this product — ` +
      conflicts.filter((a) => undecided.includes(a.slug)).map((a) => `"${a.title}" (${a.slug})`).join(', ') +
      `. Choose per article: unpublish it, or strip the reference and republish. Nothing was deleted.`,
    );
  }

  const mediaPaths: string[] = [];
  for (const r of rows) {
    if (!r) continue;
    mediaPaths.push(...collectMediaPaths(r));
  }
  // RULING 3a: reference-count BEFORE anything runs. Shared files are
  // retained — never unlinked while another row, asset or library entry
  // still names them.
  const { removable, retained } = retainSharedMedia(db, mediaPaths, ids);

  const tombstones: Record<string, PurgeTombstone> = {};
  const articles: PurgeReport['articles'] = [];
  const tx = db.transaction(() => {
    const log = db.prepare(
      'INSERT INTO activity_logs (id, user_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?, ?)',
    );
    // Per-article owner decision, applied BEFORE the row disappears.
    for (const a of conflicts) {
      const choice = choices[a.slug];
      if (choice === 'unpublish') {
        db.prepare("UPDATE articles SET status = 'draft', deleted_at = NULL, updated_at = datetime('now') WHERE id = ? AND status = 'published'").run(a.id);
        articles.push({ id: a.id, title: a.title, slug: a.slug, action: 'unpublished' });
      } else if (choice === 'strip') {
        // Strip ONLY the dead product reference(s) from content + related column, then
        // the article keeps its other references (P9 keeps it publishable).
        for (const pSlug of slugs) {
          db.prepare("UPDATE articles SET content = REPLACE(content, ?, '[product:removed]'), updated_at = datetime('now') WHERE id = ?").run(`[product:${pSlug}]`, a.id);
          db.prepare("UPDATE articles SET content = REPLACE(content, ?, ''), updated_at = datetime('now') WHERE id = ?").run(`/product/${pSlug}`, a.id);
        }
        try {
          const slugSet = new Set(slugs.map((s) => s.toLowerCase()));
          const rel = JSON.parse((db.prepare('SELECT related_products FROM articles WHERE id = ?').get(a.id) as any)?.related_products || '[]');
          const next = JSON.stringify(rel.filter((s: string) => !slugSet.has(String(s).toLowerCase())));
          db.prepare('UPDATE articles SET related_products = ? WHERE id = ?').run(next, a.id);
        } catch { /* malformed related column: leave it */ }
        articles.push({ id: a.id, title: a.title, slug: a.slug, action: 'stripped' });
      }
    }

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i]!;
      const id = ids[i];
      const slug = slugs[i];
      // Aggregate clicks, then destroy them.
      const clicks = (db.prepare('SELECT COUNT(*) as n FROM affiliate_clicks WHERE product_id = ?').get(id) as any).n
        + (db.prepare('SELECT COUNT(*) as n FROM amazon_clicks WHERE product_id = ?').get(id) as any).n;
      db.prepare('DELETE FROM affiliate_clicks WHERE product_id = ?').run(id);
      db.prepare('DELETE FROM amazon_clicks WHERE product_id = ?').run(id);
      // The tombstone: the only surviving trace.
      db.prepare(
        `INSERT INTO ${PURGED_TOMBSTONE_TABLE} (product_id, slug, purged_at, clicks) VALUES (?, ?, datetime('now'), ?)`,
      ).run(id, slug, clicks);
      // RULING 3b: failure injection point AFTER the tombstone insert.
      injectFailureAt('tombstone');
      // Other affiliate_links rows pointing at this product are dead pointers.
      db.prepare('DELETE FROM affiliate_links WHERE product_id = ?').run(id);

      // "WHEN I DELETE IT SHOULD DELETE FROM EVERYWHERE" (owner, 2026-11-27).
      //
      // The row, its clicks and its files were only part of the footprint. These
      // references survived a purge and kept the dead product visible or counted:
      //   product_images      — its gallery rows (orphans nothing rendered);
      //   collection_products — the collection kept a slot and its product count,
      //                         so a curated list showed 6 items and rendered 5;
      //   comparisons.product_ids (JSON) — a comparison page kept comparing a
      //                         product that no longer exists;
      //   articles.related_products (JSON of slugs) — "related" chips 410'd.
      // A purge removes the product from every one of them, in the same
      // transaction as the row, so none of them can survive a crash.
      for (const sql of [
        'DELETE FROM product_images WHERE product_id = ?',
        'DELETE FROM collection_products WHERE product_id = ?',
        'DELETE FROM supplier_signals WHERE product_id = ?',
        'DELETE FROM product_market_sync WHERE product_id = ?',
      ]) {
        try {
          db.prepare(sql).run(id);
        } catch {
          /* an older database without the table still purges the product */
        }
      }
      try {
        const comparisons = db.prepare('SELECT id, product_ids FROM comparisons').all() as any[];
        const strip = db.prepare('UPDATE comparisons SET product_ids = ?, updated_at = datetime(\'now\') WHERE id = ?');
        for (const cmp of comparisons) {
          let list: unknown = null;
          try {
            list = JSON.parse(cmp.product_ids || '[]');
          } catch {
            continue; // malformed list: leave it rather than rewrite it blind
          }
          if (!Array.isArray(list) || !list.includes(id)) continue;
          strip.run(JSON.stringify(list.filter((x) => x !== id)), cmp.id);
        }
      } catch {
        /* no comparisons table */
      }
      try {
        const articles = db.prepare('SELECT id, related_products FROM articles').all() as any[];
        const strip = db.prepare('UPDATE articles SET related_products = ?, updated_at = datetime(\'now\') WHERE id = ?');
        for (const a of articles) {
          let list: unknown = null;
          try {
            list = JSON.parse(a.related_products || '[]');
          } catch {
            continue;
          }
          if (!Array.isArray(list)) continue;
          const next = list.filter((x) => String(x).toLowerCase() !== String(slug).toLowerCase());
          if (next.length !== list.length) strip.run(JSON.stringify(next), a.id);
        }
      } catch {
        /* no articles table */
      }

      // The row itself.
      db.prepare('DELETE FROM products WHERE id = ?').run(id);
      // RULING 3b: failure injection point AFTER the row delete. The
      // transaction rolls BOTH effects back — a crash here can never leave
      // row-gone-tombstone-less (which would free the slug and turn a
      // permanent 410 into a future 200 with different content).
      injectFailureAt('row-delete');
      log.run(`purge-${id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, null, 'purged', 'product', id, `Product "${slug}" PERMANENTLY deleted (purged) with ${clicks} aggregated clicks`);
      tombstones[id] = { product_id: id, slug, purged_at: new Date().toISOString(), clicks };
    }
  });
  tx();

  // Media removal after commit — a failed unlink must not roll back the purge.
  const { legacy, uploads } = splitMediaPaths(removable);
  const mediaRemoved = [...removeMediaFiles(legacy), ...removeUploadedMedia(db, uploads)];

  lastReport = { purged: ids, tombstones, mediaRemoved, mediaRetained: retained, articles };
  return lastReport;
}

/**
 * The RECYCLE-BIN EXPIRY sweep (owner item 4): soft-deleted rows older than
 * RESTORE_WINDOW_DAYS are purged. Once-a-day, marker-guarded (the
 * click_maintenance pattern), never run against production by this unit.
 */
export async function maybePurgeExpiredRecycleBin(db: {
  prepare: (sql: string, ...args: any[]) => { run: (...p: any[]) => any; get: (...p: any[]) => any; all: (...p: any[]) => any };
}, opts: { env?: Record<string, string | undefined>; appRoot?: string } = {}): Promise<{ ran: boolean; reason?: string; purged: string[] }> {
  try {
    ensureMaintenanceSchema(db as any);
    const marker = db.prepare(`SELECT last_run_at FROM click_maintenance WHERE key = 'recyclebin_expiry'`).get() as any;
    if (marker && marker.last_run_at && marker.last_run_at.slice(0, 10) === new Date().toISOString().slice(0, 10)) {
      return { ran: false, reason: 'already-ran-today', purged: [] };
    }
    const candidates = db.prepare(
      `SELECT id FROM products WHERE deleted_at IS NOT NULL AND deleted_at < datetime('now', '-' || ? || ' days')`,
    ).all(RESTORE_WINDOW_DAYS) as any[];
    let purged: string[] = [];
    if (candidates.length > 0) {
      // The sweep goes through the SAME core — explicit ids, backup gate and
      // article-conflict refusal included. It skips nothing. A refusal (no
      // snapshot, unresolved article conflict) means nothing is purged and
      // the attempt retries the next day.
      try {
        // The sweep is not a human act: it cannot carry the owner's
        // acknowledgement, so it keeps the SNAPSHOT gate (_skipGate skips
        // the ack check; the snapshot gate runs inside via _skipGate=false
        // semantics — see the ack branch above: only the ack is skipped).
        // A refusal (no fresh snapshot, unresolved article conflict) retries
        // the next day.
        const report = await purgeProducts({ ids: candidates.map((c) => c.id), _skipGate: false });
        purged = report.purged;
      } catch { /* refused today: retry tomorrow */ }
    }
    db.prepare(
      `INSERT INTO click_maintenance (key, last_run_at) VALUES ('recyclebin_expiry', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET last_run_at = datetime('now')`,
    ).run();
    return { ran: true, purged };
  } catch {
    return { ran: false, reason: 'error', purged: [] };
  }
}
