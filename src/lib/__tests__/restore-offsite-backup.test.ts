import crypto from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import Database from 'better-sqlite3';

const SCRIPT = path.join(process.cwd(), 'scripts', 'restore-offsite-backup.mjs');
const VERIFIER = path.join(process.cwd(), 'scripts', 'verify-production-snapshot.mjs');

describe('restore-offsite-backup CLI (multipart verification & safety)', () => {
  const dirs: string[] = [];
  const tmp = () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-restore-cli-'));
    dirs.push(d);
    return d;
  };

  // Hermetic subprocess env. CI sets DATABASE_PATH=/tmp/alaya-ci.db, and the
  // CLI (correctly) refuses to restore anywhere near a live DATABASE_PATH.
  // Inheriting it made tests 1-2 fail only under CI (2 failed on run
  // 50374802765) while passing locally. Strip it — and any Supabase
  // credentials — so the suite behaves the same on every host.
  function cleanEnv(): NodeJS.ProcessEnv {
    const env = { ...process.env };
    delete env.DATABASE_PATH;
    delete env.SUPABASE_SERVICE_KEY;
    delete env.SUPABASE_SERVICE_ROLE_KEY;
    delete env.SUPABASE_SECRET_KEY;
    delete env.SUPABASE_URL;
    return env;
  }
  afterAll(() => {
    for (const d of dirs) {
      fs.rmSync(d, { recursive: true, force: true });
    }
  });

  function createFixtureBackup() {
    const srcDir = tmp();
    const partsDir = tmp();
    const dbFile = path.join(srcDir, 'src.db');
    const db = new Database(dbFile);
    db.exec(`
      CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT, slug TEXT);
      CREATE TABLE brands (id TEXT PRIMARY KEY, name TEXT, slug TEXT);
      CREATE TABLE collections (id TEXT PRIMARY KEY, slug TEXT, is_active INTEGER);
      CREATE TABLE collection_products (collection_id TEXT, product_id TEXT);
      CREATE TABLE products (id TEXT PRIMARY KEY, name TEXT, slug TEXT, status TEXT, deleted_at TEXT);
    `);
    db.prepare("INSERT INTO categories VALUES ('c1', 'Home', 'home')").run();
    db.prepare("INSERT INTO brands VALUES ('b1', 'Nordic', 'nordic')").run();
    db.prepare("INSERT INTO collections VALUES ('col1', 'desk', 1)").run();
    db.prepare("INSERT INTO products VALUES ('p1', 'Studio Lamp', 'studio-lamp', 'published', NULL)").run();
    db.prepare("INSERT INTO collection_products VALUES ('col1', 'p1')").run();
    db.close();

    const rawDb = fs.readFileSync(dbFile);
    const gz = zlib.gzipSync(rawDb);
    const mid = Math.ceil(gz.length / 2);
    const p1 = gz.subarray(0, mid);
    const p2 = gz.subarray(mid);
    const sha = (b: Buffer) => crypto.createHash('sha256').update(b).digest('hex');

    fs.writeFileSync(path.join(partsDir, 'catalogue.db.gz.part-01'), p1);
    fs.writeFileSync(path.join(partsDir, 'catalogue.db.gz.part-02'), p2);
    fs.writeFileSync(
      path.join(partsDir, 'manifest.json'),
      JSON.stringify({
        format: 1,
        created_at: '2026-12-11T16:05:59Z',
        products: 1,
        database_bytes: rawDb.length,
        gzip_bytes: gz.length,
        parts: [
          { name: 'db/2026-12-11T160509-be1924e9/catalogue.db.gz.part-01', bytes: p1.length, sha256: sha(p1) },
          { name: 'db/2026-12-11T160509-be1924e9/catalogue.db.gz.part-02', bytes: p2.length, sha256: sha(p2) },
        ],
      }),
    );
    return { partsDir, rawDb };
  }

  it('verifies part sizes/SHA-256, restores SQLite DB into temp dir, and passes snapshot verifier', () => {
    const { partsDir, rawDb } = createFixtureBackup();
    const outDir = path.join(tmp(), 'restored');
    const out = execFileSync(process.execPath, [SCRIPT, '--from-dir', partsDir, '--out', outDir], {
      encoding: 'utf8',
      env: cleanEnv(),
    });
    const parsed = JSON.parse(out);
    expect(parsed.ok).toBe(true);
    expect(parsed.partsVerified).toBe(2);
    expect(parsed.integrityCheck).toBe('ok');
    expect(parsed.restoredProducts).toBe(1);
    expect(fs.readFileSync(parsed.restoredDbPath).equals(rawDb)).toBe(true);

    const snapOut = execFileSync(process.execPath, [VERIFIER, '--dir', outDir, '--db', 'catalogue.db'], {
      encoding: 'utf8',
    });
    expect(JSON.parse(snapOut).ok).toBe(true);
  });

  it('aborts loudly on part SHA-256 mismatch and refuses restoring inside repo', () => {
    const { partsDir } = createFixtureBackup();
    const p1Path = path.join(partsDir, 'catalogue.db.gz.part-01');
    const corrupted = Buffer.from(fs.readFileSync(p1Path));
    corrupted[0] ^= 0xff;
    fs.writeFileSync(p1Path, corrupted);

    const outDir = path.join(tmp(), 'bad');
    const badRes = spawnSync(process.execPath, [SCRIPT, '--from-dir', partsDir, '--out', outDir], {
      encoding: 'utf8',
      env: cleanEnv(),
    });
    expect(badRes.status).not.toBe(0);
    expect(badRes.stderr).toMatch(/SHA-256 mismatch/i);

    const repoOutRes = spawnSync(
      process.execPath,
      [SCRIPT, '--from-dir', partsDir, '--out', path.join(process.cwd(), 'data', 'bad-restore')],
      { encoding: 'utf8', env: cleanEnv() },
    );
    expect(repoOutRes.status).not.toBe(0);
    expect(repoOutRes.stderr).toMatch(/REFUSED/);
  });

  it('refuses cleanly without SUPABASE_SERVICE_KEY', () => {
    const outDir = path.join(tmp(), 'nokey');
    const res = spawnSync(
      process.execPath,
      [SCRIPT, '--prefix', 'db/2026-12-11T160509-be1924e9', '--out', outDir],
      { env: cleanEnv(), encoding: 'utf8' },
    );
    expect(res.status).toBe(2);
    expect(res.stderr).toMatch(/REFUSED/);
  });
});
