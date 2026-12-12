/**
 * GUARD — a backup is only real if it can be restored.
 *
 * These tests stand in a fake private bucket and make the verifier do the whole
 * job: list, download the manifest, download EVERY part (multipart on purpose),
 * check each sha256, reassemble, gunzip, restore into an isolated SQLite file,
 * and compare against the snapshot-time metadata. Every failure mode the owner
 * listed is exercised; in all of them the "production" fixture is untouched.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';

import { validateManifest, verifyLatestBackup, MAX_PARTS } from '../backup-verify';

const Database = require('better-sqlite3');
const PRODUCT_SLUG = 'everyday-catalogue-item';

type Obj = Buffer;

function makeDb(): Buffer {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-src-'));
  const file = path.join(dir, 'live.db');
  const db = new Database(file);
  db.exec(`
    PRAGMA user_version = 7;
    CREATE TABLE products (id TEXT PRIMARY KEY, slug TEXT, deleted_at TEXT);
    CREATE TABLE product_tombstones (slug TEXT PRIMARY KEY);
    CREATE TABLE categories (id TEXT PRIMARY KEY);
    CREATE TABLE brands (id TEXT PRIMARY KEY);
    CREATE TABLE site_settings (key TEXT PRIMARY KEY, value TEXT);
  `);
  db.prepare('INSERT INTO products (id, slug) VALUES (?,?)').run('p-1', PRODUCT_SLUG);
  db.prepare("INSERT INTO products (id, slug) VALUES ('p-2','muji-led-desk-lamp')").run();
  db.prepare('INSERT INTO product_tombstones VALUES (?)').run('deleted-thing');
  db.prepare('INSERT INTO categories VALUES (?)').run('c1');
  db.prepare('INSERT INTO brands VALUES (?)').run('b1');
  db.prepare('INSERT INTO site_settings VALUES (?,?)').run('site_name', 'Alaya Insider');
  db.close();
  const bytes = fs.readFileSync(file);
  fs.rmSync(dir, { recursive: true, force: true });
  return bytes;
}

/** A bucket where objects are exactly what the manifest claims. */
function bucket(dbBytes: Buffer, opts: { parts?: number; omit?: string; corruptPart?: number; truncateGz?: boolean; manifestProducts?: number; tableProducts?: number } = {}) {
  const at = '2026-11-27T17:13:53.325Z';
  let gz = zlib.gzipSync(dbBytes);
  if (opts.truncateGz) gz = gz.subarray(0, Math.max(4, gz.length - 40));
  const count = opts.parts ?? 3;
  const size = Math.ceil(gz.length / count);
  const objects = new Map<string, Obj>();
  const parts: { name: string; bytes: number; sha256: string }[] = [];
  const { createHash } = require('crypto');
  for (let i = 0; i < count; i += 1) {
    const chunk = gz.subarray(i * size, Math.min(gz.length, (i + 1) * size));
    const name = `db/2026-11-27/catalogue.db.gz.part-${String(i + 1).padStart(2, '0')}`;
    const sha256 = createHash('sha256').update(chunk).digest('hex');
    parts.push({ name, bytes: chunk.length, sha256 });
    if (opts.omit === name) continue;
    if (opts.corruptPart === i) {
      const flipped = Buffer.from(chunk);
      flipped[Math.floor(flipped.length / 2)] ^= 0xff; // same length, different bytes
      objects.set(name, flipped);
    } else {
      objects.set(name, chunk);
    }
  }
  const manifest = {
    format: 1,
    created_at: at,
    products: opts.manifestProducts ?? 2,
    counts: { products: opts.tableProducts ?? 2, categories: 1, brands: 1, product_tombstones: 1 },
    schema_version: 7,
    database_bytes: dbBytes.length,
    gzip_bytes: parts.reduce((s, p) => s + p.bytes, 0),
    parts,
  };
  if (opts.omit !== 'manifest') objects.set('db/2026-11-27/manifest.json', Buffer.from(JSON.stringify(manifest)));
  return { objects, manifest };
}

