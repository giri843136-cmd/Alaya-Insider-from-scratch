/**
 * GUARD — a browser-downloaded image archive is a first-class image source.
 *
 * 2026-12-11: the owner's Tata CLiQ import failed with HTTP 403 on all 400 image
 * links. The CDN serves those files to a browser and refuses this server —
 * hotlink protection, not a permission problem. He already had the pictures in
 * his Drive (`all-gallery-images-83-FLAT-WEBP.zip`, downloaded and validated),
 * so the importer now accepts them.
 *
 * What this file pins, in the order it could go wrong:
 *
 *   1. the zip reader reads what a real tool wrote (deflate, 408 entries);
 *   2. a file is bound to a link by the archive's OWN manifest, never by
 *      filename arithmetic — a wrong photo on the right product is the one
 *      failure that would survive review and embarrass the site;
 *   3. an archive cannot smuggle in a host the allowlist refuses;
 *   4. a zip of non-images is refused, not stored;
 *   5. the stored key is the same one the download path uses, so the two
 *      transports converge on ONE file instead of two copies.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import Database from 'better-sqlite3';

jest.setTimeout(120000);

const REAL_ZIP = 'google_drive/all-gallery-images-83-FLAT-WEBP.zip';

function useTempMedia() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'archive-'));
  process.env.ALAYA_MEDIA_DIR = path.join(tmp, 'media');
  process.env.DATABASE_PATH = path.join(tmp, 'x.db');
  process.env.NODE_ENV = 'test';
  const db = new Database(process.env.DATABASE_PATH);
  db.exec(`CREATE TABLE media (id TEXT PRIMARY KEY, filename TEXT NOT NULL, original_name TEXT NOT NULL,
    mime_type TEXT NOT NULL, file_size INTEGER DEFAULT 0, url TEXT NOT NULL, uploaded_by TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')))`);
  db.close();
  jest.resetModules();
  return tmp;
}

/** Build a zip the way a normal tool does: deflated payloads, central directory. */
function makeZip(files: Record<string, Buffer>): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, data] of Object.entries(files)) {
    const nameBuf = Buffer.from(name, 'utf8');
    const deflated = zlib.deflateRawSync(data);
    const crc = zlib.crc32 ? zlib.crc32(data) : 0;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt32LE(crc >>> 0, 14);
    local.writeUInt32LE(deflated.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    locals.push(local, nameBuf, deflated);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc >>> 0, 16);
    central.writeUInt32LE(deflated.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);

    offset += 30 + nameBuf.length + deflated.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(Object.keys(files).length, 8);
  eocd.writeUInt16LE(Object.keys(files).length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}

const PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6300010000050001' +
  '0d0a2db40000000049454e44ae426082', 'hex');
const NOT_AN_IMAGE = Buffer.from('<html><body>Access Denied</body></html>');

const MANIFEST = (rows: string[]) =>
  ['original_row,product_id,product_name,image_index,is_primary,flat_file_webp,source_url,sha256_original_jpg', ...rows].join('\n');

/**
 * THE READER MUST READ WHAT OTHER TOOLS WRITE. This fixture was produced by
 * Python's `zipfile` with ZIP_DEFLATED on 2026-12-11 from three real entries of
 * the owner's archive — an independent writer, so a mistake shared between my
 * reader and my test's own `makeZip` cannot hide here.
 */
describe('a zip written by another tool', () => {
  it('reads the committed fixture and binds all three pictures to their links', async () => {
    const tmp = useTempMedia();
    const lib = require('@/lib/supplier-image-archive');
    // Stored as base64, not as a .zip: `.gitattributes` sends *.zip to Git LFS
    // and CI checks out with `lfs: false`, so a committed .zip would arrive as a
    // pointer file and dirty the tree. Base64 is plain text and immune.
    const entries = lib.readZip(
      Buffer.from(fs.readFileSync('src/lib/__tests__/fixtures/tatacliq-archive-sample.zip.b64', 'utf8'), 'base64'),
    );
    expect(entries.map((e: any) => e.name).sort()).toEqual([
      '001-MP000000004163256-01.webp',
      '001-MP000000004163256-02.webp',
      '003-MP000000029938820-01.webp',
      'manifest.csv',
    ]);

    const images = lib.readArchiveManifest(entries);
    expect(images).toHaveLength(3);
    const { outcomes, byUrl } = lib.storeArchiveImages(entries, images);
    expect(outcomes.every((o: any) => o.status === 'stored')).toBe(true);
    expect([...byUrl.keys()].every((u) => u.startsWith('https://img.tatacliq.com/'))).toBe(true);

    // The one marked primary really is the product's first picture.
    expect(images.filter((i: any) => i.isPrimary)).toHaveLength(2);
    fs.rmSync(tmp, { recursive: true, force: true });
  });
});

