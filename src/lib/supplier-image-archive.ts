/**
 * SUPPLIER IMAGES THAT ARE ALREADY FILES, NOT LINKS.
 *
 * The importer's image intake downloads a permitted CDN link (`img.tatacliq.com`,
 * `assets.ajio.com`) and stores it. On 2026-12-11 Tata CLiQ's CDN answered that
 * fetch with **HTTP 403 for all 400 images** while the same URLs load fine in a
 * browser. That is Akamai hotlink protection: the browser sends a `Referer` and
 * a real `User-Agent`, this server sends neither. The owner already had the
 * answer sitting in his Drive — `all-gallery-images-83-FLAT-WEBP.zip`, 408 webp
 * files downloaded from a browser and validated, with a `manifest.csv` mapping
 * each file back to its `source_url`.
 *
 * So this module makes a browser-downloaded archive a first-class image source,
 * with none of the cleverness that would undermine the provenance rules:
 *
 *   - it reads the archive's OWN manifest, so a file is bound to the exact
 *     `source_url` the feed carried — no guessing a picture from a filename;
 *   - it validates every file as a real image (`detectSafeImageMime`), so a zip
 *     of HTML error pages is refused rather than stored as a product photo;
 *   - it stores through `storeImageLocally` with the same key the download path
 *     would have used, so a later successful download REUSES the file instead of
 *     writing a second copy;
 *   - a supplied image is provenance `owner-supplied-archive`, never
 *     `supplier-permissioned`: nobody verified the network grant when the file
 *     was zipped, so it must not borrow the permission's name.
 *
 * No zip dependency: `zlib` is built in, and the archive is a store/deflate
 * container. Sizes are bounded before anything is inflated.
 */
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { supplierImageKey, isSupplierImageUrl, storeImageLocally } from './image-intake';
import { detectSafeImageMime } from './upload-image-validation';

/** Refuse before inflating: a 6 MB image archive must not become a 2 GB one. */
const MAX_ARCHIVE_BYTES = 64 * 1024 * 1024;
const MAX_ENTRY_BYTES = 8 * 1024 * 1024;
const MAX_ENTRIES = 5000;

export type ZipEntry = { name: string; data: Buffer };

/**
 * The ceilings a caller may raise, and why they exist.
 *
 * The defaults are shaped for a 400-image photo archive arriving in a web
 * request. A CSV inside a zip is a different object: one file, up to the link
 * importer's own download ceiling. The limits are parameters rather than
 * constants so that ceiling is stated ONCE at the call site instead of being
 * re-guessed here — and the defaults stay exactly as they were, so no existing
 * caller's guarantee moves.
 */
export type ZipLimits = {
  maxArchiveBytes?: number;
  maxEntryBytes?: number;
  maxEntries?: number;
};

/**
 * Read the entries of a zip with no dependencies.
 *
 * Central-directory driven (the only correct way: local headers may carry zero
 * sizes when a stream was written). Supports stored and deflated entries —
 * what every tool produces for images — and refuses anything else by name.
 */
