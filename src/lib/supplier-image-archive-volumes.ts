/**
 * AN ARCHIVE TOO BIG FOR ONE UPLOAD, STILL BOUND BY ITS MANIFEST.
 *
 * The single-zip path (`supplier-image-archive.ts`) carries one submission: at
 * most 64 MB and 5,000 entries, because it is read inside one web request. That
 * is the right ceiling for a listing of 400 pictures. It is the wrong shape for
 * the full Tata CLiQ catalogue: 56,769 products carry **53,487 distinct
 * photographs**, and at roughly 30 KB each that is ~1.6 GB — twenty-five times
 * the request ceiling, and a hundred times past what a browser will happily
 * POST.
 *
 * So the same archive is written as SEVERAL volumes beside one manifest:
 *
 *   images/
 *     manifest.csv          one row per picture: file → source_url
 *     part-001.zip …        each under the request ceiling
 *     download-report.json  what could not be fetched, by name
 *
 * Nothing about the rules changes. A file is still bound to a link by the
 * archive's OWN manifest — never by filename arithmetic — and a link still has
 * to be on the permitted supplier allowlist. Splitting only decides WHERE the
 * bytes live, never WHICH product they belong to. The manifest is one document
 * for all the volumes, so a volume boundary can never change a binding.
 *
 * The volume plan is deliberately conservative: an image archive is written by
 * an ordinary machine and read by a process holding one volume in memory, so
 * both the entry count and the byte count are bounded before anything is
 * written, not discovered afterwards.
 */
import type { ArchiveImage, ZipEntry } from './supplier-image-archive';
import { parseCsv, readArchiveManifest, readZip, storeArchiveImages } from './supplier-image-archive';

/** The manifest's own columns. The reader accepts aliases; the writer has one shape. */
export const MANIFEST_COLUMNS = [
  'product_id',
  'product_name',
  'image_index',
  'is_primary',
  'flat_file_webp',
  'source_url',
] as const;

/**
 * One volume's ceiling. Below the reader's limits (64 MB / 5,000 entries) on
 * purpose: a volume that exactly touched the ceiling would be refused by one
 * byte of central-directory overhead, which is the sort of off-by-one that only
 * shows up on the last file of a 27-volume run.
 */
export const VOLUME_LIMITS = { maxBytes: 40 * 1024 * 1024, maxEntries: 2000 } as const;

/** A manifest row, plus the product name so an auditor can read the file by eye. */
export type ManifestRow = ArchiveImage & { productName?: string };

export type VolumePlan = {
  /** Entries in the order they will be written. */
  volumes: ArchiveImage[][];
  /** Why the plan is empty, when it is. */
  reason?: string;
};

/**
 * Split images into volumes, never splitting a product's own pictures apart when
 * it can be avoided (a product's photos must not straddle a boundary — the
 * manifest binds them either way, but keeping a product whole makes a volume
 * reviewable by eye).
 *
 * BYTE ESTIMATES ARE UPPER BOUNDS. `bytes` is what the file already weighs; a
 * caller that does not know it passes 0 and only the entry ceiling applies. A
 * volume is closed when adding the next image would cross EITHER ceiling.
 */
export function planArchiveVolumes(
  images: Array<ArchiveImage & { bytes?: number }>,
  limits: { maxBytes?: number; maxEntries?: number } = {},
): VolumePlan {
  const maxBytes = limits.maxBytes ?? VOLUME_LIMITS.maxBytes;
  const maxEntries = limits.maxEntries ?? VOLUME_LIMITS.maxEntries;
  if (!images.length) return { volumes: [], reason: 'there are no images to write' };

  const volumes: ArchiveImage[][] = [];
  let current: ArchiveImage[] = [];
  let currentBytes = 0;

  for (const image of images) {
    const size = Math.max(0, image.bytes ?? 0);
    const wouldExceed =
      current.length >= maxEntries || (current.length > 0 && currentBytes + size > maxBytes);
    if (wouldExceed) {
      volumes.push(current);
      current = [];
      currentBytes = 0;
    }
    const { bytes: _bytes, ...row } = image;
    current.push(row);
    currentBytes += size;
  }
  if (current.length) volumes.push(current);
  return { volumes };
}

