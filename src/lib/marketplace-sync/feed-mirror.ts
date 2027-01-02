/**
 * MARKETPLACE SYNC — the price file the owner downloaded for us.
 *
 * vCommission serves some campaign files only to a signed-in browser, so the
 * server gets a sign-in page. The owner downloads the files instead, and a
 * compact list (product id, list price, selling price, all public on the shop's
 * own pages) is placed beside a small manifest. The site picks it up from there.
 *
 * TWO RULES:
 *   1. The prices are dated when the NETWORK made the file, never when we
 *      fetched it. The manifest carries that date and it is stored as is.
 *   2. The same freshness limit applies as to any other feed. An old file is
 *      refused, not relabelled.
 *
 * The list covers over a million products, so it is scanned line by line and only
 * the rows we sell are kept.
 */
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import getDb from '../db';
import type { MarketplaceSource } from './sources';
import { SYNC_CADENCE } from './vcommission-adapter';

/** Marks a snapshot that holds the shop's complete list. */
export const MIRROR_ORIGIN = 'owner-downloaded-feed';

const MAX_PACKED = 24 * 1024 * 1024;
const MAX_PLAIN = 128 * 1024 * 1024;
const HOUR_MS = 3_600_000;

export type MirrorManifest = {
  source: string; campaignId: string; currency: string;
  /** When the network generated the file (ISO). */
  generatedAt: string;
  file: string; sha256: string; rows: number;
};

export type MirrorResult =
  | { ok: true; body: Buffer; rowCount: number; generatedAt: string; origin: string }
  | { ok: false; reason: string };

export function readManifest(raw: unknown, source: MarketplaceSource, now = Date.now()): MirrorManifest | string {
  const m = (raw ?? {}) as Partial<MirrorManifest>;
  if (m.source !== source.slug || m.campaignId !== source.campaignId) return 'the saved price file belongs to another marketplace';
  if (m.currency !== 'INR') return 'the saved price file has an unexpected currency';
  if (!/^[a-z0-9-]+\.csv\.gz$/.test(String(m.file)) || !/^[0-9a-f]{64}$/.test(String(m.sha256))) return 'the saved price file is not described correctly';
  const at = Date.parse(String(m.generatedAt));
  if (!Number.isFinite(at) || at > now) return 'the saved price file has no usable date';
  const age = (now - at) / HOUR_MS;
  if (age > SYNC_CADENCE.maxSnapshotAgeHours) {
    return `the saved price file is ${Math.round(age)}h old, past the ${SYNC_CADENCE.maxSnapshotAgeHours}h limit — download a new one`;
  }
  return m as MirrorManifest;
}

/** Keep only the rows whose id we sell, in the shape the normal parser reads. */
export function keepTracked(plain: string, ids: Set<string>, campaignId: string): { body: Buffer; rowCount: number; scanned: number } {
  const out = ['product_id,campaign_id,availability,currency,price,sale_price'];
  let scanned = 0;
  let start = 0;
  while (start < plain.length) {
    let end = plain.indexOf('\n', start);
    if (end < 0) end = plain.length;
    const comma = plain.indexOf(',', start);
    if (comma > start && comma < end) {
      scanned += 1;
      const id = plain.slice(start, comma);
      if (ids.has(id)) {
        const [list, sale, extra] = plain.slice(comma + 1, end).trim().split(',');
        if (extra === undefined && Number(sale) > 0 && Number(list) > 0) out.push(`${id},${campaignId},in stock,INR,${list},${sale}`);
      }
    }
    start = end + 1;
  }
  return { body: Buffer.from(`${out.join('\n')}\n`, 'utf8'), rowCount: out.length - 1, scanned };
}

function trackedIds(source: MarketplaceSource): Set<string> {
  const rows = getDb().prepare(
    `SELECT TRIM(COALESCE(${source.idColumn}, '')) AS id FROM products WHERE deleted_at IS NULL AND COALESCE(sync_source,'') = ?`,
  ).all(source.slug) as Array<{ id: string }>;
  return new Set(rows.map((r) => r.id).filter(Boolean));
}

/** Newer than `storedAt` and still fresh → its rows; otherwise why not. */
export async function readFeedMirror(
  source: MarketplaceSource,
  opts: { storedAt?: string | null; fetchImpl?: typeof fetch; now?: number } = {},
): Promise<MirrorResult> {
  if (!source.mirrorBase) return { ok: false, reason: 'no saved price file is set up for this marketplace' };
  const get = opts.fetchImpl ?? fetch;
  try {
    const head = await get(`${source.mirrorBase}/${source.slug}.json`, { cache: 'no-store', signal: AbortSignal.timeout(15_000) });
    if (!head.ok) return { ok: false, reason: `the saved price file could not be read (HTTP ${head.status})` };
    const manifest = readManifest(await head.json(), source, opts.now);
    if (typeof manifest === 'string') return { ok: false, reason: manifest };
    if (opts.storedAt && Date.parse(opts.storedAt) >= Date.parse(manifest.generatedAt)) {
      return { ok: false, reason: 'the saved price file is already loaded' };
    }
    const res = await get(`${source.mirrorBase}/${manifest.file}`, { cache: 'no-store', signal: AbortSignal.timeout(60_000) });
    if (!res.ok) return { ok: false, reason: `the saved price file could not be read (HTTP ${res.status})` };
    const packed = Buffer.from(await res.arrayBuffer());
    if (packed.length > MAX_PACKED) return { ok: false, reason: 'the saved price file is too large' };
    if (createHash('sha256').update(packed).digest('hex') !== manifest.sha256) {
      return { ok: false, reason: 'the saved price file did not arrive whole' };
    }
    const kept = keepTracked(gunzipSync(packed, { maxOutputLength: MAX_PLAIN }).toString('latin1'), trackedIds(source), manifest.campaignId);
    if (kept.scanned !== manifest.rows) return { ok: false, reason: 'the saved price file has the wrong number of rows' };
    if (kept.rowCount === 0) return { ok: false, reason: 'the saved price file has none of our products' };
    return { ok: true, body: kept.body, rowCount: kept.rowCount, generatedAt: manifest.generatedAt, origin: MIRROR_ORIGIN };
  } catch (e) {
    return { ok: false, reason: `the saved price file could not be read (${String((e as Error)?.message || e).slice(0, 120)})` };
  }
}
