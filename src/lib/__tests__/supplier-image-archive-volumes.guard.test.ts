/**
 * GUARD — a 53,487-picture archive still binds every file to its own product.
 *
 * The full Tata CLiQ feed is 56,769 products carrying 53,487 distinct
 * photographs. The supplier's CDN refuses this server (HTTP 403), so the
 * pictures can only arrive as files. The single-zip path caps at 64 MB and
 * 5,000 entries — the right ceiling for one submission inside one web request,
 * the wrong shape for ~1.6 GB of photography.
 *
 * So the archive is written as volumes beside ONE manifest, and stored one
 * volume at a time. What this pins, in the order it can go wrong:
 *
 *   1. the writer produces a zip the READER already trusts (round-trip against
 *      `readZip`, the function the panel uses) — a writer that only agrees with
 *      itself is the failure mode the reader's "written by another tool" fixture
 *      exists to catch;
 *   2. volumes respect BOTH ceilings, so no volume can ever be refused for being
 *      64 MB or 5,000 entries when it reaches the importer;
 *   3. the manifest this writes is the manifest `readArchiveManifest` reads —
 *      file name → exact source URL, with no filename arithmetic anywhere;
 *   4. storing a multi-volume archive stores every picture, and a picture named
 *      in the manifest but absent from every volume is REPORTED, never skipped;
 *   5. a file inside a volume cannot borrow another product's link.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';

jest.setTimeout(120000);

function useTempMedia() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'volumes-'));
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

/** A real JPEG header and trailer — enough for `detectSafeImageMime`, tiny on disk. */
const JPEG = (n: number) =>
  Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]),
    Buffer.alloc(n, 0x20),
    Buffer.from([0xff, 0xd9]),
  ]);

const URL_A = 'https://img.tatacliq.com/images/i11/437Wx649H/MP000000017807786_437Wx649H_202306021613181.jpeg';
const URL_B = 'https://img.tatacliq.com/images/i26//437Wx649H/MP000000028180545_437Wx649H_202509041438521.jpeg';

function image(url: string, name: string, bytes = 0, order = 1): any {
  return { zipName: name, sourceUrl: url, productId: 'MP000000017807786', isPrimary: order === 1, order, bytes };
}

describe('the writer and the reader agree', () => {
  it('round-trips a zip through the importer\'s own reader', async () => {
    const lib = require('@/lib/supplier-image-archive-volumes');
    const reader = require('@/lib/supplier-image-archive');

    const zip = lib.writeZip([
      { name: 'a.jpg', data: JPEG(40) },
      { name: 'b.jpg', data: JPEG(60) },
    ]);
    const entries = reader.readZip(zip);
    expect(entries.map((e: any) => e.name)).toEqual(['a.jpg', 'b.jpg']);
    expect(entries[1].data.equals(JPEG(60))).toBe(true);
  });

  it('refuses two files with the same name rather than silently keeping one', async () => {
    const lib = require('@/lib/supplier-image-archive-volumes');
    expect(() =>
      lib.writeZip([
        { name: 'a.jpg', data: JPEG(10) },
        { name: 'a.jpg', data: JPEG(10) },
      ]),
    ).toThrow(/both called/i);
  });
});

describe('volume planning', () => {
  it('never crosses the byte ceiling and never drops a picture', async () => {
    const lib = require('@/lib/supplier-image-archive-volumes');
    const images = Array.from({ length: 25 }, (_, i) => image(URL_A, `f${i}.jpg`, 5 * 1024 * 1024));
    const { volumes } = lib.planArchiveVolumes(images, { maxBytes: 40 * 1024 * 1024, maxEntries: 2000 });
    expect(volumes.flat()).toHaveLength(25);
    for (const volume of volumes) {
      const bytes = volume.reduce((sum: number, v: any) => sum + (v.bytes || 0), 0);
      expect(bytes).toBeLessThanOrEqual(40 * 1024 * 1024);
    }
    // 5 MB each, 40 MB ceiling: eight per volume, so four volumes for 25.
    expect(volumes.map((v: any[]) => v.length)).toEqual([8, 8, 8, 1]);
  });

  it('stays under the entry ceiling even when every picture is tiny', async () => {
    const lib = require('@/lib/supplier-image-archive-volumes');
    const images = Array.from({ length: 4501 }, (_, i) => image(URL_A, `f${i}.jpg`, 1));
    const { volumes } = lib.planArchiveVolumes(images, { maxEntries: 2000 });
    expect(volumes.every((v: any[]) => v.length <= 2000)).toBe(true);
    expect(volumes.flat()).toHaveLength(4501);
  });

  it('says why it wrote nothing instead of writing an empty archive', async () => {
    const lib = require('@/lib/supplier-image-archive-volumes');
    expect(lib.planArchiveVolumes([])).toEqual({
      volumes: [],
      reason: 'there are no images to write',
    });
  });
});

describe('the manifest', () => {
  it('is the manifest the importer reads, with the exact source URL per file', async () => {
    const lib = require('@/lib/supplier-image-archive-volumes');
    const reader = require('@/lib/supplier-image-archive');

    const images = [image(URL_A, 'a.jpg', 10, 1), image(URL_B, 'b.jpg', 10, 2)];
    const text = lib.manifestCsv(images);
    const parsed = reader.readArchiveManifest([{ name: 'manifest.csv', data: Buffer.from(text) }]);

    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toMatchObject({ zipName: 'a.jpg', sourceUrl: URL_A, isPrimary: true });
    expect(parsed[1]).toMatchObject({ zipName: 'b.jpg', sourceUrl: URL_B, isPrimary: false });
  });

  it('quotes a product name that contains a comma, so the columns do not shift', async () => {
    const lib = require('@/lib/supplier-image-archive-volumes');
    const reader = require('@/lib/supplier-image-archive');
    const tricky = { ...image(URL_A, 'a.jpg'), productName: 'Vase, white, large' };
    const parsed = reader.readArchiveManifest([
      { name: 'manifest.csv', data: Buffer.from(lib.manifestCsv([tricky])) },
    ]);
    // The URL is still in the URL column: a shifted row would have made it a name.
    expect(parsed[0].sourceUrl).toBe(URL_A);
  });
});