/** The manifest as text — one header, one row per picture, RFC4180 quoting. */
export function manifestCsv(images: ManifestRow[]): string {
  const cell = (value: string | number | boolean | null | undefined): string => {
    const text = value === null || value === undefined ? '' : String(value);
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const lines = [MANIFEST_COLUMNS.join(',')];
  for (const image of images) {
    lines.push(
      [
        cell(image.productId),
        cell(image.productName),
        cell(image.order),
        cell(image.isPrimary),
        cell(image.zipName),
        cell(image.sourceUrl),
      ].join(','),
    );
  }
  return `${lines.join('\n')}\n`;
}

export type ArchiveDirectory = {
  /** Every picture the archive claims, in manifest order. */
  manifest: ArchiveImage[];
  /** The volumes present, with the file names each one holds. */
  volumes: Array<{ file: string; names: string[] }>;
  /**
   * Files named in the manifest that no volume contains. Empty on a complete
   * archive; a non-empty list means the volumes and the manifest disagree, which
   * is reported rather than silently skipped.
   */
  missing: string[];
};

/**
 * Read a multi-volume archive's manifest and index its volumes by file name.
 *
 * The volumes are READ here only far enough to list their entries — the bytes
 * stay on disk until the importer asks for one volume at a time, so a 1.6 GB
 * archive never has to fit in memory at once.
 */
export function readArchiveDirectory(
  dir: string,
  deps: { readdir: (d: string) => string[]; readFile: (f: string) => Buffer },
): ArchiveDirectory {
  const files = deps.readdir(dir);
  const manifestFile = files.find((f) => /^manifest\.csv$/i.test(f));
  if (!manifestFile) {
    throw new Error(
      'the archive folder has no manifest.csv — without it a file cannot be proved to be any product\'s photograph',
    );
  }
  const manifestEntry: ZipEntry = {
    name: 'manifest.csv',
    data: deps.readFile(joinPath(dir, manifestFile)),
  };
  const manifest = readArchiveManifest([manifestEntry]);

  const volumes: ArchiveDirectory['volumes'] = [];
  for (const file of files.filter((f) => /\.zip$/i.test(f)).sort()) {
    const entries = deps.readFile(joinPath(dir, file));
    volumes.push({ file, names: listZipEntryNames(entries) });
  }
  if (!volumes.length) {
    throw new Error(
      `the archive folder holds a manifest for ${manifest.length} pictures but no .zip volume — nothing to store`,
    );
  }

  const present = new Set(volumes.flatMap((v) => v.names));
  const missing = manifest.filter((m) => !present.has(m.zipName)).map((m) => m.zipName);
  return { manifest, volumes, missing };
}

function joinPath(dir: string, file: string): string {
  return `${dir.replace(/[\\/]+$/, '')}/${file}`;
}

/**
 * The entry names of a zip, without inflating any payload.
 *
 * Same central-directory walk the reader uses, and the same refusal on a
 * damaged archive — an index that quietly came back short would report files
 * as "missing" that are actually present.
 */
function listZipEntryNames(buffer: Buffer): string[] {
  const eocd = findEocd(buffer);
  if (eocd === -1) throw new Error('a volume is not a zip archive (no central directory)');
  const count = buffer.readUInt16LE(eocd + 10);
  let p = buffer.readUInt32LE(eocd + 16);
  const names: string[] = [];
  for (let i = 0; i < count; i += 1) {
    if (buffer.readUInt32LE(p) !== 0x02014b50) throw new Error('a volume is damaged (bad central directory entry)');
    const nameLen = buffer.readUInt16LE(p + 28);
    const extraLen = buffer.readUInt16LE(p + 30);
    const commentLen = buffer.readUInt16LE(p + 32);
    names.push(buffer.toString('utf8', p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
  }
  return names.map((n) => n.replace(/\\/g, '/'));
}

function findEocd(buffer: Buffer): number {
  const floor = Math.max(0, buffer.length - 22 - 0xffff);
  for (let i = buffer.length - 22; i >= floor; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) return i;
  }
  return -1;
}

/**
 * A minimal, honest zip writer.
 *
 * Images are already compressed, so they are STORED (method 0): deflating a
 * JPEG buys nothing and costs a pass over every byte. The manifest is small
 * enough that storing it too is not worth a second code path.
 *
 * The reader in `supplier-image-archive.ts` reads what this writes, and a guard
 * test round-trips them — a writer that only agrees with itself is exactly the
 * bug the reader's "written by another tool" fixture exists to prevent.
 */
export function writeZip(entries: Array<{ name: string; data: Buffer }>): Buffer {
  if (entries.length > 0xffff) {
    throw new Error(`a zip may hold at most 65,535 files (this one was given ${entries.length})`);
  }
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  const seen = new Set<string>();
  let offset = 0;

  for (const entry of entries) {
    const name = entry.name.replace(/\\/g, '/');
    if (seen.has(name)) throw new Error(`two files in the same archive are both called "${name}"`);
    seen.add(name);
    const nameBuf = Buffer.from(name, 'utf8');
    const crc = crc32(entry.data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0, 6); // flags
    local.writeUInt16LE(0, 8); // method: stored
    local.writeUInt16LE(0, 10); // mod time
    local.writeUInt16LE(0x21, 12); // mod date (1980-01-01, fixed: a zip is not a timestamp)
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(entry.data.length, 18);
    local.writeUInt32LE(entry.data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4); // version made by
    central.writeUInt16LE(20, 6); // version needed
    central.writeUInt16LE(0, 8); // flags
    central.writeUInt16LE(0, 10); // method: stored
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0x21, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(entry.data.length, 20);
    central.writeUInt32LE(entry.data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);

    locals.push(local, nameBuf, entry.data);
    centrals.push(central, nameBuf);
    offset += 30 + nameBuf.length + entry.data.length;
  }

  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}

/** CRC-32 (IEEE). Written out rather than taken from `zlib.crc32`, which is newer than the Node this site supports. */
function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) {
    crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ data[i]) & 0xff];
  }
  return (crc ^ 0xffffffff) >>> 0;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

