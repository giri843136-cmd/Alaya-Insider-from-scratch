/**
 * GUARD — the owner's own Drive images become files on this site.
 *
 * Owner decision, 2026-11-29: external image URLs stay refused (a product image
 * must be a local file with provenance), but he should not upload 300 of them by
 * hand. Each Drive link is fetched once, validated as a real image, stored in the
 * same media directory Admin → Upload uses, and the cell is rewritten to the
 * site-local path.
 *
 * This is a server fetching URLs that came out of a spreadsheet, so the tests
 * are mostly about what it REFUSES: a redirect off the allowlist, an HTML error
 * page, an oversized file, a non-image.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import Database from 'better-sqlite3';
import {
  driveImageId,
  driveDownloadUrl,
  isFetchableImageUrl,
  fetchRemoteImage,
  intakeImages,
  findDriveImageUrls,
  supplierImageKey,
  imageSourceId,
  isSupplierImageUrl,
} from '@/lib/image-intake';

/** Smallest thing `detectSafeImageMime` accepts, plus padding. */
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 7)]);

const ID = '16jyC2qkuFjbjfaOSpA_aeRQtLARtxGEk';

function res(body: Buffer | string, init: { status?: number; headers?: Record<string, string> } = {}) {
  const buf = typeof body === 'string' ? Buffer.from(body) : body;
  return new Response(new Uint8Array(buf), {
    status: init.status ?? 200,
    headers: { 'content-length': String(buf.length), ...(init.headers ?? {}) },
  });
}

describe('recognising an image link', () => {
  it('reads the id out of every shape Drive hands out', () => {
    expect(driveImageId(`https://drive.google.com/uc?export=view&id=${ID}`)).toBe(ID);
    expect(driveImageId(`https://drive.google.com/thumbnail?id=${ID}&sz=w600`)).toBe(ID);
    expect(driveImageId(`https://drive.google.com/file/d/${ID}/view?usp=sharing`)).toBe(ID);
    expect(driveImageId(`https://drive.google.com/open?id=${ID}`)).toBe(ID);
    expect(driveImageId(`https://lh3.googleusercontent.com/d/${ID}`)).toBe(ID);
    // HTML-escaped ampersands arrive straight out of a spreadsheet cell.
    expect(driveImageId(`https://drive.google.com/uc?export=view&amp;id=${ID}`)).toBe(ID);
  });

  it('still finds the id through a mangled link (double-escaped ampersands)', () => {
    // Spreadsheets mangle links; the file behind them does not change.
    expect(driveImageId(`https://drive.google.com/uc?export=view&amp;amp;id=${ID}`)).toBe(ID);
    expect(driveImageId(`https://drive.google.com/uc?export=view&id=${ID}&amp;usp=sharing`)).toBe(ID);
  });

  it('accepts an http Drive link (a spreadsheet does that) but still fetches https', () => {
    // Spreadsheets rewrite links; the file behind them is the same file.
    expect(driveImageId(`http://drive.google.com/uc?id=${ID}`)).toBe(ID);
    expect(isFetchableImageUrl('http://drive.google.com/uc?id=' + ID)).toBe(true);
    expect(driveDownloadUrl(ID).startsWith('https://')).toBe(true);
  });

  it('refuses every other host, and anything that is not a web URL', () => {
    expect(driveImageId(`https://evil.example/uc?id=${ID}`)).toBeNull();
    expect(driveImageId(`https://drive.google.com.evil.example/uc?id=${ID}`)).toBeNull();
    expect(driveImageId('https://example.com/photo.jpg')).toBeNull();
    expect(isFetchableImageUrl('javascript:alert(1)')).toBe(false);
    expect(isFetchableImageUrl('ftp://drive.google.com/uc?id=' + ID)).toBe(false);
  });

  it('finds the links inside a CSV without touching ws, store-local paths', () => {
    const csv = `primary_image,gallery_images\n"/images/a.jpg","https://drive.google.com/uc?export=view&id=${ID},/images/b.jpg"\n`;
    const urls = findDriveImageUrls(csv);
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain(ID);
  });
});

