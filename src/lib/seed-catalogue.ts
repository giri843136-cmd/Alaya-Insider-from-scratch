import fs from 'fs';
import path from 'path';
import bundledCatalogueSeed from '../../data/seed/catalogue.json';
import { persistentSeedPath } from './db-path';
import { v4 as uuid } from 'uuid';
import getDb from './db';

/**
 * THE CATALOGUE THAT SHIPS WITH THE BUILD.
 *
 * The live host boots from a gitignored `data/alaya.db`, so its products table
 * is empty even though the 491-category taxonomy comes back from the plan on
 * every boot. That is why the storefront said "No products found" and why the
 * autocomplete could only ever offer category rows: the engine was ranking a
 * database with no products in it.
 *
 * The owner's decision (2026-11-26): ship the catalogue with the deploy instead
 * of configuring the host. `scripts/export-catalogue-seed.mjs` writes
 * `data/seed/catalogue.json` from the source database — rows only, foreign keys
 * expressed as slugs so this database can mint its own ids — and this module
 * loads it once.
 *
 * THE RULES, all of which are pinned by tests:
 *   - production only, unless SEED_CATALOGUE=1 is set explicitly;
 *   - only when the products table is EMPTY — an existing catalogue is never
 *     touched, and a catalogue the owner has emptied stays empty (a durable
 *     marker records that this database has been through the loader);
 *   - idempotent: INSERT OR IGNORE against the natural keys (slug, and the
 *     collection/product pair), so a second boot writes nothing;
 *   - nothing is invented: every row in the file came out of the source
 *     database, and a row whose category slug does not exist here is still
 *     loaded, with its category left unset rather than pointed at a stranger.
 *
 * IDS ARE MINTED HERE. Every catalogue table is keyed by a TEXT id with no
 * default, so an insert that omits it stores a row whose id is NULL — the row
 * exists, no foreign key can ever point at it, and the first version of this
 * loader produced five brands with no id and twenty products with no brand.
 * The loader therefore gives every row an id, and every reference is resolved
 * against the ids it has just written.
 */
const MARKER_KEY = 'shipped_catalogue_seeded';

export const CATALOGUE_SEED_FILE = path.join('data', 'seed', 'catalogue.json');

export type SeedReport = {
  seeded: boolean;
  reason: 'not-production' | 'marker-set' | 'catalogue-present' | 'no-seed-file' | 'loaded' | 'empty-file' | 'existing-database';
  counts?: Record<string, number>;
  /**
   * Where the rows came from: `persisted` (the owner's own snapshot, kept
   * outside the deployment), `disk` (`data/seed/catalogue.json`), or `bundled`
   * (compiled into the build).
   */
  source?: 'persisted' | 'disk' | 'bundled';
};

/**
 * The last report this process produced. `/api/version` publishes it, so an
 * empty catalogue on a live host says WHY instead of just saying zero.
 */
let lastReport: SeedReport | null = null;
export function lastSeedReport(): SeedReport | null {
  return lastReport;
}

type Row = Record<string, unknown>;

export type CatalogueSeed = {
  version: number;
  brands: Row[];
  products: Row[];
  collections: Row[];
  collection_products: { collection_slug: string | null; product_slug: string | null }[];
  articles: Row[];
  comparisons: Row[];
  affiliate_links: Row[];
};

/**
 * Resolve the shipped catalogue.
 *
 * ORDER MATTERS, and the reason is a live-host failure (2026-11-26). The first
 * version only read `data/seed/catalogue.json` from disk. That file is tracked
 * in git, but a deploy that ships only the build output — `.next`, `public`,
 * `node_modules` — never carries it, and `data/alaya.db` is gitignored anyway.
 * The host therefore booted with an EMPTY products table, no seed file, and no
 * complaint: 452 categories (those come from the bundled taxonomy) and 0
 * products. The storefront had nothing to render and nothing said why.
 *
 *   disk first   — an owner or an operator can fix the catalogue without a
 *                  rebuild, which is the friendlier failure mode;
 *   bundle next  — `data/seed/catalogue.json` is imported statically, so webpack
 *                  inlines it into the server bundle. A deploy that forgets
 *                  `data/` still seeds.
 *
 * The bundle copy is a plain JSON import of the same tracked file; there is no
 * second source of truth and nothing is generated at runtime.
 */