export function readZip(buffer: Buffer, limits: ZipLimits = {}): ZipEntry[] {
  const maxArchiveBytes = limits.maxArchiveBytes ?? MAX_ARCHIVE_BYTES;
  const maxEntryBytes = limits.maxEntryBytes ?? MAX_ENTRY_BYTES;
  const maxEntries = limits.maxEntries ?? MAX_ENTRIES;
  if (buffer.length > maxArchiveBytes) {
    throw new Error(`the archive is larger than ${Math.round(maxArchiveBytes / 1024 / 1024)} MB`);
  }
  let eocd = -1;
  const floor = Math.max(0, buffer.length - 22 - 0xffff);
  for (let i = buffer.length - 22; i >= floor; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) throw new Error('the file is not a zip archive (no central directory)');

  const count = buffer.readUInt16LE(eocd + 10);
  if (count > maxEntries) throw new Error(`the archive holds ${count} files — more than one import should carry`);
  const cdOffset = buffer.readUInt32LE(eocd + 16);

  const out: ZipEntry[] = [];
  let p = cdOffset;
  for (let i = 0; i < count; i += 1) {
    if (buffer.readUInt32LE(p) !== 0x02014b50) throw new Error('the archive is damaged (bad central directory entry)');
    const method = buffer.readUInt16LE(p + 10);
    const compressedSize = buffer.readUInt32LE(p + 20);
    const uncompressedSize = buffer.readUInt32LE(p + 24);
    const nameLen = buffer.readUInt16LE(p + 28);
    const extraLen = buffer.readUInt16LE(p + 30);
    const commentLen = buffer.readUInt16LE(p + 32);
    const localOffset = buffer.readUInt32LE(p + 42);
    const name = buffer.toString('utf8', p + 46, p + 46 + nameLen);
    p += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith('/')) continue; // directory entry
    if (uncompressedSize > maxEntryBytes) {
      throw new Error(`"${name}" unpacks to ${Math.round(uncompressedSize / 1024 / 1024)} MB — larger than a product image may be`);
    }
    // The local header's own name/extra lengths locate the payload; the central
    // directory's copy is not guaranteed to equal them.
    const localNameLen = buffer.readUInt16LE(localOffset + 26);
    const localExtraLen = buffer.readUInt16LE(localOffset + 28);
    const start = localOffset + 30 + localNameLen + localExtraLen;
    const payload = buffer.subarray(start, start + compressedSize);

    let data: Buffer;
    if (method === 0) data = payload;
    else if (method === 8) data = zlib.inflateRawSync(payload, { maxOutputLength: maxEntryBytes });
    else throw new Error(`"${name}" uses compression method ${method}, which this reader does not support`);
    out.push({ name, data });
  }
  return out;
}

export type ArchiveImage = {
  zipName: string;
  /** The URL the feed used for this picture — the binding, not a guess. */
  sourceUrl: string;
  productId: string | null;
  isPrimary: boolean;
  order: number;
};

/**
 * The NAMES in a zip, inflated nothing.
 *
 * "That zip has no .csv in it (it holds: …)" has to name what it found, and doing
 * that with `readZip` inflates every entry just to read its label — 188 MB of
 * memory for a list of filenames. This walks the same central directory and stops
 * at the names.
 */
export function listZipEntries(buffer: Buffer, limits: ZipLimits = {}): string[] {
  const maxArchiveBytes = limits.maxArchiveBytes ?? MAX_ARCHIVE_BYTES;
  const maxEntries = limits.maxEntries ?? MAX_ENTRIES;
  if (buffer.length > maxArchiveBytes) {
    throw new Error(`the archive is larger than ${Math.round(maxArchiveBytes / 1024 / 1024)} MB`);
  }
  let eocd = -1;
  const floor = Math.max(0, buffer.length - 22 - 0xffff);
  for (let i = buffer.length - 22; i >= floor; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) throw new Error('the file is not a zip archive (no central directory)');
  const count = buffer.readUInt16LE(eocd + 10);
  if (count > maxEntries) throw new Error(`the archive holds ${count} files — more than one import should carry`);
  let p = buffer.readUInt32LE(eocd + 16);
  const names: string[] = [];
  for (let i = 0; i < count; i += 1) {
    if (buffer.readUInt32LE(p) !== 0x02014b50) throw new Error('the archive is damaged (bad central directory entry)');
    const nameLen = buffer.readUInt16LE(p + 28);
    const extraLen = buffer.readUInt16LE(p + 30);
    const commentLen = buffer.readUInt16LE(p + 32);
    const name = buffer.toString('utf8', p + 46, p + 46 + nameLen);
    p += 46 + nameLen + extraLen + commentLen;
    if (!name.endsWith('/')) names.push(name);
  }
  return names;
}

/**
 * ONE entry, still COMPRESSED.
 *
 * `readZip` inflates every entry it finds and returns Buffers — right for a
 * folder of photographs, wrong for a 188 MB CSV: inflating it costs 188 MB of
 * memory before a single row is read, and the panel's host cannot afford that.
 * This locates the entry and hands back its compressed bytes plus the method,
 * so the caller can inflate it as a STREAM and keep only a window in memory.
 */