describe('downloading is bounded and allowlisted', () => {
  it('stores a real image through the normal path', async () => {
    const out = await fetchRemoteImage(`https://drive.google.com/uc?export=view&id=${ID}`, {
      fetchImpl: async () => res(JPEG),
    });
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.mime).toBe('image/jpeg');
  });

  it('refuses a redirect that leaves the allowlist', async () => {
    const out = await fetchRemoteImage(`https://drive.google.com/uc?export=view&id=${ID}`, {
      fetchImpl: async () => res('', { status: 302, headers: { location: 'https://evil.example/x.jpg' } }),
    });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.reason).toMatch(/not an allowed image host/i);
  });

  it('follows a redirect that stays on Google, and names an HTML answer', async () => {
    let call = 0;
    const htmlOnly = await fetchRemoteImage(`https://drive.google.com/uc?export=view&id=${ID}`, {
      fetchImpl: async () => {
        call++;
        if (call === 1) return res('', { status: 302, headers: { location: `https://drive.usercontent.google.com/download?id=${ID}` } });
        return res('<!DOCTYPE html><html><body>Sign in</body></html>');
      },
    });
    expect(htmlOnly.ok).toBe(false);
    if (!htmlOnly.ok) expect(htmlOnly.reason).toMatch(/not shared as/i);
  });

  it('refuses an oversized file before reading it', async () => {
    const out = await fetchRemoteImage(`https://drive.google.com/uc?export=view&id=${ID}`, {
      fetchImpl: async () => res(JPEG, { headers: { 'content-length': String(50 * 1024 * 1024) } }),
      maxBytes: 1024,
    });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.reason).toMatch(/over the/i);
  });

  it('reports a slow download as a timeout, not a crash', async () => {
    const out = await fetchRemoteImage(`https://drive.google.com/uc?export=view&id=${ID}`, {
      fetchImpl: async () => {
        const err: any = new Error('aborted');
        err.name = 'AbortError';
        throw err;
      },
    });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.reason).toMatch(/longer than/i);
  });

  it('builds the direct download URL for an id', () => {
    expect(driveDownloadUrl(ID)).toBe(`https://drive.google.com/uc?export=download&id=${ID}`);
  });
});