export function loadCatalogueSeed(file = CATALOGUE_SEED_FILE): CatalogueSeed | null {
  // THE OWNER'S OWN SNAPSHOT, KEPT OUTSIDE THE DEPLOYMENT, WINS.
  // "Save snapshot on server" writes it there (src/lib/db-path.ts), so it is the
  // one copy a deploy cannot replace — and therefore the truest statement of
  // what the catalogue is. Anything else is a build-time fallback.
  try {
    // Production only, for the same reason the sitemap cache is: the guard tests
    // build throwaway databases in a shared temp directory and must load the
    // catalogue they asked for, not a file another test happened to leave beside
    // it. A production boot always prefers the owner's own copy.
    const persisted = process.env.NODE_ENV === 'test' ? null : persistentSeedPath();
    if (persisted && fs.existsSync(persisted)) {
      const parsed = JSON.parse(fs.readFileSync(persisted, 'utf8')) as CatalogueSeed;
      if (isUsableSeed(parsed)) {
        lastSeedSource = 'persisted';
        return parsed;
      }
    }
  } catch {
    /* fall through to the tracked copy */
  }
  try {
    const full = path.resolve(/* turbopackIgnore: true */ process.cwd(), file);
    if (fs.existsSync(full)) {
      const parsed = JSON.parse(fs.readFileSync(full, 'utf8')) as CatalogueSeed;
      if (isUsableSeed(parsed)) {
        lastSeedSource = 'disk';
        return parsed;
      }
    }
  } catch {
    /* fall through to the bundled copy */
  }
  const bundled = bundledCatalogueSeed as unknown as CatalogueSeed;
  if (isUsableSeed(bundled)) {
    lastSeedSource = 'bundled';
    return bundled;
  }
  return null;
}

let lastSeedSource: 'persisted' | 'disk' | 'bundled' | undefined;

function isUsableSeed(seed: unknown): seed is CatalogueSeed {
  const s = seed as CatalogueSeed | null;
  return !!s && typeof s === 'object' && Array.isArray(s.products) && s.products.length > 0;
}

/** True when the bundled copy is present in this build (it always should be). */
export function bundledSeedAvailable(): boolean {
  return isUsableSeed(bundledCatalogueSeed as unknown as CatalogueSeed);
}

/**
 * True when `data/seed/catalogue.json` is readable on this host. A deploy that
 * ships only the build output answers false — that was the live failure.
 */
export function seedFileOnDisk(file = CATALOGUE_SEED_FILE): boolean {
  try {
    return fs.existsSync(path.resolve(/* turbopackIgnore: true */ process.cwd(), file));
  } catch {
    return false;
  }
}

function hasMarker(db: any): boolean {
  try {
    return !!db.prepare('SELECT 1 FROM site_settings WHERE key = ?').get(MARKER_KEY);
  } catch {
    return false;
  }
}

function setMarker(db: any): void {
  try {
    db.prepare('INSERT OR IGNORE INTO site_settings (key, value, group_name) VALUES (?, ?, ?)').run(MARKER_KEY, '1', 'system');
  } catch {
    // A missing settings table must not cost the catalogue itself.
  }
}

const hasIdColumnCache = new Map<string, boolean>();

/** Does this table key its rows with an id column of its own? */
function hasIdColumn(db: any, table: string): boolean {
  if (hasIdColumnCache.has(table)) return hasIdColumnCache.get(table)!;
  let has = false;
  try {
    has = (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).some((c) => c.name === 'id');
  } catch {
    has = true;
  }
  hasIdColumnCache.set(table, has);
  return has;
}

/** Insert rows with an explicit column list, ignoring duplicates by natural key. */
function insertRows(db: any, table: string, rows: Row[]): number {
  if (!rows.length) return 0;
  const needsId = hasIdColumn(db, table);
  let written = 0;
  for (const source of rows) {
    // TEXT primary keys, no default: an omitted id stores NULL and the row
    // becomes unreferenceable. See the note at the top of this file. A join
    // table with no id of its own (collection_products) gets nothing added.
    const row: Row = !needsId || source.id ? source : { id: uuid(), ...source };
    const columns = Object.keys(row);
    if (!columns.length) continue;
    const placeholders = columns.map(() => '?').join(', ');
    const sql = `INSERT OR IGNORE INTO ${table} (${columns.join(', ')}) VALUES (${placeholders})`;
    try {
      const result = db.prepare(sql).run(...columns.map((c) => row[c]));
      written += Number(result?.changes ?? 0) || 0;
    } catch {
      // A column this database does not have (older schema on a live host) must
      // not abort the whole load; the rest of the rows still land.
    }
  }
  return written;
}