export function findZipEntry(
  buffer: Buffer,
  accept: (name: string) => boolean,
  limits: ZipLimits = {},
): { name: string; method: number; payload: Buffer; uncompressedSize: number } | null {
  const maxArchiveBytes = limits.maxArchiveBytes ?? MAX_ARCHIVE_BYTES;
  const maxEntryBytes = limits.maxEntryBytes ?? MAX_ENTRY_BYTES;
  const maxEntries = limits.maxEntries ?? MAX_ENTRIES;
  if (buffer.length > maxArchiveBytes) {
    throw new Error(`the archive is larger than ${Math.round(maxArchiveBytes / 1024 / 1024)} MB`);
  }
  let eocd = -1;
  const floor = Math.max(0, buffer.length - 22 - 0xffff);
  for (let i = buffer.length - 22; i >= floor; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) throw new Error('the file is not a zip archive (no central directory)');

  const count = buffer.readUInt16LE(eocd + 10);
  if (count > maxEntries) throw new Error(`the archive holds ${count} files — more than one import should carry`);
  let p = buffer.readUInt32LE(eocd + 16);
  const found: Array<{ name: string; method: number; payload: Buffer; uncompressedSize: number }> = [];
  for (let i = 0; i < count; i += 1) {
    if (buffer.readUInt32LE(p) !== 0x02014b50) throw new Error('the archive is damaged (bad central directory entry)');
    const method = buffer.readUInt16LE(p + 10);
    const compressedSize = buffer.readUInt32LE(p + 20);
    const uncompressedSize = buffer.readUInt32LE(p + 24);
    const nameLen = buffer.readUInt16LE(p + 28);
    const extraLen = buffer.readUInt16LE(p + 30);
    const commentLen = buffer.readUInt16LE(p + 32);
    const localOffset = buffer.readUInt32LE(p + 42);
    const name = buffer.toString('utf8', p + 46, p + 46 + nameLen);
    p += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith('/')) continue;
    if (!accept(name)) continue;
    if (uncompressedSize > maxEntryBytes) {
      throw new Error(`"${name}" unpacks to ${Math.round(uncompressedSize / 1024 / 1024)} MB — larger than this import allows`);
    }
    if (method !== 0 && method !== 8) {
      throw new Error(`"${name}" uses compression method ${method}, which this reader does not support`);
    }
    // The local header's own name/extra lengths locate the payload; the central
    // directory's copy is not guaranteed to equal them.
    const localNameLen = buffer.readUInt16LE(localOffset + 26);
    const localExtraLen = buffer.readUInt16LE(localOffset + 28);
    const start = localOffset + 30 + localNameLen + localExtraLen;
    found.push({
      name,
      method,
      payload: buffer.subarray(start, start + compressedSize),
      uncompressedSize,
    });
  }
  if (!found.length) return null;
  return found.sort((a, b) => b.uncompressedSize - a.uncompressedSize || a.name.localeCompare(b.name))[0];
}

/** Minimal RFC4180 reader — the manifest is machine-written, but quotes and newlines are legal. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const s = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"') {
        if (s[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch !== '\r') cell += ch;
  }
  if (cell.length || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

/**
 * Which file is which picture. Reads the archive's manifest; a zip without one
 * is refused, because the alternative is matching images to products by
 * filename arithmetic, and a wrong photo on the right product is worse than a
 * missing one.
 */