function fakeFetch(objects: Map<string, Obj>, folder = '2026-11-27/') {
  const calls: Array<{ url: string; method: string; redirect?: string }> = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), method: (init?.method || 'GET').toUpperCase(), redirect: init?.redirect });
    const url = String(input);
    const method = (init?.method || 'GET').toUpperCase();
    if (url.endsWith('/storage/v1/object/list/alaya-backups')) {
      return new Response(JSON.stringify([{ name: folder }]), { status: 200 });
    }
    const marker = '/storage/v1/object/alaya-backups/';
    const name = url.slice(url.indexOf(marker) + marker.length);
    const body = objects.get(name);
    if (!body) return new Response('not found', { status: 404 });
    if (method === 'HEAD') return new Response(null, { status: 200 });
    return new Response(body, { status: 200 });
  }) as unknown as typeof fetch & { calls: Array<{ url: string; method: string; redirect?: string }> };
  (fetchImpl as any).calls = calls;
  return fetchImpl;
}

function run(objects: Map<string, Obj>, folder = '2026-11-27/') {
  process.env.SUPABASE_URL = 'https://example.supabase.co';
  process.env.SUPABASE_SECRET_KEY = 'sb_secret_test';
  return verifyLatestBackup({ fetchImpl: fakeFetch(objects, folder), record: false, lease: false });
}

afterAll(() => {
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SECRET_KEY;
});