/**
 * The demo catalogue parks its products on four browse-level slugs. Two of them
 * are real departments (`beauty`, `travel`); `electronics` is too; `home` is
 * not — the real department is `home-kitchen`. Mapping it here is what keeps
 * nine of the twenty products on a department page instead of floating free.
 */
const CATEGORY_ALIASES: Record<string, string> = {
  home: 'home-kitchen',
  electronics: 'electronics',
};

function idBySlug(db: any, table: string, slug: unknown): string | null {
  if (!slug || typeof slug !== 'string') return null;
  const candidates = table === 'categories' && CATEGORY_ALIASES[slug] ? [slug, CATEGORY_ALIASES[slug]] : [slug];
  for (const candidate of candidates) {
    try {
      const row = db.prepare(`SELECT id FROM ${table} WHERE slug = ?`).get(candidate) as { id?: string } | undefined;
      if (row?.id) return row.id;
    } catch {
      // fall through to the next candidate
    }
  }
  return null;
}

/**
 * Load the shipped catalogue into an empty database. Safe to call on every
 * boot: it returns a report and writes nothing once the marker is set or the
 * catalogue has products.
 */
/**
 * Options supplied by the boot sequence (`ensureDbReady`).
 *
 * `dbFileExisted` answers one question and nothing else: was there already a
 * database file on disk before this process started? Owner brief 2026-11-27,
 * §8: "An empty or temporarily unavailable database never triggers uncontrolled
 * catalogue reimport." A brand-new install has no file and may be seeded; a
 * database that already exists is somebody's data, and an empty products table
 * inside it is a decision (or a fault) for a human — never an invitation to
 * import the build-time catalogue.
 */
export type SeedOptions = { dbFileExisted?: boolean };

export function seedShippedCatalogue(db: any = getDb(), options: SeedOptions = {}): SeedReport {
  const report = seedShippedCatalogueInner(db, options);
  lastReport = report;
  return report;
}

