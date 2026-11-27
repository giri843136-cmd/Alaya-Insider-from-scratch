import getDb from './db';
import { offsiteBackupConfig, runOffsiteBackupNow } from './offsite-backup';
import { purgeProducts } from './product-purge';
import { invalidateContent } from './revalidate';
import { contentSnapshot } from './content-revision';

export const GENUINE_PRODUCT_SLUG = 'kenhao-67w-3-port-car-charger-dual-usb-c-and-usb-a';
export const DUMMY_PRODUCT_SLUGS = [
  'bang-olufsen-beoplay-h95',
  'aesop-resurrection-hand-wash',
  'away-carry-on',
  'le-creuset-skillet',
  'away-everywhere-bag',
  'aesop-geranium-body-cleanser',
  'away-toiletry-bag',
  'bang-olufsen-beosound-a1',
  'muji-ultrasonic-humidifier',
  'bang-olufsen-beoplay-ex',
  'muji-cotton-bed-sheets',
  'le-creuset-salt-pepper-mills',
  'muji-led-desk-lamp',
  'muji-aroma-diffuser',
  'aesop-reverence-hand-balm',
  'le-creuset-dutch-oven',
  'le-creuset-stoneware-mug',
  'muji-stainless-steel-tumbler',
  'aesop-parsley-seed-cleanser',
  'muji-travel-organizer-set',
] as const;

const SETTINGS_KEY = 'authorized_dummy_product_cleanup';
const EXPECTED_TABLE_COUNTS = { categories: 452, brands: 6, collections: 3 } as const;

type ProductRow = { id: string; slug: string; status: string; deleted_at: string | null };
type CleanupPair = { id: string; slug: string };
type CleanupState = {
  state: 'running' | 'blocked' | 'completed';
  attemptedAt: string;
  completedAt?: string;
  reason?: string;
  backupManifest?: string;
  purged?: CleanupPair[];
  counts?: { products: number; categories: number; brands: number; collections: number; tombstones: number };
};

let started = false;

function tableCount(db: ReturnType<typeof getDb>, table: string): number {
  if (!['categories', 'brands', 'collections'].includes(table)) throw new Error('Unsupported count table');
  return Number((db.prepare(`SELECT COUNT(*) AS n FROM "${table}"`).get() as { n: number }).n);
}

function readState(db: ReturnType<typeof getDb>): CleanupState | null {
  try {
    const row = db.prepare('SELECT value FROM site_settings WHERE key = ?').get(SETTINGS_KEY) as { value?: string } | undefined;
    if (!row?.value) return null;
    const parsed = JSON.parse(row.value);
    return parsed && typeof parsed === 'object' ? parsed as CleanupState : null;
  } catch {
    return null;
  }
}