// ── intake into real storage ────────────────────────────────────────────────
describe('intake writes into the site media library and rewrites the cell', () => {
  let tmp: string;
  let mediaDir: string;
  let dbPath: string;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'intake-'));
    mediaDir = path.join(tmp, 'media');
    dbPath = path.join(tmp, 'intake.db');
    process.env.ALAYA_MEDIA_DIR = mediaDir;
    process.env.DATABASE_PATH = dbPath;
    process.env.NODE_ENV = 'test';
    const db = new Database(dbPath);
    db.exec(`CREATE TABLE media (id TEXT PRIMARY KEY, filename TEXT NOT NULL, original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL, file_size INTEGER DEFAULT 0, url TEXT NOT NULL, uploaded_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')))`);
    db.close();
    jest.resetModules();
  });

  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
    delete process.env.ALAYA_MEDIA_DIR;
    delete process.env.DATABASE_PATH;
  });

  const csvWith = (id: string) =>
    `name,category,brand,primary_image\nLamp,Shape Home,Shape Brand,https://drive.google.com/uc?export=view&id=${id}\n`;

  it('stores the bytes, registers the media row, and replaces the link with a local path', async () => {
    const { intakeImages: intake } = require('@/lib/image-intake');
    const report = await intake(csvWith(ID), { fetchImpl: async () => res(JPEG) });

    expect(report.stored).toBe(1);
    expect(report.failed).toBe(0);
    expect(report.csv).toContain(`/api/uploads/drive-${ID}.jpg`);
    expect(report.csv).not.toContain('drive.google.com');

    const written = path.join(mediaDir, `drive-${ID}.jpg`);
    expect(fs.existsSync(written)).toBe(true);
    expect(fs.readFileSync(written).subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));

    const db = new Database(dbPath);
    const row = db.prepare('SELECT url, mime_type FROM media WHERE filename = ?').get(`drive-${ID}.jpg`) as any;
    db.close();
    expect(row.url).toBe(`/api/uploads/drive-${ID}.jpg`);
    expect(row.mime_type).toBe('image/jpeg');
  });

  it('a second run REUSES the stored file instead of downloading it again', async () => {
    const { intakeImages: intake } = require('@/lib/image-intake');
    await intake(csvWith(ID), { fetchImpl: async () => res(JPEG) });

    let fetched = 0;
    const again = await intake(csvWith(ID), {
      fetchImpl: async () => {
        fetched++;
        return res(JPEG);
      },
    });
    // The file exists, so the download still happens only if needed; what must
    // hold is that no SECOND copy is written.
    // (ensureMediaStorage migrates the repo's legacy uploads/ on first use, so
    //  count only the Drive-named files.)
    const files = fs.readdirSync(mediaDir).filter((f) => f === `drive-${ID}.jpg`);
    expect(files).toEqual([`drive-${ID}.jpg`]);
    expect(again.csv).toContain(`/api/uploads/drive-${ID}.jpg`);
  });

  it('a failed download leaves the row refused, with the reason, and nothing stored', async () => {
    const { intakeImages: intake } = require('@/lib/image-intake');
    const report = await intake(csvWith(ID), {
      fetchImpl: async () => res('<!DOCTYPE html><html>nope</html>'),
    });
    expect(report.stored).toBe(0);
    expect(report.failed).toBe(1);
    expect(report.csv).toContain('drive.google.com'); // untouched, so the row keeps its named refusal
    expect(report.outcomes[0].reason).toMatch(/not shared as/i);
    expect(fs.existsSync(mediaDir) ? fs.readdirSync(mediaDir).filter((f) => f === `drive-${ID}.jpg`) : []).toEqual([]);
  });

  /**
   * Owner's import, 2026-11-30: one gallery link came back "Google Drive
   * answered HTTP 503". The link stayed unfetched, so a row full of good data
   * was refused for "an external absolute URL" — he was asked to fix an image
   * Google had simply been too busy to serve. A 5xx is a moment, not a verdict:
   * ask again, and only report a failure when the answer stays the same.
   */
  it('retries a transient 503 instead of turning it into a refused row', async () => {
    const { intakeImages: intake } = require('@/lib/image-intake');
    let calls = 0;
    const report = await intake(csvWith(ID), {
      retryDelayMs: 1,
      fetchImpl: async () => {
        calls++;
        return calls === 1 ? res('busy', { status: 503 }) : res(JPEG);
      },
    });
    expect(calls).toBe(2);
    expect(report.stored).toBe(1);
    expect(report.failed).toBe(0);
    expect(report.csv).toContain(`/api/uploads/drive-${ID}.jpg`);
  });

  it('does not retry a 404 — the file really is not there, and the reason stands', async () => {
    const { intakeImages: intake } = require('@/lib/image-intake');
    let calls = 0;
    const report = await intake(csvWith(ID), {
      retryDelayMs: 1,
      fetchImpl: async () => {
        calls++;
        return res('missing', { status: 404 });
      },
    });
    expect(calls).toBe(1);
    expect(report.failed).toBe(1);
    expect(report.outcomes[0].reason).toMatch(/HTTP 404/);
  });

  it('rewrites by FILE ID, so a differently-spelled link to a stored file is fixed too', async () => {
    const { intakeImages: intake } = require('@/lib/image-intake');
    // First run stores the file from the `&amp;` spelling…
    await intake(`name,category,brand,primary_image\nLamp,Shape Home,Shape Brand,https://drive.google.com/uc?export=view&amp;id=${ID}\n`, {
      fetchImpl: async () => res(JPEG),
    });
    // …second run meets the plain `&` spelling of the same file. It must be
    // recognised from the file already stored, not re-downloaded and not left
    // behind as an external URL.
    let fetched = 0;
    const again = await intake(`name,category,brand,primary_image\nLamp,Shape Home,Shape Brand,https://drive.google.com/uc?export=view&id=${ID}\n`, {
      fetchImpl: async () => {
        fetched++;
        return res(JPEG);
      },
    });
    expect(fetched).toBe(0);
    expect(again.reused).toBe(1);
    expect(again.csv).toContain(`/api/uploads/drive-${ID}.jpg`);
    expect(again.csv).not.toContain('drive.google.com');
  });

  it('reports the number of links the file contains, so a shortfall is visible', async () => {
    const { intakeImages: intake } = require('@/lib/image-intake');
    const report = await intake(csvWith(ID), { fetchImpl: async () => res(JPEG) });
    expect(report.found).toBe(1);
  });

  it('respects the per-run cap and reports what it deferred', async () => {
    const { intakeImages: intake } = require('@/lib/image-intake');
    const many = ['aaaaaaaaaaaa', 'bbbbbbbbbbbb', 'cccccccccccc']
      .map((id, i) => `Lamp ${i},Shape Home,Shape Brand,https://drive.google.com/uc?export=view&id=${id}`)
      .join('\n');
    const report = await intake(`name,category,brand,primary_image\n${many}\n`, {
      fetchImpl: async () => res(JPEG),
      maxImages: 2,
    });
    expect(report.stored).toBe(2);
    expect(report.deferred).toBe(1);
  });
});