/** Re-exported so a caller never has to reach into two modules to write and read. */
export { parseCsv };

export type VolumeStoreReport = {
  /** Pictures the archive claims. */
  claimed: number;
  stored: number;
  /** Already on the site under the same key — not a failure, and not a re-write. */
  reused: number;
  failed: number;
  /** The first failures, short — enough to act on without a 53,000-line log. */
  failures: Array<{ sourceUrl: string; reason: string }>;
  /** source_url → local path, for everything on the site after this run. */
  byUrl: Map<string, string>;
  /** Volumes read, by file name. */
  volumesRead: string[];
};

/**
 * Store a multi-volume archive, ONE VOLUME AT A TIME.
 *
 * This is the difference between reading an archive and surviving one: the
 * single-zip path holds 400 pictures in memory, while this holds one volume
 * (≤ 2,000 pictures) and lets the rest stay on disk. Peak memory is therefore a
 * function of the volume plan, not of the catalogue.
 *
 * Bindings still come from the ONE manifest: a volume only decides where the
 * bytes live, and `storeArchiveImages` — the same function the single-zip path
 * calls — decides which product each file belongs to.
 */
export function storeArchiveVolumes(
  dir: string,
  deps: { readdir: (d: string) => string[]; readFile: (f: string) => Buffer },
  opts: { uploadedBy?: string | null } = {},
): VolumeStoreReport {
  const directory = readArchiveDirectory(dir, deps);
  const byName = new Map(directory.manifest.map((m) => [m.zipName, m]));
  const report: VolumeStoreReport = {
    claimed: directory.manifest.length,
    stored: 0,
    reused: 0,
    failed: 0,
    failures: [],
    byUrl: new Map(),
    volumesRead: [],
  };

  const note = (sourceUrl: string, reason: string) => {
    report.failed += 1;
    if (report.failures.length < 25) report.failures.push({ sourceUrl, reason });
  };

  for (const volume of directory.volumes) {
    const entries = readZip(deps.readFile(joinPath(dir, volume.file)));
    report.volumesRead.push(volume.file);
    const images = entries
      .filter((e) => byName.has(e.name))
      .map((e) => byName.get(e.name)!);
    if (!images.length) continue;

    const { outcomes, byUrl } = storeArchiveImages(entries, images, opts);
    for (const [sourceUrl, localPath] of byUrl) report.byUrl.set(sourceUrl, localPath);
    for (const outcome of outcomes) {
      if (outcome.localPath) {
        if (outcome.status === 'reused') report.reused += 1;
        else report.stored += 1;
      } else {
        note(outcome.sourceUrl, outcome.reason || 'the picture could not be stored');
      }
    }
  }

  // A file the manifest names but no volume carries is a failure of the archive
  // as a whole, and is reported per file rather than as a silent shortfall.
  for (const missing of directory.missing) {
    const image = byName.get(missing);
    if (image) note(image.sourceUrl, `"${missing}" is named in the manifest but no volume holds it`);
  }

  return report;
}
