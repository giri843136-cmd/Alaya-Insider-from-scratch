import fs from 'fs';
import path from 'path';
import getDb from '@/lib/db';
import { buildCatalogueSnapshot, type CatalogueSnapshot } from '@/lib/catalogue-snapshot';
import { persistentSeedPath } from '@/lib/db-path';

/**
 * THE SHIPPED CATALOGUE MAINTAINS ITSELF.
 *
 * Owner (2026-11-27): "in backend it should done all things automatically, when
 * i delete it should delete from everywhere, when i add it should add
 * everywhere, when i edit it should edit everywhere … when i click on save it
 * should save permanently."
 *
 * Until now one step was still the owner's: after deleting a product he had to
 * remember to press "Save snapshot on server", or the next deploy — which
 * replaces the database — would boot the OLD catalogue and hand the deleted
 * product back. That is precisely the failure he reported, twice.
 *
 * So the file stops being something anyone has to remember. Every catalogue write
 * schedules a rewrite of the shipped snapshot, which lives NEXT TO the database
 * (outside the deployment, where a deploy cannot reach it) and is the first thing
 * the boot loader reads. Delete a product → the snapshot loses it within seconds.
 * Add one → it gains it. Edit one → the edit is in it. The panel's save is the
 * only action; the rest is bookkeeping the server does for itself.
 *
 * Three deliberate properties:
 *   - DEBOUNCED: an import of 5,000 rows is thousands of writes, not thousands of
 *     snapshots. The timer coalesces them into one write a few seconds later.
 *   - ATOMIC: written to a temp file in the same directory, then renamed, so a
 *     reader (or a boot) never sees half a JSON document.
 *   - NEVER FATAL: a failure to write the fallback copy must not fail the save
 *     that already committed. It is recorded and reported, never thrown.
 */

const DEBOUNCE_MS = 3000;

/**
 * A very large catalogue makes the snapshot itself expensive (200,000 products
 * measured at ~1.5 s of CPU inside the server process). One refresh a minute is
 * plenty for a fallback copy, and it keeps the save path responsive.
 */
const BIG_CATALOGUE = 50_000;
const BIG_CATALOGUE_MIN_INTERVAL_MS = 60_000;
let lastWriteAt = 0;

let timer: ReturnType<typeof setTimeout> | null = null;
let queued = false;
let lastResult: SeedRefreshResult | null = null;
const failures: string[] = [];

export type SeedRefreshResult = {
  written: boolean;
  /** Where it went, as a bare filename — never a filesystem path. */
  file?: string;
  products?: number;
  reason?: string;
  at?: string;
};

/** What the last automatic refresh did — surfaced in the panel and /api/version. */
export function lastSeedRefresh(): SeedRefreshResult | null {
  return lastResult;
}

/** Recent failures, so "it silently stopped" is impossible. */
export function seedRefreshFailures(): string[] {
  return failures.slice(-5);
}

/** Test seam: forget the debounce state. */
export function resetSeedRefreshState(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  queued = false;
  lastResult = null;
  lastWriteAt = 0;
  failures.length = 0;
}

function writeAtomic(target: string, snapshot: CatalogueSnapshot): void {
  const dir = path.dirname(target);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, `.${path.basename(target)}.${process.pid}.tmp`);
  fs.writeFileSync(tmp, `${JSON.stringify(snapshot, null, 1)}\n`);
  fs.renameSync(tmp, target); // atomic on the same filesystem
}

/**
 * Write the catalogue as it stands right now. Returns what happened; never throws.
 */
export function refreshPersistedSeedNow(why = 'write'): SeedRefreshResult {
  try {
    const target = persistentSeedPath();
    if (!target) {
      // The database lives inside the deployment, so there is nowhere outside it
      // to write. The deployment's own seed file stays the fallback (and the
      // panel's explicit save still writes there).
      lastResult = { written: false, reason: 'database is inside the deployment', at: new Date().toISOString() };
      return lastResult;
    }
    const size = Number(
      (getDb().prepare('SELECT COUNT(*) AS n FROM products WHERE deleted_at IS NULL').get() as any)?.n ?? 0,
    );
    if (size >= BIG_CATALOGUE && Date.now() - lastWriteAt < BIG_CATALOGUE_MIN_INTERVAL_MS) {
      lastResult = {
        written: false,
        reason: 'large catalogue: refreshed less than a minute ago',
        products: size,
        at: new Date().toISOString(),
      };
      return lastResult;
    }
    const snapshot = buildCatalogueSnapshot(getDb());
    writeAtomic(target, snapshot);
    lastWriteAt = Date.now();
    lastResult = {
      written: true,
      file: path.basename(target),
      products: snapshot.products.length,
      reason: why,
      at: new Date().toISOString(),
    };
    return lastResult;
  } catch (error: any) {
    const message = `${new Date().toISOString()} ${why}: ${error?.message || 'unknown error'}`;
    failures.push(message);
    lastResult = { written: false, reason: error?.message || 'unknown error', at: new Date().toISOString() };
    return lastResult;
  }
}

export function cancelSeedRefresh(): void {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  queued = false;
}

/**
 * Schedule the refresh after a catalogue write. Safe to call from any route: it
 * never throws, never blocks the response, and coalesces bursts into one write.
 */
export function queueSeedRefresh(why = 'write'): void {
  queued = true;
  if (timer) clearTimeout(timer);
  (globalThis as any).__alayaCancelSeedRefresh = cancelSeedRefresh;
  timer = setTimeout(() => {
    timer = null;
    if (!queued) return;
    queued = false;
    refreshPersistedSeedNow(why);
  }, DEBOUNCE_MS);
  // A pending refresh must not keep the process alive on shutdown.
  if (typeof (timer as any)?.unref === 'function') (timer as any).unref();
}

/** Flush a queued refresh immediately (shutdown, or a test that needs the file now). */
export function flushSeedRefresh(): SeedRefreshResult {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  if (!queued) return lastResult || { written: false, reason: 'nothing queued' };
  queued = false;
  return refreshPersistedSeedNow('flush');
}