function writeState(db: ReturnType<typeof getDb>, state: CleanupState): void {
  db.prepare(
    `INSERT INTO site_settings (key, value, group_name) VALUES (?, ?, 'maintenance')
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).run(SETTINGS_KEY, JSON.stringify(state));
}

/**
 * A strict plan builder: only the exact owner-approved 21 active, published
 * products are accepted. The genuine listing is returned separately and can
 * never appear in the deletion set.
 */
export function planAuthorizedDummyPurge(
  rows: ProductRow[],
  counts: { categories: number; brands: number; collections: number },
): { ok: true; genuine: ProductRow; targets: CleanupPair[] } | { ok: false; reason: string } {
  if (
    counts.categories !== EXPECTED_TABLE_COUNTS.categories ||
    counts.brands !== EXPECTED_TABLE_COUNTS.brands ||
    counts.collections !== EXPECTED_TABLE_COUNTS.collections
  ) {
    return { ok: false, reason: 'category/brand/collection counts differ from the approved baseline' };
  }
  if (rows.length !== 21) {
    return { ok: false, reason: `expected exactly 21 product rows; found ${rows.length}` };
  }
  if (rows.some((row) => !row.id || row.deleted_at !== null || row.status !== 'published')) {
    return { ok: false, reason: 'every expected product must have an ID and be active and published' };
  }
  const ids = rows.map((row) => row.id);
  const slugs = rows.map((row) => row.slug);
  if (new Set(ids).size !== 21 || new Set(slugs).size !== 21) {
    return { ok: false, reason: 'product IDs and slugs must each be unique' };
  }
  const genuine = rows.filter((row) => row.slug === GENUINE_PRODUCT_SLUG);
  if (genuine.length !== 1) {
    return { ok: false, reason: 'the genuine Kenhao product is missing or duplicated' };
  }
  const expected = new Set<string>([...DUMMY_PRODUCT_SLUGS, GENUINE_PRODUCT_SLUG]);
  if (expected.size !== 21 || slugs.some((slug) => !expected.has(slug)) || [...expected].some((slug) => !slugs.includes(slug))) {
    return { ok: false, reason: 'live product slugs do not exactly match the approved 20-plus-Kenhao inventory' };
  }
  const targets = rows
    .filter((row) => row.slug !== GENUINE_PRODUCT_SLUG)
    .map(({ id, slug }) => ({ id, slug }))
    .sort((a, b) => a.slug.localeCompare(b.slug));
  if (targets.length !== 20 || targets.some((row) => row.slug === GENUINE_PRODUCT_SLUG)) {
    return { ok: false, reason: 'deletion plan did not resolve to exactly 20 dummy products' };
  }
  return { ok: true, genuine: genuine[0], targets };
}

function readBackupVerification(db: ReturnType<typeof getDb>): {
  ok: boolean;
  manifest?: string;
  comparedCounts?: string;
  comparedProducts?: string;
} {
  try {
    const row = db.prepare('SELECT value FROM site_settings WHERE key = ?').get('backup_verification') as { value?: string } | undefined;
    const report = row?.value ? JSON.parse(row.value) : null;
    return {
      ok: report?.ok === true,
      manifest: report?.backup?.manifest,
      comparedCounts: report?.compared?.counts,
      comparedProducts: report?.compared?.products,
    };
  } catch {
    return { ok: false };
  }
}

function setBlocked(db: ReturnType<typeof getDb>, attemptedAt: string, reason: string, backupManifest?: string): void {
  writeState(db, {
    state: 'blocked',
    attemptedAt,
    reason: reason.slice(0, 220),
    backupManifest,
  });
}

/**
 * Runs once per process after DB initialization. It creates a fresh, fully
 * compared backup before purging; all checks are fail-closed. The purge core
 * executes the 20 explicit IDs in one transaction and preserves the genuine
 * product.
 */
function claimRun(db: ReturnType<typeof getDb>, attemptedAt: string): boolean {
  // SQLite serializes this IMMEDIATE transaction across Node workers, so two
  // app processes cannot both begin the destructive phase at the same time.
  return db.transaction(() => {
    const previous = readState(db);
    if (previous?.state === 'completed') return false;
    if (previous?.state === 'running') {
      const age = Date.now() - Date.parse(previous.attemptedAt);
      if (Number.isFinite(age) && age >= 0 && age < 30 * 60 * 1000) return false;
    }
    writeState(db, { state: 'running', attemptedAt });
    return true;
  }).immediate();
}

function tryReconcileCompletedPurge(db: ReturnType<typeof getDb>): boolean {
  const rows = db.prepare(
    'SELECT id, slug, status, deleted_at FROM products ORDER BY slug',
  ).all() as ProductRow[];
  if (rows.length !== 1 || rows[0].slug !== GENUINE_PRODUCT_SLUG || rows[0].deleted_at !== null || rows[0].status !== 'published') {
    return false;
  }
  const placeholders = DUMMY_PRODUCT_SLUGS.map(() => '?').join(',');
  const tombstones = db.prepare(
    `SELECT product_id AS id, slug FROM purged_products WHERE slug IN (${placeholders}) ORDER BY slug`,
  ).all(...DUMMY_PRODUCT_SLUGS) as CleanupPair[];
  const totalTombstones = Number((db.prepare('SELECT COUNT(*) AS n FROM purged_products').get() as { n: number }).n);
  const expected = new Set<string>(DUMMY_PRODUCT_SLUGS);
  if (
    totalTombstones !== 20 ||
    tombstones.length !== 20 ||
    new Set(tombstones.map((p) => p.slug)).size !== 20 ||
    tombstones.some((p) => !expected.has(p.slug) || !p.id)
  ) return false;
  const counts = {
    categories: tableCount(db, 'categories'),
    brands: tableCount(db, 'brands'),
    collections: tableCount(db, 'collections'),
  };
  if (
    counts.categories !== EXPECTED_TABLE_COUNTS.categories ||
    counts.brands !== EXPECTED_TABLE_COUNTS.brands ||
    counts.collections !== EXPECTED_TABLE_COUNTS.collections
  ) return false;
  const backup = readBackupVerification(db);
  if (
    !backup.ok ||
    !backup.manifest ||
    backup.comparedCounts !== 'ok' ||
    backup.comparedProducts !== 'ok'
  ) return false;
  writeState(db, {
    state: 'completed',
    attemptedAt: new Date().toISOString(),
    completedAt: new Date().toISOString(),
    backupManifest: backup.manifest,
    purged: tombstones.sort((a, b) => a.slug.localeCompare(b.slug)),
    counts: { products: 1, ...counts, tombstones: 20 },
  });
  invalidateContent('product');
  return true;
}

/**
 * Runs once per process after DB initialization. It creates a fresh, fully
 * compared backup before purging; all checks are fail-closed. The purge core
 * executes the 20 explicit IDs in one transaction and preserves the genuine
 * product.
 */
export async function runAuthorizedDummyCleanup(): Promise<void> {
  if (process.env.NODE_ENV !== 'production') return;
  const db = getDb();
  const previous = readState(db);
  if (previous?.state === 'completed') return;

  // Recover the narrow crash window after the purge transaction committed but
  // before its completion report was persisted. The 20 exact tombstones and
  // the single remaining genuine row are the proof; no second purge is issued.
  if (tryReconcileCompletedPurge(db)) return;

  const attemptedAt = new Date().toISOString();
  try {
    if (!claimRun(db, attemptedAt)) return;
  } catch (error) {
    setBlocked(db, attemptedAt, error instanceof Error ? error.message : String(error));
    return;
  }

  try {
    if (!offsiteBackupConfig()) {
      setBlocked(db, attemptedAt, 'Supabase backup is not configured');
      return;
    }

    const loadRows = () => db.prepare(
      'SELECT id, slug, status, deleted_at FROM products ORDER BY slug',
    ).all() as ProductRow[];
    const initialRows = loadRows();
    const initialCounts = {
      categories: tableCount(db, 'categories'),
      brands: tableCount(db, 'brands'),
      collections: tableCount(db, 'collections'),
    };
    const initialFingerprint = contentSnapshot(db).fingerprint;
    const initialPlan = planAuthorizedDummyPurge(initialRows, initialCounts);
    if (!initialPlan.ok) {
      setBlocked(db, attemptedAt, initialPlan.reason);
      return;
    }
    const genuineRowBefore = JSON.stringify(
      db.prepare('SELECT * FROM products WHERE id = ?').get(initialPlan.genuine.id),
    );

    // Refuse existing deletion history for these exact slugs. It would make
    // the new permanent tombstone ambiguous and must be reviewed, not guessed.
    const placeholders = DUMMY_PRODUCT_SLUGS.map(() => '?').join(',');
    const oldTombstones = db.prepare(
      `SELECT slug FROM purged_products WHERE slug IN (${placeholders})`,
    ).all(...DUMMY_PRODUCT_SLUGS) as { slug: string }[];
    const oldSoftDeletes = db.prepare(
      `SELECT slug FROM product_deletions WHERE slug IN (${placeholders})`,
    ).all(...DUMMY_PRODUCT_SLUGS) as { slug: string }[];
    const totalOldTombstones = Number((db.prepare('SELECT COUNT(*) AS n FROM purged_products').get() as { n: number }).n);
    const totalOldSoftDeletes = Number((db.prepare('SELECT COUNT(*) AS n FROM product_deletions').get() as { n: number }).n);
    if (oldTombstones.length || oldSoftDeletes.length || totalOldTombstones !== 0 || totalOldSoftDeletes !== 0) {
      setBlocked(db, attemptedAt, 'the production database already contains deletion tombstones; cleanup refused');
      return;
    }

    // The existing verified 17:13 backup predates the current runtime and its
    // legacy manifest has no table counts. Take a fresh copy and require exact
    // snapshot-time product + table-count comparisons before destructive work.
    const backup = await runOffsiteBackupNow();
    if (!backup.ok || !backup.manifest) {
      setBlocked(db, attemptedAt, backup.reason || 'fresh Supabase backup failed');
      return;
    }
    const verification = readBackupVerification(db);
    if (
      !verification.ok ||
      verification.manifest !== backup.manifest ||
      verification.comparedCounts !== 'ok' ||
      verification.comparedProducts !== 'ok'
    ) {
      setBlocked(db, attemptedAt, 'fresh backup restore verification or snapshot-time count comparison did not pass', backup.manifest);
      return;
    }

    // The catalogue may receive writes while the backup is uploading. Re-read
    // immediately before the delete and require the exact same 21-row plan.
    const currentRows = loadRows();
    const currentCounts = {
      categories: tableCount(db, 'categories'),
      brands: tableCount(db, 'brands'),
      collections: tableCount(db, 'collections'),
    };
    const currentPlan = planAuthorizedDummyPurge(currentRows, currentCounts);
    if (!currentPlan.ok) {
      setBlocked(db, attemptedAt, `inventory changed after backup: ${currentPlan.reason}`, backup.manifest);
      return;
    }
    const currentFingerprint = contentSnapshot(db).fingerprint;
    if (currentFingerprint !== initialFingerprint) {
      setBlocked(db, attemptedAt, 'catalogue content changed while the fresh backup was being created', backup.manifest);
      return;
    }
    const originalPairs = initialPlan.targets.map((p) => `${p.id}:${p.slug}`).sort();
    const currentPairs = currentPlan.targets.map((p) => `${p.id}:${p.slug}`).sort();
    if (JSON.stringify(originalPairs) !== JSON.stringify(currentPairs)) {
      setBlocked(db, attemptedAt, 'product IDs or slugs changed while the fresh backup was being verified', backup.manifest);
      return;
    }

    const purge = await purgeProducts({
      ids: currentPlan.targets.map((p) => p.id),
      acknowledge_unrecoverable: true,
    });

    const remaining = loadRows();
    const afterCounts = {
      categories: tableCount(db, 'categories'),
      brands: tableCount(db, 'brands'),
      collections: tableCount(db, 'collections'),
    };
    const genuineRowAfter = JSON.stringify(
      db.prepare('SELECT * FROM products WHERE id = ?').get(initialPlan.genuine.id),
    );
    const afterPlan =
      remaining.length === 1 &&
      remaining[0].id === initialPlan.genuine.id &&
      remaining[0].slug === GENUINE_PRODUCT_SLUG &&
      genuineRowAfter === genuineRowBefore;
    const tombstones = db.prepare(
      `SELECT product_id AS id, slug FROM purged_products WHERE slug IN (${placeholders}) ORDER BY slug`,
    ).all(...DUMMY_PRODUCT_SLUGS) as CleanupPair[];
    const totalTombstones = Number((db.prepare('SELECT COUNT(*) AS n FROM purged_products').get() as { n: number }).n);
    const tombstonePairs = tombstones.map((p) => `${p.id}:${p.slug}`).sort();
    if (
      !afterPlan ||
      totalTombstones !== 20 ||
      tombstones.length !== 20 ||
      JSON.stringify(tombstonePairs) !== JSON.stringify(originalPairs) ||
      afterCounts.categories !== initialCounts.categories ||
      afterCounts.brands !== initialCounts.brands ||
      afterCounts.collections !== initialCounts.collections ||
      purge.purged.length !== 20
    ) {
      throw new Error('post-purge verification failed; inspect the persisted product and tombstone records');
    }

    const reportPairs = purge.purged
      .map((id) => currentPlan.targets.find((p) => p.id === id))
      .filter((p): p is CleanupPair => !!p)
      .sort((a, b) => a.slug.localeCompare(b.slug));
    writeState(db, {
      state: 'completed',
      attemptedAt,
      completedAt: new Date().toISOString(),
      backupManifest: backup.manifest,
      purged: reportPairs,
      counts: {
        products: remaining.length,
        categories: afterCounts.categories,
        brands: afterCounts.brands,
        collections: afterCounts.collections,
        tombstones: tombstones.length,
      },
    });
    invalidateContent('product');
  } catch (error) {
    setBlocked(db, attemptedAt, error instanceof Error ? error.message : String(error));
  }
}

export function startAuthorizedDummyCleanup(): void {
  if (started) return;
  started = true;
  void runAuthorizedDummyCleanup().catch(() => {
    /* fail closed; the detailed state is written by the runner */
  });
}

/** Sanitized progress report for the production version endpoint. */
export function authorizedDummyCleanupStatus(): {
  state: 'pending' | 'running' | 'blocked' | 'completed';
  attemptedAt?: string;
  completedAt?: string;
  reason?: string;
  backupManifest?: string;
  purged?: CleanupPair[];
  counts?: CleanupState['counts'];
} {
  const state = readState(getDb());
  if (!state || !['running', 'blocked', 'completed'].includes(state.state)) return { state: 'pending' };
  return {
    state: state.state,
    attemptedAt: state.attemptedAt,
    completedAt: state.completedAt,
    reason: state.reason,
    backupManifest: state.backupManifest,
    purged: state.purged,
    counts: state.counts,
  };
}