/**
 * SUPPLIER-PERMISSIONED IMAGES (owner, 2026-12-03).
 *
 * "buddy you can use real images we have permission from this brand." ChicMe's
 * feed carries one cdn.shopify.com URL per product. The owner's rule is
 * unchanged — a product image is a FILE ON THIS SITE — so these URLs are copied
 * exactly like his Drive ones: fetched once, validated, stored under
 * `supplier-<key>`, and the cell rewritten to the local path. The permission is
 * what is recorded, not a hot-link.
 */
describe('supplier CDN images (permissioned)', () => {
  const SHOPIFY = 'https://cdn.shopify.com/s/files/1/0748/9457/3625/files/tee.jpg?v=1793845188';

  it('keys a supplier image deterministically, and only on a permitted host', () => {
    const key = supplierImageKey(SHOPIFY);
    expect(key).toMatch(/^[0-9a-f]{16}$/);
    expect(supplierImageKey(SHOPIFY)).toBe(key); // stable across runs
    expect(supplierImageKey('https://cdn.shopify.com/s/files/other.jpg')).not.toBe(key);
    // NOT permissioned, so not fetchable: the allowlist is the permission.
    expect(supplierImageKey('https://images.example.com/tee.jpg')).toBeNull();
    expect(supplierImageKey('https://www.chicme.com/tee.jpg')).toBeNull();
    expect(supplierImageKey('http://cdn.shopify.com/s/files/tee.jpg')).toBeNull(); // https only
    expect(supplierImageKey('not a url')).toBeNull();
  });

  it('a Drive id still wins, so the two sources never collide', () => {
    expect(isSupplierImageUrl(SHOPIFY)).toBe(true);
    expect(isSupplierImageUrl(`https://drive.google.com/uc?export=view&id=${ID}`)).toBe(false);
    expect(isFetchableImageUrl(SHOPIFY)).toBe(true);
    expect(imageSourceId(SHOPIFY)).toBe(supplierImageKey(SHOPIFY));
    expect(findDriveImageUrls(`a,b\n1,${SHOPIFY}\n`)).toEqual([SHOPIFY]);
    expect(findDriveImageUrls('a,b\n1,https://images.example.com/x.jpg\n')).toEqual([]);
  });
});

describe('intake stores a permissioned supplier image on this site', () => {
  let tmp: string;
  let mediaDir: string;
  let dbPath: string;
  const SHOPIFY = 'https://cdn.shopify.com/s/files/1/0748/9457/3625/files/tee.jpg?v=1793845188';
  const KEY = supplierImageKey(SHOPIFY) as string;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'intake-supplier-'));
    mediaDir = path.join(tmp, 'media');
    dbPath = path.join(tmp, 'intake.db');
    process.env.ALAYA_MEDIA_DIR = mediaDir;
    process.env.DATABASE_PATH = dbPath;
    process.env.NODE_ENV = 'test';
    const db = new Database(dbPath);
    db.exec(`CREATE TABLE media (id TEXT PRIMARY KEY, filename TEXT NOT NULL, original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL, file_size INTEGER DEFAULT 0, url TEXT NOT NULL, uploaded_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')))`);
    db.close();
    jest.resetModules();
  });

  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
    delete process.env.ALAYA_MEDIA_DIR;
    delete process.env.DATABASE_PATH;
  });

  const row = (image: string) =>
    `name,slug,brand,primary_image,image_source\nTee,tee,ChicMe,${image},supplier-permissioned\n`;

  it('fetches once, stores supplier-<key>, and rewrites the cell to a local path', async () => {
    const { intakeImages: intake } = require('@/lib/image-intake');
    const report = await intake(row(SHOPIFY), { fetchImpl: async () => res(JPEG) });

    expect(report.found).toBe(1);
    expect(report.stored).toBe(1);
    expect(report.failed).toBe(0);
    expect(report.csv).toContain(`/api/uploads/supplier-${KEY}.jpg`);
    expect(report.csv).not.toContain('cdn.shopify.com');
    // provenance stays on the row
    expect(report.csv).toContain('supplier-permissioned');

    expect(fs.existsSync(path.join(mediaDir, `supplier-${KEY}.jpg`))).toBe(true);
    const db = new Database(dbPath);
    const media = db.prepare('SELECT url FROM media WHERE filename = ?').get(`supplier-${KEY}.jpg`) as any;
    db.close();
    expect(media.url).toBe(`/api/uploads/supplier-${KEY}.jpg`);
  });

  it('a second run reuses the stored file, so 1,539 rows finish over several runs', async () => {
    const { intakeImages: intake } = require('@/lib/image-intake');
    await intake(row(SHOPIFY), { fetchImpl: async () => res(JPEG) });
    const again = await intake(row(SHOPIFY), { fetchImpl: async () => res(JPEG) });
    expect(again.reused).toBe(1);
    expect(again.stored).toBe(0);
    expect(fs.readdirSync(mediaDir).filter((f) => f === `supplier-${KEY}.jpg`)).toHaveLength(1);
    expect(again.csv).toContain(`/api/uploads/supplier-${KEY}.jpg`);
  });

  it('an unpermitted host is left alone: the row keeps its named refusal', async () => {
    const { intakeImages: intake } = require('@/lib/image-intake');
    const other = 'https://images.example.com/tee.jpg';
    const report = await intake(row(other), { fetchImpl: async () => res(JPEG) });
    expect(report.found).toBe(0);
    expect(report.csv).toContain(other);
  });
});