describe('backup verification', () => {
  it('1 · a good multipart backup is downloaded, checked and restored', async () => {
    const db = makeDb();
    const { objects } = bucket(db, { parts: 3 });
    const report = await run(objects);

    expect(report.ok).toBe(true);
    expect(report.backup?.parts).toBe(3);
    expect(report.checks?.integrity).toBe('ok');
    expect(report.checks?.foreignKeys).toBe('ok');
    expect(report.checks?.hasLiveProducts).toBe(true);
    expect(report.checks?.counts.products).toBe(2);
    expect(report.compared?.counts).toBe('ok');
    expect(report.compared?.products).toBe('ok');
    expect(report.backup?.manifest).toBe('db/2026-11-27/manifest.json');
  });

  it('refuses redirects for listing, manifest and backup-part requests', async () => {
    const { objects } = bucket(makeDb());
    const fetchImpl = fakeFetch(objects);
    const report = await verifyLatestBackup({ fetchImpl, record: false, lease: false });
    expect(report.ok).toBe(true);
    expect(fetchImpl.calls.length).toBeGreaterThan(1);
    expect(fetchImpl.calls.every((call) => call.redirect === 'error')).toBe(true);
  });

  it('2 · a missing manifest is a failure, not an empty success', async () => {
    const db = makeDb();
    const { objects } = bucket(db, { omit: 'manifest' });
    const report = await run(objects);
    expect(report.ok).toBe(false);
    expect(report.reason).toMatch(/no manifest found/);
  });

  it('3 · a missing part fails', async () => {
    const db = makeDb();
    const { objects, manifest } = bucket(db);
    objects.delete(manifest.parts[1].name);
    const report = await run(objects);
    expect(report.ok).toBe(false);
    expect(report.reason).toMatch(/download failed \(404\)/);
  });

  it('4 · a checksum mismatch fails', async () => {
    const db = makeDb();
    const { objects } = bucket(db, { corruptPart: 0 });
    const report = await run(objects);
    expect(report.ok).toBe(false);
    expect(report.reason).toMatch(/sha256 mismatch/);
  });

  it('5 · a truncated gzip fails without touching production', async () => {
    const db = makeDb();
    const { objects } = bucket(db, { truncateGz: true, parts: 1 });
    // Manifest is rebuilt from the truncated bytes, so the length check passes
    // and the decompressor is the thing that catches it.
    const report = await run(objects);
    expect(report.ok).toBe(false);
    expect(report.reason).toMatch(/gzip failed|bytes, manifest says/);
  });

  it('6 · a corrupt SQLite file fails at integrity/read time', async () => {
    const junk = Buffer.from('SQLite format 3\u0000' + 'garbage'.repeat(200));
    const { objects } = bucket(junk);
    const report = await run(objects);
    expect(report.ok).toBe(false);
  });

  it('7 · a foreign-key violation fails', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-fk-'));
    const file = path.join(dir, 'fk.db');
    const db = new Database(file);
    db.pragma('foreign_keys = OFF');
    db.exec(`
      CREATE TABLE brands (id TEXT PRIMARY KEY);
      CREATE TABLE products (id TEXT PRIMARY KEY, slug TEXT, brand_id TEXT REFERENCES brands(id));
    `);
    db.prepare('INSERT INTO products VALUES (?,?,?)').run('x', PRODUCT_SLUG, 'missing-brand');
    db.close();
    const bytes = fs.readFileSync(file);
    fs.rmSync(dir, { recursive: true, force: true });

    const { objects } = bucket(bytes);
    const report = await run(objects);
    expect(report.ok).toBe(false);
    expect(report.checks?.foreignKeys).not.toBe('ok');
  });

  it('8 · a valid owner product does not need a hardcoded demo slug', async () => {
    const { objects } = bucket(makeDb());
    const report = await run(objects);

    expect(report.ok).toBe(true);
    expect(report.checks?.hasLiveProducts).toBe(true);
  });

  it('compares manifest product totals to active rows while preserving soft-deleted rows', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-soft-deleted-'));
    const file = path.join(dir, 'soft.db');
    const db = new Database(file);
    db.exec(`
      CREATE TABLE products (id TEXT PRIMARY KEY, slug TEXT, deleted_at TEXT);
      CREATE TABLE product_tombstones (slug TEXT PRIMARY KEY);
      CREATE TABLE categories (id TEXT PRIMARY KEY);
      CREATE TABLE brands (id TEXT PRIMARY KEY);
    `);
    db.prepare('INSERT INTO products VALUES (?,?,?)').run('active', 'owner-active-item', null);
    db.prepare('INSERT INTO products VALUES (?,?,?)').run('deleted', 'owner-deleted-item', '2026-11-27T10:00:00.000Z');
    db.prepare('INSERT INTO product_tombstones VALUES (?)').run('deleted-thing');
    db.prepare('INSERT INTO categories VALUES (?)').run('c1');
    db.prepare('INSERT INTO brands VALUES (?)').run('b1');
    db.close();
    const bytes = fs.readFileSync(file);
    fs.rmSync(dir, { recursive: true, force: true });

    const { objects } = bucket(bytes, { manifestProducts: 1, tableProducts: 2 });
    const report = await run(objects);

    expect(report.ok).toBe(true);
    expect(report.checks?.hasLiveProducts).toBe(true);
    expect(report.checks?.counts.products).toBe(2);
    expect(report.compared?.products).toBe('ok');
  });

  it('9 · an empty active catalogue fails the restore verdict', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-empty-catalogue-'));
    const file = path.join(dir, 'n.db');
    const db = new Database(file);
    db.exec('CREATE TABLE products (id TEXT PRIMARY KEY, slug TEXT, deleted_at TEXT)');
    db.close();
    const bytes = fs.readFileSync(file);
    fs.rmSync(dir, { recursive: true, force: true });

    const { objects } = bucket(bytes, { manifestProducts: 0, tableProducts: 0 });
    const report = await run(objects);
    expect(report.ok).toBe(false);
    expect(report.checks?.hasLiveProducts).toBe(false);
    expect(report.reason).toMatch(/no active products/);
  });

  it('finds and restores a timestamped immutable run folder from the bucket listing', async () => {
    const { objects } = bucket(makeDb());
    const folder = '2026-11-27T182445-a1b2c3d4';
    const timestampedObjects = new Map<string, Obj>();
    for (const [name, bytes] of objects) {
      const renamed = name.replace('db/2026-11-27/', `db/${folder}/`);
      if (name === 'db/2026-11-27/manifest.json') {
        const manifest = JSON.parse(bytes.toString('utf8'));
        manifest.parts = manifest.parts.map((part: { name: string }) => ({
          ...part,
          name: part.name.replace('db/2026-11-27/', `db/${folder}/`),
        }));
        timestampedObjects.set(renamed, Buffer.from(JSON.stringify(manifest)));
      } else {
        timestampedObjects.set(renamed, bytes);
      }
    }

    const report = await run(timestampedObjects, `${folder}/`);
    expect(report.ok).toBe(true);
    expect(report.backup?.manifest).toBe(`db/${folder}/manifest.json`);
  });

  it('accepts an immutable timestamped run folder while retaining legacy daily-folder compatibility', () => {
    const { manifest } = bucket(Buffer.from('not-used-for-path-check'));
    const timestamped = {
      ...manifest,
      parts: manifest.parts.map((part) => ({
        ...part,
        name: part.name.replace('db/2026-11-27/', 'db/2026-11-27T182445-a1b2c3d4/'),
      })),
    };
    const result = validateManifest(timestamped);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.prefix).toBe('db/2026-11-27T182445-a1b2c3d4');
    expect(validateManifest(manifest).ok).toBe(true);
  });

  it('9 · duplicate or out-of-order parts are rejected by the manifest validator', () => {
    const base = {
      format: 1,
      parts: [
        { name: 'db/2026-11-27/catalogue.db.gz.part-01', bytes: 10, sha256: 'a'.repeat(64) },
      ],
    };
    expect(validateManifest(base).ok).toBe(true);

    const duplicate = { ...base, parts: [base.parts[0], base.parts[0]] };
    expect(validateManifest(duplicate).ok).toBe(false);

    const skipped = { ...base, parts: [{ ...base.parts[0], name: 'db/2026-11-27/catalogue.db.gz.part-02' }] };
    expect(validateManifest(skipped).ok).toBe(false);

    const traversal = { ...base, parts: [{ ...base.parts[0], name: 'db/../../secrets/catalogue.db.gz.part-01' }] };
    expect(validateManifest(traversal).ok).toBe(false);

    const otherBucket = { ...base, parts: [{ ...base.parts[0], name: 'db/2026-11-27/../../other/manifest.json' }] };
    expect(validateManifest(otherBucket).ok).toBe(false);

    const tooMany = { ...base, parts: Array.from({ length: MAX_PARTS + 1 }, (_, i) => ({ ...base.parts[0], name: `db/2026-11-27/catalogue.db.gz.part-${String(i + 1).padStart(2, '0')}` })) };
    expect(validateManifest(tooMany).ok).toBe(false);
  });

  it('10 · an interrupted restoration leaves no temp copies behind', async () => {
    const before = fs.readdirSync(os.tmpdir()).filter((f) => f.startsWith('alaya-restore-'));
    const db = makeDb();
    const { objects } = bucket(db, { corruptPart: 1 });
    const report = await run(objects);
    expect(report.ok).toBe(false);
    const after = fs.readdirSync(os.tmpdir()).filter((f) => f.startsWith('alaya-restore-'));
    expect(after).toEqual(before);
  });

  it('12 · a count mismatch is published WITH the table that moved, not just "failed"', async () => {
    /**
     * Production, 2026-12-09: /api/version said `verified: false,
     * reason: "verification checks failed"` and nothing else, so the owner could
     * not tell whether the backup was corrupt or the catalogue had simply grown
     * since it was taken. The verifier always knew (`mismatches`); the public
     * report dropped it. A failure verdict is only useful if it names its cause.
     */
    const db = makeDb();
    const { objects, manifest } = bucket(db);
    const drifted = JSON.parse(JSON.stringify(manifest)) as Record<string, any>;
    drifted.counts = { ...drifted.counts, products: Number(drifted.counts.products) + 5 };
    objects.set(manifest.object || 'db/2026-11-27/manifest.json', Buffer.from(JSON.stringify(drifted)));
    const report = await run(objects);
    expect(report.ok).toBe(false);
    expect(report.mismatches?.length).toBeGreaterThan(0);
    expect(report.mismatches?.join(' ')).toMatch(/products/);
    expect(report.mismatches?.join(' ')).toMatch(/restored \d+, manifest \d+/);
  });

  it('11 · an old manifest without counts reports comparisons as unavailable, never as passed', async () => {
    const db = makeDb();
    const { objects, manifest } = bucket(db);
    const { counts, ...legacy } = manifest as unknown as Record<string, unknown>;
    void counts;
    objects.set('db/2026-11-27/manifest.json', Buffer.from(JSON.stringify(legacy)));
    const report = await run(objects);
    expect(report.ok).toBe(true);
    expect(report.compared?.counts).toBe('unavailable');
    expect(report.compared?.products).toBe('ok');
  });
});