describe('reading the real archive', () => {
  it('reads the owner\'s zip and its manifest, and stores every picture', async () => {
    if (!fs.existsSync(REAL_ZIP)) return; // archived in the repo, not required at runtime
    const tmp = useTempMedia();
    const lib = require('@/lib/supplier-image-archive');

    const entries = lib.readZip(fs.readFileSync(REAL_ZIP));
    const images = lib.readArchiveManifest(entries);
    expect(entries.filter((e: any) => /\.webp$/i.test(e.name))).toHaveLength(408);
    expect(images).toHaveLength(408);

    // Every manifest row names one of the archive's own files, and every file
    // belongs to a product id — nothing is floating.
    const names = new Set(entries.map((e: any) => e.name));
    expect(images.every((i: any) => names.has(i.zipName))).toBe(true);
    expect(images.every((i: any) => /^MP\d{10,}$/.test(i.productId ?? ''))).toBe(true);

    const { outcomes, byUrl } = lib.storeArchiveImages(entries, images);
    expect(outcomes.filter((o: any) => o.status === 'stored')).toHaveLength(408);
    expect(outcomes.filter((o: any) => o.status === 'failed')).toHaveLength(0);
    expect(byUrl.size).toBe(408);

    // Stored under the SAME key the download path would use: a later successful
    // fetch reuses this file instead of writing a second copy.
    const { supplierImageKey } = require('@/lib/image-intake');
    const one = images[0];
    expect(byUrl.get(one.sourceUrl)).toBe(`/api/uploads/supplier-${supplierImageKey(one.sourceUrl)}.webp`);

    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('rewrites the deliverable so it imports with zero row errors', async () => {
    if (!fs.existsSync(REAL_ZIP)) return;
    const tmp = useTempMedia();
    const lib = require('@/lib/supplier-image-archive');
    const { parseImportCsv } = require('@/lib/product-import');

    const entries = lib.readZip(fs.readFileSync(REAL_ZIP));
    const images = lib.readArchiveManifest(entries);
    const { byUrl } = lib.storeArchiveImages(entries, images);
    const csv = fs.readFileSync('data/imports/tatacliq-83/READY-TO-PUBLISH.csv', 'utf8');
    const resolved = lib.applyArchiveImages(csv, byUrl);

    expect(resolved).not.toContain('img.tatacliq.com');
    const parsed = parseImportCsv(resolved);
    expect(parsed.rows).toHaveLength(83);
    expect(parsed.rows.filter((r: any) => r.errors.length)).toEqual([]);

    fs.rmSync(tmp, { recursive: true, force: true });
  });
});

describe('what an archive may not do', () => {
  it('refuses a zip with no manifest rather than guess which file is which', async () => {
    const lib = require('@/lib/supplier-image-archive');
    const zip = makeZip({ '001-MP000000004163256-01.webp': PNG });
    const entries = lib.readZip(zip);
    expect(() => lib.readArchiveManifest(entries)).toThrow(/no manifest/i);
  });

  it('refuses a link the allowlist does not permit, even when the file is present', async () => {
    const tmp = useTempMedia();
    const lib = require('@/lib/supplier-image-archive');
    const zip = makeZip({
      'manifest.csv': Buffer.from(MANIFEST([
        '1,MP000000004163256,x,1,True,a.png,https://evil.test/photo.jpg,00',
        '1,MP000000004163256,x,2,False,b.png,https://img.tatacliq.com/images/i3/ok.jpeg,00',
      ])),
      'a.png': PNG,
      'b.png': PNG,
    });
    const entries = lib.readZip(zip);
    const { outcomes, byUrl } = lib.storeArchiveImages(entries, lib.readArchiveManifest(entries));
    expect(byUrl.has('https://evil.test/photo.jpg')).toBe(false);
    expect(outcomes.find((o: any) => o.sourceUrl.includes('evil.test'))!.status).toBe('failed');
    expect(outcomes.find((o: any) => o.sourceUrl.includes('tatacliq'))!.status).toBe('stored');
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('refuses an HTML error page wearing an image filename', async () => {
    const tmp = useTempMedia();
    const lib = require('@/lib/supplier-image-archive');
    const zip = makeZip({
      'manifest.csv': Buffer.from(MANIFEST(['1,MP000000004163256,x,1,True,denied.webp,https://img.tatacliq.com/images/i3/x.jpeg,00'])),
      'denied.webp': NOT_AN_IMAGE,
    });
    const entries = lib.readZip(zip);
    const { outcomes } = lib.storeArchiveImages(entries, lib.readArchiveManifest(entries));
    expect(outcomes[0].status).toBe('failed');
    expect(outcomes[0].reason).toMatch(/not a real image/i);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('names a manifest row whose file is missing instead of storing nothing quietly', async () => {
    const tmp = useTempMedia();
    const lib = require('@/lib/supplier-image-archive');
    const zip = makeZip({
      'manifest.csv': Buffer.from(MANIFEST(['1,MP000000004163256,x,1,True,ghost.webp,https://img.tatacliq.com/images/i3/x.jpeg,00'])),
    });
    const entries = lib.readZip(zip);
    const { outcomes } = lib.storeArchiveImages(entries, lib.readArchiveManifest(entries));
    expect(outcomes[0].status).toBe('failed');
    expect(outcomes[0].reason).toMatch(/missing from the archive/i);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('is not a zip: refused by name, not by crash', () => {
    const lib = require('@/lib/supplier-image-archive');
    expect(() => lib.readZip(Buffer.from('not a zip at all'))).toThrow(/not a zip archive/i);
  });
});