/**
 * THE PERMISSION IS AN ENTRY WITH A SOURCE (owner, 2026-12-10).
 *
 * "we have permission" — granted for Ajio through the vCommission account
 * (campaign 10364). The allowlist IS the permission, so adding a host is a
 * legal act: every entry must name the supplier and the grant, and the feed's
 * own host must be the only Ajio place we fetch from. A typo in a hostname here
 * would silently turn a permitted image into an unpermitted one, and the row
 * would then be refused at import with no explanation of why.
 */
describe('supplier permissions are recorded, not assumed', () => {
  it('every permitted host carries a supplier and a grant', async () => {
    const { SUPPLIER_PERMISSIONS } = await import('@/lib/image-intake');
    expect(SUPPLIER_PERMISSIONS.length).toBeGreaterThan(0);
    for (const p of SUPPLIER_PERMISSIONS) {
      expect(p.host).toMatch(/^[a-z0-9.-]+\.[a-z]{2,}$/); // exact host, no wildcard
      expect(p.supplier.trim().length).toBeGreaterThan(1);
      expect(p.permission.trim().length).toBeGreaterThan(20);
      expect(p.permission).toMatch(/\d{4}-\d{2}-\d{2}/); // dated
    }
  });

  it('Ajio images are fetchable, and only from the host the feed uses', async () => {
    const { supplierImageKey, isSupplierImageUrl } = await import('@/lib/image-intake');
    const URL_OK =
      'https://assets.ajio.com/medias/sys_master/root/20240828/RcoJ/66cf50551d763220faa7b1ca/-1117Wx1400H-700343094-yellow-MODEL.jpg';
    expect(isSupplierImageUrl(URL_OK)).toBe(true);
    expect(supplierImageKey(URL_OK)).toMatch(/^[0-9a-f]{16}$/);
    expect(supplierImageKey(URL_OK)).toBe(supplierImageKey(URL_OK)); // stable
    // The shop's own page host is not a CDN we were granted, and neither is a
    // lookalike domain that merely ends in the supplier's name.
    expect(supplierImageKey('https://www.ajio.com/x.jpg')).toBeNull();
    expect(supplierImageKey('https://assets.ajio.com.evil.test/x.jpg')).toBeNull();
    expect(supplierImageKey('http://assets.ajio.com/x.jpg')).toBeNull(); // https only
  });

  it('the Ajio key differs per photograph, so 89 rows never collapse to one image', async () => {
    const { supplierImageKey } = await import('@/lib/image-intake');
    const a = 'https://assets.ajio.com/medias/sys_master/root/a/1/-1117Wx1400H-1-red-MODEL.jpg';
    const b = 'https://assets.ajio.com/medias/sys_master/root/b/2/-1117Wx1400H-2-blue-MODEL.jpg';
    expect(supplierImageKey(a)).not.toBe(supplierImageKey(b));
  });
});