describe('storing a multi-volume archive', () => {
  it('stores every picture from every volume, under the download path\'s own key', async () => {
    const tmp = useTempMedia();
    const lib = require('@/lib/supplier-image-archive-volumes');
    const { supplierImageKey } = require('@/lib/image-intake');

    const dir = path.join(tmp, 'archive');
    fs.mkdirSync(path.join(dir, 'files'), { recursive: true });

    const images = [
      image(URL_A, 'a.jpg', JPEG(10).length, 1),
      image(URL_B, 'b.jpg', JPEG(10).length, 2),
    ];
    fs.writeFileSync(path.join(dir, 'manifest.csv'), lib.manifestCsv(images));
    fs.writeFileSync(path.join(dir, 'part-001.zip'), lib.writeZip([{ name: 'a.jpg', data: JPEG(10) }]));
    fs.writeFileSync(path.join(dir, 'part-002.zip'), lib.writeZip([{ name: 'b.jpg', data: JPEG(10) }]));

    const report = lib.storeArchiveVolumes(dir, {
      readdir: (d: string) => fs.readdirSync(d),
      readFile: (f: string) => fs.readFileSync(f),
    });

    expect(report.claimed).toBe(2);
    expect(report.failed).toBe(0);
    expect(report.stored).toBe(2);
    expect(report.volumesRead.sort()).toEqual(['part-001.zip', 'part-002.zip']);
    expect(report.byUrl.get(URL_A)).toBe(`/api/uploads/supplier-${supplierImageKey(URL_A)}.jpg`);
    expect(report.byUrl.get(URL_B)).toBe(`/api/uploads/supplier-${supplierImageKey(URL_B)}.jpg`);

    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('reports a manifest row that no volume holds, instead of quietly importing without it', async () => {
    const tmp = useTempMedia();
    const lib = require('@/lib/supplier-image-archive-volumes');

    const dir = path.join(tmp, 'archive');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'manifest.csv'),
      lib.manifestCsv([image(URL_A, 'a.jpg'), image(URL_B, 'b-missing.jpg', 0, 2)]),
    );
    fs.writeFileSync(path.join(dir, 'part-001.zip'), lib.writeZip([{ name: 'a.jpg', data: JPEG(10) }]));

    const report = lib.storeArchiveVolumes(dir, {
      readdir: (d: string) => fs.readdirSync(d),
      readFile: (f: string) => fs.readFileSync(f),
    });

    expect(report.stored).toBe(1);
    expect(report.failed).toBe(1);
    expect(report.failures[0].reason).toMatch(/no volume holds it/i);
    expect(report.failures[0].sourceUrl).toBe(URL_B);

    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('refuses a folder of volumes with no manifest rather than guessing', async () => {
    const tmp = useTempMedia();
    const lib = require('@/lib/supplier-image-archive-volumes');
    const dir = path.join(tmp, 'archive');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'part-001.zip'), lib.writeZip([{ name: 'a.jpg', data: JPEG(10) }]));

    expect(() =>
      lib.storeArchiveVolumes(dir, {
        readdir: (d: string) => fs.readdirSync(d),
        readFile: (f: string) => fs.readFileSync(f),
      }),
    ).toThrow(/no manifest/i);

    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('refuses a manifest with no volumes — a manifest alone is not pictures', async () => {
    const tmp = useTempMedia();
    const lib = require('@/lib/supplier-image-archive-volumes');
    const dir = path.join(tmp, 'archive');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'manifest.csv'), lib.manifestCsv([image(URL_A, 'a.jpg')]));

    expect(() =>
      lib.storeArchiveVolumes(dir, {
        readdir: (d: string) => fs.readdirSync(d),
        readFile: (f: string) => fs.readFileSync(f),
      }),
    ).toThrow(/no \.zip volume/i);

    fs.rmSync(tmp, { recursive: true, force: true });
  });
});

describe('the one command still works', () => {
  it('the CLI exposes --images and passes the archive in before any download', async () => {
    const cli = fs.readFileSync('scripts/import-feed.mjs', 'utf8');
    expect(cli).toContain("arg('images'");
    expect(cli).toContain('storeArchiveVolumes');
    expect(cli).toContain('applyArchiveImages');

    const engine = fs.readFileSync('src/lib/feed-import.ts', 'utf8');
    // The archive is applied before the download pass, exactly as the panel does.
    expect(engine.indexOf('opts.imagesFromFiles(chunk)')).toBeLessThan(
      engine.indexOf('await intakeImages(chunk'),
    );
  });

  it('the builder refuses to spoof a browser to beat hotlink protection', async () => {
    const builder = fs.readFileSync('scripts/build-image-archive.mjs', 'utf8');
    // The rule is about what the request SENDS, so the assertion is on the
    // headers it sets — not on the word, which appears in the prose that tells
    // the owner why not to do it.
    expect(builder).not.toMatch(/['"]?referer['"]?\s*:/i);
    expect(builder).not.toMatch(/Mozilla\/5\.0/);
    expect(builder).toContain('AlayaInsiderArchiveBuilder');
  });
});