function seedShippedCatalogueInner(db: any, options: SeedOptions = {}): SeedReport {
  if (process.env.NODE_ENV !== 'production' && process.env.SEED_CATALOGUE !== '1') {
    return { seeded: false, reason: 'not-production' };
  }
  if (hasMarker(db)) return { seeded: false, reason: 'marker-set' };
  // See SeedOptions: the file being there already means this is not a first
  // install. `SEED_CATALOGUE=1` remains the explicit way to ask for a load in
  // that state, so an operator decision still beats the rule.
  if (options.dbFileExisted === true && process.env.SEED_CATALOGUE !== '1') {
    return { seeded: false, reason: 'existing-database' };
  }

  let existing = 0;
  try {
    existing = Number((db.prepare('SELECT COUNT(*) AS cnt FROM products').get() as { cnt: number }).cnt) || 0;
  } catch {
    return { seeded: false, reason: 'no-seed-file' }; // schema not ready yet
  }
  if (existing > 0) {
    // Somebody's catalogue — never mix the shipped rows into it.
    setMarker(db);
    return { seeded: false, reason: 'catalogue-present' };
  }

  const seed = loadCatalogueSeed();
  if (!seed) return { seeded: false, reason: 'no-seed-file' };
  if (!Array.isArray(seed.products) || seed.products.length === 0) {
    return { seeded: false, reason: 'empty-file' };
  }

  const counts: Record<string, number> = {};

  /**
   * A PURGED PRODUCT NEVER COMES BACK (owner report, 2026-11-27).
   *
   * The owner deleted a product in the panel; that boot's `marker-set` proves the
   * database kept the deletion. But the SHIPPED SEED still listed the product —
   * it is a build-time snapshot, and the panel cannot rewrite a committed file.
   * So a host that ever lost its database, or a fresh deployment built before
   * the deletion, would resurrect a product the owner deliberately destroyed,
   * together with a link to an image the purge had deleted.
   *
   * `purged_products` is the tombstone the purge writes ("this slug is gone
   * forever"), so the loader now consults it: tombstoned slugs are skipped even
   * when the file still lists them. The file stays a useful starting catalogue;
   * the tombstone stays authoritative about what must never return.
   */
  const purgedSlugs = new Set<string>();
  try {
    for (const row of db.prepare('SELECT slug FROM purged_products').all() as { slug: string }[]) {
      if (row?.slug) purgedSlugs.add(row.slug);
    }
  } catch {
    /* no tombstone table yet — nothing has been purged on this host */
  }
  // ── ORDINARY ADMIN DELETES COUNT TOO (owner incident, 2026-11-27) ────────
  // `purged_products` only records permanent purges. A plain delete is a soft
  // delete, which used to leave the shipped seed free to bring the product back
  // the moment the database was rebuilt — exactly what the owner saw twenty
  // minutes after deleting twenty products. `product_deletions` is that
  // missing record: written by the delete route, cleared by restore/re-create.
  try {
    for (const row of db.prepare('SELECT slug FROM product_deletions').all() as { slug: string }[]) {
      if (row?.slug) purgedSlugs.add(row.slug);
    }
  } catch {
    /* older schema on a live host — the purge tombstone alone still applies */
  }
  const seededProductRows = (seed.products ?? []).filter(
    (row) => !(typeof row.slug === 'string' && purgedSlugs.has(row.slug)),
  );
  counts.skipped_purged = (seed.products ?? []).length - seededProductRows.length;

  // Brands first: products reference them, and their titles are what the
  // autocomplete shows as the secondary line.
  counts.brands = insertRows(db, 'brands', seed.brands ?? []);

  counts.products = insertRows(
    db,
    'products',
    seededProductRows.map((row) => {
      const { brand_slug, category_slug, subcategory_slug, ...rest } = row as Row & {
        brand_slug?: string | null;
        category_slug?: string | null;
        subcategory_slug?: string | null;
      };
      return {
        ...rest,
        // The portable content seed deliberately excludes private programme/media proof.
        // Preserve scoped rows and identity, but never republish them from a seed alone.
        ...(rest.global_market_scope==='us_only'?{status:'draft',availability:'',price_updated_at:null,published_at:null}:{}),
        brand_id: idBySlug(db, 'brands', brand_slug),
        category_id: idBySlug(db, 'categories', category_slug),
        subcategory_id: idBySlug(db, 'categories', subcategory_slug),
      };
    }),
  );

  counts.collections = insertRows(db, 'collections', seed.collections ?? []);

  counts.collection_products = insertRows(
    db,
    'collection_products',
    (seed.collection_products ?? []).filter(
      (row) => !(typeof row.product_slug === 'string' && purgedSlugs.has(row.product_slug)),
    ).map((row) => ({
      collection_id: idBySlug(db, 'collections', row.collection_slug),
      product_id: idBySlug(db, 'products', row.product_slug),
    })),
  );

  counts.articles = insertRows(
    db,
    'articles',
    (seed.articles ?? []).map((row) => {
      const { category_slug, ...rest } = row as Row & { category_slug?: string | null };
      return { ...rest, category_id: idBySlug(db, 'article_categories', category_slug) };
    }),
  );

  // Comparisons travel as product SLUGS (catalogue-snapshot.ts): the ids in a
  // snapshot belong to the database that wrote it, and the receiving database
  // mints its own. Mapping here is what makes a comparison survive a rebuild
  // instead of rendering an empty table.
  counts.comparisons = insertRows(
    db,
    'comparisons',
    (seed.comparisons ?? []).map((row) => {
      const { product_slugs, product_ids, ...rest } = row as Row & {
        product_slugs?: string[] | null;
        product_ids?: string | null;
      };
      if (Array.isArray(product_slugs)) {
        const idsInOrder = product_slugs
          .map((slug) => idBySlug(db, 'products', slug))
          .filter((id): id is string => Boolean(id));
        return { ...rest, product_ids: JSON.stringify(idsInOrder) };
      }
      // An older snapshot (or the tracked seed) still carries ids: leave them
      // exactly as they were rather than inventing a mapping.
      return { ...rest, ...(product_ids !== undefined ? { product_ids } : {}) };
    }),
  );

  counts.affiliate_links = insertRows(
    db,
    'affiliate_links',
    (seed.affiliate_links ?? []).map((row) => {
      const { product_slug, ...rest } = row as Row & { product_slug?: string | null };
      return { ...rest, product_id: idBySlug(db, 'products', product_slug) };
    }),
  );

  setMarker(db);
  console.log(`[catalogue-seed] shipped catalogue loaded: ${Object.entries(counts).map(([k, v]) => `${k}=${v}`).join(' ')}`);
  return { seeded: true, reason: 'loaded', counts, source: lastSeedSource };
}