export function readArchiveManifest(entries: ZipEntry[]): ArchiveImage[] {
  const manifest = entries.find((e) => /(^|\/)manifest\.csv$/i.test(e.name));
  if (!manifest) {
    throw new Error('the archive has no manifest.csv — without it a file cannot be proved to be any product\'s photograph');
  }
  const rows = parseCsv(manifest.data.toString('utf8'));
  if (!rows.length) throw new Error('the archive\'s manifest.csv is empty');
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const col = (...names: string[]) => {
    for (const n of names) {
      const at = header.indexOf(n);
      if (at !== -1) return at;
    }
    return -1;
  };
  const fileAt = col('flat_file_webp', 'flat_file', 'filename', 'file');
  const urlAt = col('source_url', 'url', 'source');
  const idAt = col('product_id', 'productid', 'id');
  const primaryAt = col('is_primary', 'primary');
  const indexAt = col('image_index', 'index', 'order');
  if (fileAt === -1 || urlAt === -1) {
    throw new Error('the archive\'s manifest.csv has no "flat_file_webp" and "source_url" columns — cannot bind files to links');
  }

  const out: ArchiveImage[] = [];
  for (const r of rows.slice(1)) {
    const zipName = (r[fileAt] || '').trim();
    const sourceUrl = (r[urlAt] || '').trim();
    if (!zipName || !sourceUrl) continue;
    out.push({
      zipName,
      sourceUrl,
      productId: idAt === -1 ? null : (r[idAt] || '').trim() || null,
      isPrimary: primaryAt === -1 ? false : /^(true|1|yes)$/i.test((r[primaryAt] || '').trim()),
      order: indexAt === -1 ? 0 : Number.parseInt(r[indexAt] || '0', 10) || 0,
    });
  }
  return out;
}

export type ArchiveStoreOutcome = {
  sourceUrl: string;
  localPath?: string;
  status: 'stored' | 'reused' | 'failed';
  reason?: string;
};

/**
 * Validate and store every archive image under the key the download path uses,
 * so the two sources converge on one file.
 */
export function storeArchiveImages(
  entries: ZipEntry[],
  images: ArchiveImage[],
  opts: { uploadedBy?: string | null } = {},
): { outcomes: ArchiveStoreOutcome[]; byUrl: Map<string, string> } {
  const files = new Map(entries.map((e) => [e.name, e.data]));
  const outcomes: ArchiveStoreOutcome[] = [];
  const byUrl = new Map<string, string>();

  for (const image of images) {
    const data = files.get(image.zipName);
    if (!data) {
      outcomes.push({ sourceUrl: image.sourceUrl, status: 'failed', reason: `"${image.zipName}" is named in the manifest but missing from the archive` });
      continue;
    }
    // The link must still be one this site is permitted to hold — an archive is
    // not a way around the allowlist, only a different transport for it.
    if (!isSupplierImageUrl(image.sourceUrl)) {
      outcomes.push({ sourceUrl: image.sourceUrl, status: 'failed', reason: 'not a permitted supplier image link' });
      continue;
    }
    const mime = detectSafeImageMime(data);
    if (!mime) {
      outcomes.push({ sourceUrl: image.sourceUrl, status: 'failed', reason: `"${image.zipName}" is not a real image` });
      continue;
    }
    const key = supplierImageKey(image.sourceUrl);
    if (!key) {
      outcomes.push({ sourceUrl: image.sourceUrl, status: 'failed', reason: 'the link cannot be keyed' });
      continue;
    }
    try {
      const stored = storeImageLocally(data, mime, key, {
        uploadedBy: opts.uploadedBy ?? null,
        originalName: image.zipName,
        kind: 'supplier',
      });
      if (!stored.registered) {
        outcomes.push({ sourceUrl: image.sourceUrl, status: 'failed', reason: stored.error || 'the media library row could not be written' });
        continue;
      }
      outcomes.push({ sourceUrl: image.sourceUrl, localPath: stored.localPath, status: stored.reused ? 'reused' : 'stored' });
      byUrl.set(image.sourceUrl, stored.localPath);
    } catch (e: any) {
      outcomes.push({ sourceUrl: image.sourceUrl, status: 'failed', reason: e?.message || 'the image could not be saved' });
    }
  }

  return { outcomes, byUrl };
}

/**
 * Rewrite the CSV's image cells to the stored paths.
 *
 * Only cells whose text is EXACTLY a stored source URL are replaced (the
 * archive and the CSV come from the same manifest, so exact match is the rule —
 * a fuzzy match here is how one product gets another product's photo).
 */
export function applyArchiveImages(csv: string, byUrl: Map<string, string>): string {
  if (!byUrl.size) return csv;
  return csv.replace(/https:\/\/[^\s,"|;]+/gi, (raw) => byUrl.get(raw.trim()) ?? raw);
}

/** Stable, human-recognisable key for logging an archive without keeping it. */
export function archiveFingerprint(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 16);
}
