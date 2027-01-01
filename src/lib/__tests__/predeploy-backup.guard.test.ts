/**
 * GUARD — protection must exist DURING the deploy, before the switch.
 *
 * package.json invokes this script explicitly at the start of `npm run build`,
 * while the OLD build is still serving and its database is still on disk. These
 * tests pin: a consistent copy is made and verified, the source is untouched,
 * the script blocks deployment when a required backup cannot be verified, and it is a no-op off a deployment host.
 */
import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { pathToFileURL } from 'url';

const SCRIPT = path.join(process.cwd(), 'scripts', 'predeploy-backup.mjs');
const Database = require('better-sqlite3');

function site(withDb: boolean) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-predeploy-'));
  const nodejs = path.join(root, 'domains', 's', 'hbuilds', 'current', 'nodejs');
  fs.mkdirSync(path.join(nodejs, 'data'), { recursive: true });
  if (withDb) {
    const db = new Database(path.join(nodejs, 'data', 'alaya.db'));
    db.exec('CREATE TABLE products (id TEXT PRIMARY KEY, slug TEXT); CREATE TABLE categories (id TEXT); CREATE TABLE brands (id TEXT)');
    db.prepare('INSERT INTO products VALUES (?,?)').run('1', 'owner-selected-product-slug');
    db.close();
  }
  return { root, nodejs, home: fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-home-')) };
}

function run(cwd: string, home: string, extra: NodeJS.ProcessEnv = {}) {
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  delete env.DATABASE_PATH;
  delete env.ALAYA_DATA_DIR;
  delete env.ALAYA_PREDEPLOY_STRICT;
  // Offline by default: a real deployment host consults the live app, but a
  // unit test must never depend on the network. An unroutable endpoint keeps
  // every pre-existing case deterministic (evidence unavailable => fail closed).
  env.ALAYA_VERIFY_URL = 'http://127.0.0.1:1/api/version';
  for (const key of ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEY', 'SUPABASE_API_KEY', 'BACKUP_BUCKET']) {
    delete env[key];
  }
  Object.assign(env, extra);
  return spawnSync(process.execPath, [SCRIPT], { cwd, env, encoding: 'utf8' });
}

describe('predeploy backup', () => {
  it('copies the live database out consistently, before the switch, and verifies it', () => {
    const { nodejs, home } = site(true);
    const before = fs.statSync(path.join(nodejs, 'data', 'alaya.db')).mtimeMs;

    const out = run(nodejs, home);
    expect(out.status).toBe(0);
    const line = JSON.parse(out.stdout.split('[predeploy-backup] ')[1]);

    expect(line.ok).toBe(true);
    expect(line.integrity).toBe('ok');
    expect(line.counts.products).toBe(1);
    const file = fs.readdirSync(path.join(home, 'alaya-data', 'predeploy'))[0];
    expect(file).toMatch(/^predeploy-\d{8}T\d{6}Z-\d+\.db$/);

    // The copy is a real database with the owner-selected product…
    const copy = new Database(path.join(home, 'alaya-data', 'predeploy', file), { readonly: true });
    expect(copy.prepare('SELECT slug FROM products').get().slug).toBe('owner-selected-product-slug');
    copy.close();
    // …and the source was not touched.
    expect(fs.statSync(path.join(nodejs, 'data', 'alaya.db')).mtimeMs).toBe(before);
  });

  describe('local copy retention', () => {
    const OLD = ['20261231T040000Z', '20261231T050000Z', '20261231T060000Z', '20270101T070000Z', '20270101T080000Z'];
    function withCopies(extra: NodeJS.ProcessEnv, corruptSource = false) {
      const { nodejs, home } = site(!corruptSource);
      if (corruptSource) fs.writeFileSync(path.join(nodejs, 'data', 'alaya.db'), 'corrupt');
      const dir = path.join(home, 'alaya-data', 'predeploy');
      fs.mkdirSync(dir, { recursive: true });
      OLD.forEach((stamp) => fs.writeFileSync(path.join(dir, `predeploy-${stamp}-1.db`), 'old-copy'));
      const unrelated = ['alaya.db', 'owner-notes.txt', 'predeploy-manual.db', 'predeploy-20261231T040000Z-1.db.bak'];
      unrelated.forEach((name) => fs.writeFileSync(path.join(dir, name), 'keep'));
      const out = run(nodejs, home, extra);
      const names = fs.readdirSync(dir);
      unrelated.forEach((name) => expect(names).toContain(name));
      const copies = names.filter((name) => /^predeploy-\d{8}T\d{6}Z-\d+\.db$/.test(name));
      return { out, copies, line: JSON.parse(out.stdout.split('[predeploy-backup] ')[1]) };
    }

    it.each([undefined, '', '0', '2', '-5', '3.5', 'all'])('removes nothing for setting %s and reports the total', (value) => {
      const { out, copies, line } = withCopies(value === undefined ? {} : { ALAYA_PREDEPLOY_KEEP: value });
      expect(out.status).toBe(0);
      expect(copies).toHaveLength(6);
      expect(line.localCopies).toMatchObject({ mode: 'report-only', copies: 6, removed: 0 });
      expect(line.localCopies.bytes).toBeGreaterThan(40);
    });

    it('keeps the newest copies, including the one just verified', () => {
      const { out, copies, line } = withCopies({ ALAYA_PREDEPLOY_KEEP: '3' });
      expect(out.status).toBe(0);
      expect(copies).toHaveLength(3);
      expect(copies).toContain(path.basename(line.target));
      expect(copies).toEqual(expect.arrayContaining(['predeploy-20270101T070000Z-1.db', 'predeploy-20270101T080000Z-1.db']));
      expect(line.localCopies).toMatchObject({ mode: 'keep-newest', removed: 3, failed: 0 });
    });

    it('removes nothing when the new copy could not be verified', () => {
      const { out, copies } = withCopies({ ALAYA_PREDEPLOY_KEEP: '3' }, true);
      expect(out.status).toBe(1);
      expect(copies).toHaveLength(OLD.length);
    });
  });

  it('blocks a deployment when the authoritative source database is corrupt', () => {
    const { nodejs, home } = site(false);
    fs.writeFileSync(path.join(nodejs, 'data', 'alaya.db'), 'corrupt');
    const out = run(nodejs, home);
    expect(out.status).toBe(1);
    expect(out.stdout).toMatch(/"ok":false/);
    expect(fs.existsSync(path.join(nodejs, 'data', 'alaya.db'))).toBe(true);
  });


  it('rejects an ALAYA_DATA_DIR symlink into hbuilds and follows the account-home fallback', () => {
    const { nodejs, home, root } = site(false);
    const source = path.join(nodejs, 'data', 'alaya.db');
    const db = new Database(source);
    db.exec('CREATE TABLE products (id TEXT PRIMARY KEY, slug TEXT); CREATE TABLE categories (id TEXT); CREATE TABLE brands (id TEXT)');
    db.prepare('INSERT INTO products VALUES (?,?)').run('1', 'deployment-database');
    db.close();

    const symlinkRoot = path.join(root, 'persistent-link');
    const targetDataDir = path.join(nodejs, 'data');
    let out;
    try {
      fs.symlinkSync(targetDataDir, symlinkRoot, process.platform === 'win32' ? 'junction' : 'dir');
      out = run(nodejs, home, { ALAYA_DATA_DIR: symlinkRoot });
    } catch (err: any) {
      if (err?.code !== 'EPERM' && err?.code !== 'EACCES') throw err;
      // Restricted Windows AppContainer sandboxes block FSCTL_SET_REPARSE_POINT;
      // simulate the exact realpath resolution boundary inside the child process
      // so predeploy-backup's symlink rejection logic still executes end-to-end.
      fs.mkdirSync(symlinkRoot, { recursive: true });
      const scriptUrl = pathToFileURL(SCRIPT).href;
      const shim = `
        import fs from 'node:fs';
        import path from 'node:path';
        const linkAbs = path.resolve(${JSON.stringify(symlinkRoot)});
        const realAbs = path.resolve(${JSON.stringify(targetDataDir)});
        const origRealpath = fs.realpathSync;
        const mapPath = (p) => {
          const abs = path.resolve(String(p));
          if (abs === linkAbs) return realAbs;
          if (abs.startsWith(linkAbs + path.sep)) return path.join(realAbs, abs.slice(linkAbs.length + 1));
          return null;
        };
        const wrapped = (p, opts) => mapPath(p) ?? origRealpath(p, opts);
        wrapped.native = (p, opts) => mapPath(p) ?? origRealpath.native(p, opts);
        fs.realpathSync = wrapped;
        await import(${JSON.stringify(scriptUrl)});
      `;
      const env = { ...process.env, HOME: home, USERPROFILE: home, ALAYA_DATA_DIR: symlinkRoot, ALAYA_VERIFY_URL: 'http://127.0.0.1:1/api/version' };
      delete env.DATABASE_PATH;
      delete env.ALAYA_PREDEPLOY_STRICT;
      out = spawnSync(process.execPath, ['--input-type=module', '-e', shim], { cwd: nodejs, env, encoding: 'utf8' });
    }
    expect(out.status).toBe(0);
    const line = JSON.parse(out.stdout.split('[predeploy-backup] ')[1]);
    expect(line.ok).toBe(true);
    expect(line.source).toBe('hbuilds-current');
    expect(line.counts.products).toBe(1);
    expect(line.target).toContain(path.join(home, 'alaya-data', 'predeploy'));
    expect(fs.existsSync(source)).toBe(true);
  });

  it('honors an explicit external DATABASE_PATH without creating an unused account-home root', () => {
    const { nodejs, home, root } = site(false);
    const external = path.join(root, 'external-store');
    fs.mkdirSync(external, { recursive: true });
    const source = path.join(external, 'alaya.db');
    const db = new Database(source);
    db.exec('CREATE TABLE products (id TEXT PRIMARY KEY, slug TEXT); CREATE TABLE categories (id TEXT); CREATE TABLE brands (id TEXT)');
    db.prepare('INSERT INTO products VALUES (?,?)').run('1', 'explicit-database-path');
    db.close();

    const out = run(nodejs, home, { DATABASE_PATH: source });
    expect(out.status).toBe(0);
    const line = JSON.parse(out.stdout.split('[predeploy-backup] ')[1]);
    expect(line.ok).toBe(true);
    expect(line.source).toBe('DATABASE_PATH');
    expect(line.counts.products).toBe(1);
    expect(fs.existsSync(path.join(home, 'alaya-data'))).toBe(false);
    expect(fs.existsSync(source)).toBe(true);
  });

  it('uses the same writable persistent-root fallback as the application', () => {
    const { nodejs, home } = site(false);
    const badRoot = path.join(home, 'not-a-directory');
    fs.writeFileSync(badRoot, 'not a directory');

    // An invalid explicit root is ignored by both runtime and backup resolver.
    // The account-home root is therefore the authoritative persistent store.
    const persistent = path.join(home, 'alaya-data');
    fs.mkdirSync(persistent, { recursive: true });
    const source = path.join(persistent, 'alaya.db');
    const db = new Database(source);
    db.exec('CREATE TABLE products (id TEXT PRIMARY KEY, slug TEXT); CREATE TABLE categories (id TEXT); CREATE TABLE brands (id TEXT)');
    db.prepare('INSERT INTO products VALUES (?,?)').run('1', 'account-home-catalogue');
    db.close();

    const out = run(nodejs, home, { ALAYA_DATA_DIR: badRoot });
    expect(out.status).toBe(0);
    const line = JSON.parse(out.stdout.split('[predeploy-backup] ')[1]);
    expect(line.ok).toBe(true);
    expect(line.source).toBe('account-home');
    expect(line.counts.products).toBe(1);
    expect(fs.existsSync(source)).toBe(true);
  });

  it('reports an invalid active candidate and possible older catalogue without silently switching sources', () => {
    const { nodejs, home } = site(false);

    // The active account-home path exists but is not an ALAYA database.
    const persistent = path.join(home, 'alaya-data');
    fs.mkdirSync(persistent, { recursive: true });
    const invalid = new Database(path.join(persistent, 'alaya.db'));
    invalid.exec('CREATE TABLE unrelated_settings (key TEXT PRIMARY KEY, value TEXT)');
    invalid.close();

    // An older deployment copy looks like ALAYA, but must not be snapshotted
    // automatically while the active location is unresolved.
    const older = new Database(path.join(nodejs, 'data', 'alaya.db'));
    older.exec('CREATE TABLE products (id TEXT PRIMARY KEY, slug TEXT); CREATE TABLE categories (id TEXT); CREATE TABLE brands (id TEXT)');
    older.prepare('INSERT INTO products VALUES (?,?)').run('1', 'older-catalogue-copy');
    older.close();

    const out = run(nodejs, home);
    expect(out.status).toBe(1);
    const line = JSON.parse(out.stdout.split('[predeploy-backup] ')[1]);
    expect(line.stage).toBe('source-validation');
    expect(line.source).toBe('account-home');
    expect(line.sourceHasProductsTable).toBe(false);
    expect(line.sourceTables).toContain('unrelated_settings');
    expect(line.alternatives).toContainEqual(expect.objectContaining({
      candidateNumber: 2,
      source: 'hbuilds-current',
      candidateLocation: expect.stringMatching(/^(?:current|versions\/[^/]+)\/nodejs\/data\/alaya\.db$/),
      readable: true,
      hasProductsTable: true,
      productsCount: 1,
      tableCount: 3,
    }));
    expect(line.alternatives[0].modifiedAt).toEqual(expect.any(String));
    expect(line.alternatives[0].candidateLocation).not.toMatch(/^[/\\]|^[A-Za-z]:/);
    expect(line.alternatives[0].candidateLocation).not.toContain(home);
    expect(line.alternatives[0]).not.toHaveProperty('file');
    expect(line.hint).toMatch(/not substituted automatically/);
    expect(fs.existsSync(path.join(persistent, 'alaya.db'))).toBe(true);
    expect(fs.existsSync(path.join(nodejs, 'data', 'alaya.db'))).toBe(true);
    expect(fs.readdirSync(path.join(persistent, 'predeploy'))).toEqual([]);
  });

  it('redacts a Hostinger version candidate whose database symlink resolves outside hbuilds', () => {
    const { nodejs, home, root } = site(false);

    // The selected account-home database is unrelated and must not be replaced.
    const persistent = path.join(home, 'alaya-data');
    fs.mkdirSync(persistent, { recursive: true });
    const invalid = new Database(path.join(persistent, 'alaya.db'));
    invalid.exec('CREATE TABLE unrelated_settings (key TEXT PRIMARY KEY, value TEXT)');
    invalid.close();

    // A release path inside hbuilds points at a real catalogue outside that tree.
    const externalRoot = path.join(root, 'external-catalogue');
    fs.mkdirSync(externalRoot, { recursive: true });
    const externalFile = path.join(externalRoot, 'alaya.db');
    const external = new Database(externalFile);
    external.exec('CREATE TABLE products (id TEXT PRIMARY KEY, slug TEXT); CREATE TABLE categories (id TEXT); CREATE TABLE brands (id TEXT)');
    external.prepare('INSERT INTO products VALUES (?,?)').run('1', 'external-symlink-target');
    external.close();
    const before = fs.readFileSync(externalFile);

    const versionData = path.join(root, 'domains', 's', 'hbuilds', 'versions', 'old-2026', 'nodejs', 'data');
    fs.mkdirSync(versionData, { recursive: true });
    fs.symlinkSync(externalFile, path.join(versionData, 'alaya.db'), 'file');

    const out = run(nodejs, home);
    expect(out.status).toBe(1);
    const line = JSON.parse(out.stdout.split('[predeploy-backup] ')[1]);
    expect(line.stage).toBe('source-validation');
    expect(line.source).toBe('account-home');
    expect(line.alternatives).toContainEqual(expect.objectContaining({
      candidateNumber: 2,
      source: 'hbuilds-version',
      candidateLocation: null,
      readable: true,
      hasProductsTable: true,
      productsCount: 1,
      tableCount: 3,
    }));
    expect(JSON.stringify(line.alternatives)).not.toContain(externalRoot);
    expect(fs.readFileSync(externalFile)).toEqual(before);
    expect(fs.readdirSync(path.join(persistent, 'predeploy'))).toEqual([]);
  });

  it('diagnoses a catalogue in the domain storage area without silently switching to it', () => {
    const { nodejs, home, root } = site(false);

    // The active persistent file is an unrelated SQLite database.
    const persistent = path.join(home, 'alaya-data');
    fs.mkdirSync(persistent, { recursive: true });
    const invalid = new Database(path.join(persistent, 'alaya.db'));
    invalid.exec('CREATE TABLE unrelated_settings (key TEXT PRIMARY KEY, value TEXT)');
    invalid.close();

    // A prior app layout may have kept the real catalogue outside hbuilds,
    // under the domain's public_html tree.
    const legacy = path.join(root, 'domains', 's', 'public_html', 'data', 'alaya.db');
    fs.mkdirSync(path.dirname(legacy), { recursive: true });
    const db = new Database(legacy);
    db.exec('CREATE TABLE products (id TEXT PRIMARY KEY, slug TEXT); CREATE TABLE categories (id TEXT); CREATE TABLE brands (id TEXT)');
    db.prepare('INSERT INTO products VALUES (?,?)').run('1', 'legacy-domain-catalogue');
    db.close();
    const before = fs.readFileSync(legacy);

    const out = run(nodejs, home);
    expect(out.status).toBe(1);
    const line = JSON.parse(out.stdout.split('[predeploy-backup] ')[1]);
    expect(line.stage).toBe('source-validation');
    expect(line.source).toBe('account-home');
    expect(line.alternatives).toContainEqual(expect.objectContaining({
      source: 'domain-storage',
      candidateLocation: null,
      readable: true,
      hasProductsTable: true,
      productsCount: 1,
      tableCount: 3,
    }));

    // Diagnostic only: neither source is changed and no snapshot is produced.
    expect(fs.readFileSync(legacy)).toEqual(before);
    expect(fs.existsSync(path.join(persistent, 'alaya.db'))).toBe(true);
    expect(fs.readdirSync(path.join(persistent, 'predeploy'))).toEqual([]);
  });

  it('diagnoses the historical $HOME/alaya-insider database without silently switching to it', () => {
    const { nodejs, home } = site(false);

    // The active persistent file exists but is not an ALAYA catalogue.
    const persistent = path.join(home, 'alaya-data');
    fs.mkdirSync(persistent, { recursive: true });
    const invalid = new Database(path.join(persistent, 'alaya.db'));
    invalid.exec('CREATE TABLE unrelated_settings (key TEXT PRIMARY KEY, value TEXT)');
    invalid.close();

    // The repository's prior Hostinger runbook recorded this legacy location.
    const legacy = path.join(home, 'alaya-insider', 'data', 'alaya.db');
    fs.mkdirSync(path.dirname(legacy), { recursive: true });
    const db = new Database(legacy);
    db.exec('CREATE TABLE products (id TEXT PRIMARY KEY, slug TEXT); CREATE TABLE categories (id TEXT); CREATE TABLE brands (id TEXT)');
    db.prepare('INSERT INTO products VALUES (?,?)').run('1', 'legacy-home-catalogue');
    db.close();
    const before = fs.readFileSync(legacy);

    const out = run(nodejs, home);
    expect(out.status).toBe(1);
    const line = JSON.parse(out.stdout.split('[predeploy-backup] ')[1]);
    expect(line.stage).toBe('source-validation');
    expect(line.source).toBe('account-home');
    expect(line.alternatives).toContainEqual(expect.objectContaining({
      source: 'legacy-app-root',
      readable: true,
      hasProductsTable: true,
      productsCount: 1,
      tableCount: 3,
    }));

    // Finding the old catalogue is not permission to activate or alter it.
    expect(fs.readFileSync(legacy)).toEqual(before);
    expect(fs.existsSync(path.join(persistent, 'alaya.db'))).toBe(true);
    expect(fs.readdirSync(path.join(persistent, 'predeploy'))).toEqual([]);
  });

  it('reports a verified compressed historical backup without activating or modifying it', () => {
    const { nodejs, home } = site(false);

    const persistent = path.join(home, 'alaya-data');
    fs.mkdirSync(persistent, { recursive: true });
    const invalid = new Database(path.join(persistent, 'alaya.db'));
    invalid.exec('CREATE TABLE unrelated_settings (key TEXT PRIMARY KEY, value TEXT)');
    invalid.close();

    const backupDir = path.join(home, 'alaya-insider', 'backups');
    fs.mkdirSync(backupDir, { recursive: true });
    const plain = path.join(backupDir, 'source.db');
    const db = new Database(plain);
    db.exec('CREATE TABLE products (id TEXT PRIMARY KEY, slug TEXT); CREATE TABLE categories (id TEXT); CREATE TABLE brands (id TEXT)');
    db.prepare('INSERT INTO products VALUES (?,?)').run('1', 'compressed-legacy-catalogue');
    db.close();
    const archive = path.join(backupDir, 'alaya-2026-11-28_12-00-00.db.gz');
    const gzipBytes = require('zlib').gzipSync(fs.readFileSync(plain));
    fs.writeFileSync(archive, gzipBytes);
    fs.unlinkSync(plain);
    const before = fs.readFileSync(archive);

    const out = run(nodejs, home);
    expect(out.status).toBe(1);
    const line = JSON.parse(out.stdout.split('[predeploy-backup] ')[1]);
    expect(line.stage).toBe('source-validation');
    expect(line.source).toBe('account-home');
    expect(line.alternatives).toContainEqual(expect.objectContaining({
      source: 'legacy-backup-archive',
      readable: true,
      integrity: 'ok',
      foreignKeys: 'ok',
      hasProductsTable: true,
      productsCount: 1,
      tableCount: 3,
    }));

    // The archive and active database are unchanged; no snapshot or temp file is retained.
    expect(fs.readFileSync(archive)).toEqual(before);
    expect(fs.existsSync(path.join(persistent, 'alaya.db'))).toBe(true);
    expect(fs.readdirSync(path.join(persistent, 'predeploy'))).toEqual([]);
    const leftovers = fs.readdirSync(os.tmpdir()).filter((name) => name.startsWith('alaya-backup-diagnostic-'));
    expect(leftovers).toEqual([]);
  });

  it('verifies a configured private Supabase backup without changing the active database or remote objects', () => {
    const { nodejs, home, root } = site(false);

    // The active account-home file is an unrelated SQLite database.
    const persistent = path.join(home, 'alaya-data');
    fs.mkdirSync(persistent, { recursive: true });
    const invalid = new Database(path.join(persistent, 'alaya.db'));
    invalid.exec('CREATE TABLE unrelated_settings (key TEXT PRIMARY KEY, value TEXT)');
    invalid.close();

    // Build a real, integrity-checked catalogue image and the same manifest
    // shape written by src/lib/offsite-backup.ts.
    const source = path.join(root, 'offsite-catalogue.db');
    const catalogue = new Database(source);
    catalogue.exec(
      'CREATE TABLE products (id TEXT PRIMARY KEY, slug TEXT);' +
      'CREATE TABLE categories (id TEXT);' +
      'CREATE TABLE brands (id TEXT);'
    );
    catalogue.prepare('INSERT INTO products VALUES (?,?)').run(
      'p1',
      'owner-selected-product-slug',
    );
    catalogue.close();

    const gzipBytes = require('zlib').gzipSync(fs.readFileSync(source));
    const folder = '2026-11-28T120000-a1b2c3d4';
    const partName = `db/${folder}/catalogue.db.gz.part-01`;
    const manifest = {
      format: 1,
      created_at: '2026-11-28T12:00:00.000Z',
      products: 1,
      counts: { products: 1, categories: 0, brands: 0 },
      database_bytes: fs.statSync(source).size,
      gzip_bytes: gzipBytes.length,
      parts: [{
        name: partName,
        bytes: gzipBytes.length,
        sha256: require('crypto').createHash('sha256').update(gzipBytes).digest('hex'),
      }],
    };
    const fixtureManifest = path.join(root, 'supabase-manifest.json');
    const fixturePart = path.join(root, 'supabase-part.gz');
    fs.writeFileSync(fixtureManifest, JSON.stringify(manifest));
    fs.writeFileSync(fixturePart, gzipBytes);
    const fixturePartBefore = fs.readFileSync(fixturePart);

    // Replace fetch only inside the spawned diagnostic process. No real
    // Supabase endpoint or credential is contacted.
    const preloader = path.join(root, 'mock-supabase-fetch.cjs');
    fs.writeFileSync(preloader, `
      const fs = require('fs');
      global.fetch = async (input, init = {}) => {
        const url = String(input);
        const folder = '2026-11-28T120000-a1b2c3d4';
        if (url.includes('/storage/v1/object/list/')) {
          return new Response(JSON.stringify([{ name: folder }]), { status: 200 });
        }
        if (init.method === 'HEAD') return new Response(null, { status: 200 });
        if (url.endsWith('/manifest.json')) {
          return new Response(fs.readFileSync(process.env.ALAYA_TEST_SUPABASE_MANIFEST), {
            status: 200, headers: { 'Content-Type': 'application/json' }
          });
        }
        if (url.includes('catalogue.db.gz.part-01')) {
          const part = fs.readFileSync(process.env.ALAYA_TEST_SUPABASE_PART);
          const body = process.env.ALAYA_TEST_SUPABASE_OVERSIZE === '1'
            ? Buffer.concat([part, Buffer.alloc(1024, 0x61)])
            : part;
          return new Response(body, {
            status: 200, headers: { 'Content-Type': 'application/gzip' }
          });
        }
        return new Response('not found', { status: 404 });
      };
    `);

    const nodeOptions = [process.env.NODE_OPTIONS, `--require=${preloader}`].filter(Boolean).join(' ');
    const out = run(nodejs, home, {
      SUPABASE_URL: 'https://test-project.supabase.co',
      SUPABASE_SERVICE_KEY: 'sb_secret_test-only',
      BACKUP_BUCKET: 'alaya-backups',
      ALAYA_TEST_SUPABASE_MANIFEST: fixtureManifest,
      ALAYA_TEST_SUPABASE_PART: fixturePart,
      NODE_OPTIONS: nodeOptions,
    });

    expect(out.status).toBe(1);
    const line = JSON.parse(out.stdout.split('[predeploy-backup] ')[1]);
    expect(line.stage).toBe('source-validation');
    expect(line.source).toBe('account-home');
    expect(line.offsiteBackups).toMatchObject({
      configured: true,
      reachable: true,
      verifiedCandidateFound: true,
    });
    expect(line.offsiteBackups.candidates).toContainEqual(expect.objectContaining({
      source: 'supabase-storage',
      backup: folder,
      verified: true,
      integrity: 'ok',
      foreignKeys: 'ok',
      productsTotal: 1,
      liveProducts: 1,
      tableCount: 3,
      hasLiveProducts: true,
      manifestCountsMatch: true,
      manifestProductsMatch: true,
    }));

    // The active database, local fixture and simulated remote part are unchanged.
    expect(fs.existsSync(path.join(persistent, 'alaya.db'))).toBe(true);
    expect(fs.readFileSync(fixturePart)).toEqual(fixturePartBefore);
    const leftovers = fs.readdirSync(os.tmpdir()).filter((name) => name.startsWith('alaya-supabase-diagnostic-'));
    expect(leftovers).toEqual([]);

    // An object that exceeds its manifest size is stopped during streaming;
    // it must never be fully written to the temporary part file.
    const oversized = run(nodejs, home, {
      SUPABASE_URL: 'https://test-project.supabase.co',
      SUPABASE_SERVICE_KEY: 'sb_secret_test-only',
      BACKUP_BUCKET: 'alaya-backups',
      ALAYA_TEST_SUPABASE_MANIFEST: fixtureManifest,
      ALAYA_TEST_SUPABASE_PART: fixturePart,
      ALAYA_TEST_SUPABASE_OVERSIZE: '1',
      NODE_OPTIONS: nodeOptions,
    });
    expect(oversized.status).toBe(1);
    const oversizedLine = JSON.parse(oversized.stdout.split('[predeploy-backup] ')[1]);
    expect(oversizedLine.offsiteBackups).toMatchObject({
      configured: true,
      reachable: true,
      verifiedCandidateFound: false,
    });
    expect(oversizedLine.offsiteBackups.candidates).toContainEqual(expect.objectContaining({
      source: 'supabase-storage',
      verified: false,
      reason: 'part-exceeds-manifest-size-1',
    }));
    expect(fs.readFileSync(fixturePart)).toEqual(fixturePartBefore);
    const oversizedLeftovers = fs.readdirSync(os.tmpdir()).filter((name) => name.startsWith('alaya-supabase-diagnostic-'));
    expect(oversizedLeftovers).toEqual([]);
  });

  /**
   * The deploy-blocking case: the running build has a backup defect and reports
   * its own newest archive as unverified, while the archive itself is perfect.
   * If the build then demanded that same old build's verdict, the fix could
   * never ship — the site stays undeployable and nobody can repair it. Accept
   * the equivalent evidence this build host can prove by itself: the exact
   * archive the live app names, downloaded, restored, and checked.
   */
  it('proceeds on independent restore evidence when the live app cannot vouch for its own archive', () => {
    const { nodejs, home } = site(false);
    const persistent = path.join(home, 'alaya-data');
    fs.mkdirSync(persistent, { recursive: true });
    const invalid = new Database(path.join(persistent, 'alaya.db'));
    invalid.exec('CREATE TABLE unrelated_settings (key TEXT PRIMARY KEY, value TEXT)');
    invalid.close();

    const createdAt = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const folder = backupManifestFor(Date.parse(createdAt)).replace(/^db\//, '').replace(/\/manifest\.json$/, '');
    const manifestName = `db/${folder}/manifest.json`;

    // A real catalogue image plus the manifest the uploader writes.
    const source = path.join(os.tmpdir(), `live-unverified-source-${process.pid}.db`);
    const catalogue = new Database(source);
    catalogue.exec(
      'CREATE TABLE products (id TEXT PRIMARY KEY, slug TEXT);' +
      'CREATE TABLE categories (id TEXT);' +
      'CREATE TABLE brands (id TEXT);',
    );
    catalogue.prepare('INSERT INTO products VALUES (?,?)').run('1', 'only-real-product');
    catalogue.close();
    const gzipBytes = require('zlib').gzipSync(fs.readFileSync(source));
    const partName = `db/${folder}/catalogue.db.gz.part-01`;
    const fixtureManifest = path.join(os.tmpdir(), `live-unverified-manifest-${process.pid}.json`);
    const fixturePart = path.join(os.tmpdir(), `live-unverified-part-${process.pid}.gz`);
    fs.writeFileSync(fixtureManifest, JSON.stringify({
      format: 1,
      created_at: createdAt,
      products: 1,
      counts: { products: 1, categories: 0, brands: 0 },
      database_bytes: fs.statSync(source).size,
      gzip_bytes: gzipBytes.length,
      parts: [{
        name: partName,
        bytes: gzipBytes.length,
        sha256: require('crypto').createHash('sha256').update(gzipBytes).digest('hex'),
      }],
    }));
    fs.writeFileSync(fixturePart, gzipBytes);

    const preloader = path.join(os.tmpdir(), `mock-live-unverified-${process.pid}.cjs`);
    const liveManifest = manifestName;
    const liveCreatedAt = createdAt;
    fs.writeFileSync(preloader, `
      const fs = require('fs');
      global.fetch = async (input, init = {}) => {
        const url = String(input);
        if (url.includes('/api/version')) {
          return new Response(JSON.stringify({
            sha: 'd1b13596cd898be1f8d958c7504fb4018be4509d',
            builtAt: ${JSON.stringify(createdAt)},
            products: 1,
            database: { external: true, recovery: 'ok' },
            backup: {
              configured: true,
              lastRun: { at: ${JSON.stringify(liveCreatedAt)}, ok: true, manifest: ${JSON.stringify(liveManifest)} },
              // The running build's own (buggy) verdict: it cannot vouch.
              verification: {
                verified: false,
                at: ${JSON.stringify(liveCreatedAt)},
                backup: ${JSON.stringify(liveManifest)},
                createdAt: ${JSON.stringify(liveCreatedAt)},
              },
            },
          }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        const folder = ${JSON.stringify(folder)};
        if (url.includes('/storage/v1/object/list/')) {
          return new Response(JSON.stringify([{ name: folder }]), { status: 200 });
        }
        if (init.method === 'HEAD') return new Response(null, { status: 200 });
        if (url.endsWith('/manifest.json')) {
          return new Response(fs.readFileSync(process.env.ALAYA_TEST_SUPABASE_MANIFEST), {
            status: 200, headers: { 'Content-Type': 'application/json' }
          });
        }
        if (url.includes('catalogue.db.gz.part-01')) {
          return new Response(fs.readFileSync(process.env.ALAYA_TEST_SUPABASE_PART), {
            status: 200, headers: { 'Content-Type': 'application/gzip' }
          });
        }
        return new Response('not found', { status: 404 });
      };
    `);
    const nodeOptions = [process.env.NODE_OPTIONS, `--require=${preloader}`].filter(Boolean).join(' ');
    const out = run(nodejs, home, {
      SUPABASE_URL: 'https://test-project.supabase.co',
      SUPABASE_SERVICE_KEY: 'sb_secret_test-only',
      BACKUP_BUCKET: 'alaya-backups',
      ALAYA_TEST_SUPABASE_MANIFEST: fixtureManifest,
      ALAYA_TEST_SUPABASE_PART: fixturePart,
      NODE_OPTIONS: nodeOptions,
    });

    const line = JSON.parse(out.stdout.split('[predeploy-backup] ')[1]);
    expect(out.status).toBe(0);
    expect(line.ok).toBe(true);
    expect(line.mode).toBe('external-database-served-by-live-deployment');
    expect(line.liveApp.backupVerification).toMatchObject({
      verified: false,
      recordedVerified: false,
      storageProven: true,
      acceptedOnStorageEvidence: true,
    });
    expect(line.liveApp.reason).toBe('external-database-healthy-and-offsite-backup-verified-by-independent-restore');

    // It still copied and substituted nothing.
    expect(fs.readdirSync(path.join(persistent, 'predeploy'))).toEqual([]);

    for (const file of [source, fixtureManifest, fixturePart, preloader]) fs.rmSync(file, { force: true });
  });

  it('still refuses when the live catalogue is not external, even with a perfect archive', () => {
    const { root, nodejs, home } = site(false);
    site(true); // give the site an account-home file so the failing branch is reachable
    const out = runWithLiveApp(root, nodejs, home, liveBody({
      database: { external: false, recovery: 'ok' },
      backup: { ...backupEvidence(), verification: { ...backupEvidence().verification, verified: false } },
    }));
    expect(out.status).toBe(1);
    const line = JSON.parse(out.stdout.split('[predeploy-backup] ')[1]);
    expect(line.liveApp.accepted).toBe(false);
    expect(line.liveApp.reason).toBe('live-database-is-not-external');
    expect(line.liveApp.backupVerification.acceptedOnStorageEvidence).toBe(false);
  });


  /**
   * THE REGRESSION THAT SHIPPED: a replay of the real production payload from
   * build 01a265c8, where the override was reached and then threw itself away
   * because it required `candidate.verified === true` — the very flag a broken
   * running build gets wrong. Nothing here is invented: the archive is built to
   * match candidate #1's published metadata (57,636 products, in sync with the
   * live site) and every other number is the one the host reported.
   */
  it('accepts production build 01a265c8 evidence: a sound archive the old build mislabelled', () => {
    const { nodejs, home, root } = site(false);
    const persistent = path.join(home, 'alaya-data');
    fs.mkdirSync(persistent, { recursive: true });
    const invalid = new Database(path.join(persistent, 'alaya.db'));
    invalid.exec('CREATE TABLE unrelated_settings (key TEXT PRIMARY KEY, value TEXT)');
    invalid.close();

    // 57,636 live products, in sync with the live site.
    const PRODUCTS = 57636;
    /**
     * RELATIVE TO NOW, NOT FROZEN IN DECEMBER.
     *
     * These were literal timestamps ('2026-12-11T10:31:14.644Z'). The script
     * rejects an archive older than VERIFIED_BACKUP_MAX_AGE_MS (30 h), so this
     * test passed until roughly 16:31 on 2026-12-12 and then failed forever —
     * a red CI run that had nothing to do with any change, on every PR, with no
     * way to go green by fixing code. A fixture meant to prove "a sound archive
     * is accepted" must not also be asserting what day it is.
     *
     * Two hours ago: comfortably inside the window, and it stays that way.
     */
    const createdAt = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    const folder = (() => {
      // Must match SUPABASE_BACKUP_FOLDER_RE: YYYY-MM-DDTHHMMSS-<hex8>. The date
      // keeps its dashes; only the colons come out of the time.
      const iso = createdAt.replace(/\.\d{3}Z$/, '');
      return `${iso.slice(0, 10)}T${iso.slice(11).replace(/:/g, '')}-edeac61d`;
    })();
    const manifestName = `db/${folder}/manifest.json`;

    const source = path.join(root, 'prod-shape-catalogue.db');
    const catalogue = new Database(source);
    catalogue.exec(
      'CREATE TABLE products (id TEXT PRIMARY KEY, slug TEXT);' +
      'CREATE TABLE categories (id TEXT);' +
      'CREATE TABLE brands (id TEXT);',
    );
    const insert = catalogue.prepare('INSERT INTO products VALUES (?,?)');
    catalogue.transaction(() => {
      for (let i = 0; i < PRODUCTS; i += 1) insert.run(`p${i}`, `slug-${i}`);
    })();
    const counts = {
      products: Number((catalogue.prepare('SELECT COUNT(*) AS n FROM products').get() as any).n),
      categories: 0,
      brands: 0,
    };
    catalogue.close();

    const gzipBytes = require('zlib').gzipSync(fs.readFileSync(source));
    const fixtureManifest = path.join(root, 'prod-shape-manifest.json');
    const fixturePart = path.join(root, 'prod-shape-part.gz');
    // Reproduce the REAL defect: the archived bytes hold 57,636 rows (and the
    // live site serves 57,636), but the manifest's counts drift by one — which
    // is exactly what the old uploader produced and what makes the producer's
    // own `verified` flag false forever.
    fs.writeFileSync(fixtureManifest, JSON.stringify({
      format: 1,
      created_at: createdAt,
      products: PRODUCTS,
      counts: { ...counts, categories: 1 },
      database_bytes: fs.statSync(source).size,
      gzip_bytes: gzipBytes.length,
      parts: [{
        name: `db/${folder}/catalogue.db.gz.part-01`,
        bytes: gzipBytes.length,
        sha256: require('crypto').createHash('sha256').update(gzipBytes).digest('hex'),
      }],
    }));
    fs.writeFileSync(fixturePart, gzipBytes);

    const preloader = path.join(root, 'mock-prod-01a265c8.cjs');
    fs.writeFileSync(preloader, `
      const fs = require('fs');
      global.fetch = async (input, init = {}) => {
        const url = String(input);
        if (url.includes('/api/version')) {
          // Verbatim shape of the real response the failed build received.
          return new Response(JSON.stringify({
            sha: 'd1b13596cd898be1f8d958c7504fb4018be4509d',
            builtAt: '2026-12-11T08:11:52.771Z',
            products: ${PRODUCTS},
            database: { external: true, recovery: 'ok' },
            backup: {
              configured: true,
              lastRun: { at: ${JSON.stringify(createdAt)}, ok: true, manifest: ${JSON.stringify(manifestName)} },
              verification: {
                verified: false,
                recordedVerified: false,
                at: new Date(Date.parse(${JSON.stringify(createdAt)}) + 60 * 60 * 1000).toISOString(),
                backup: ${JSON.stringify(manifestName)},
                createdAt: ${JSON.stringify(createdAt)},
                latestRunMatches: true,
              },
            },
          }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        if (url.includes('/storage/v1/object/list/')) {
          return new Response(JSON.stringify([{ name: ${JSON.stringify(folder)} }]), { status: 200 });
        }
        if (init.method === 'HEAD') return new Response(null, { status: 200 });
        if (url.endsWith('/manifest.json')) {
          return new Response(fs.readFileSync(process.env.ALAYA_TEST_SUPABASE_MANIFEST), {
            status: 200, headers: { 'Content-Type': 'application/json' }
          });
        }
        if (url.includes('catalogue.db.gz.part-01')) {
          return new Response(fs.readFileSync(process.env.ALAYA_TEST_SUPABASE_PART), {
            status: 200, headers: { 'Content-Type': 'application/gzip' }
          });
        }
        return new Response('not found', { status: 404 });
      };
    `);
    const nodeOptions = [process.env.NODE_OPTIONS, `--require=${preloader}`].filter(Boolean).join(' ');
    const out = run(nodejs, home, {
      SUPABASE_URL: 'https://test-project.supabase.co',
      SUPABASE_SERVICE_KEY: 'sb_secret_test-only',
      BACKUP_BUCKET: 'alaya-backups',
      ALAYA_TEST_SUPABASE_MANIFEST: fixtureManifest,
      ALAYA_TEST_SUPABASE_PART: fixturePart,
      NODE_OPTIONS: nodeOptions,
    });

    const line = JSON.parse(out.stdout.split('[predeploy-backup] ')[1]);
    // This must be the production outcome now, not a refusal.
    expect(out.status).toBe(0);
    expect(line.ok).toBe(true);
    expect(line.liveApp.backupVerification.storageProven).toBe(true);
    expect(line.liveApp.backupVerification.acceptedOnStorageEvidence).toBe(true);
    expect(line.liveApp.reason).toBe(
      'external-database-healthy-and-offsite-backup-verified-by-independent-restore',
    );
    // Nothing was copied, substituted, moved or deleted.
    expect(fs.readdirSync(path.join(persistent, 'predeploy'))).toEqual([]);
  });

  it('refuses that same evidence when the archive is out of sync with the live catalogue', () => {
    // Same mislabelled-flag situation, but the archive holds 30,867 rows while
    // the live site serves 57,636: a sound file that would restore a stale
    // catalogue must never be blessed by the override.
    const { nodejs, home, root } = site(false);
    const persistent = path.join(home, 'alaya-data');
    fs.mkdirSync(persistent, { recursive: true });
    const invalid = new Database(path.join(persistent, 'alaya.db'));
    invalid.exec('CREATE TABLE unrelated_settings (key TEXT PRIMARY KEY, value TEXT)');
    invalid.close();

    const ARCHIVED = 3;
    const LIVE = 57636;
    // Same reason as above: a fresh archive, so the only thing this case varies
    // is the catalogue size, which is what it is actually testing.
    const createdAt = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    const folder = (() => {
      // Must match SUPABASE_BACKUP_FOLDER_RE: YYYY-MM-DDTHHMMSS-<hex8>. The date
      // keeps its dashes; only the colons come out of the time.
      const iso = createdAt.replace(/\.\d{3}Z$/, '');
      return `${iso.slice(0, 10)}T${iso.slice(11).replace(/:/g, '')}-edeac61d`;
    })();
    const manifestName = `db/${folder}/manifest.json`;

    const source = path.join(root, 'prod-stale-catalogue.db');
    const catalogue = new Database(source);
    catalogue.exec(
      'CREATE TABLE products (id TEXT PRIMARY KEY, slug TEXT);' +
      'CREATE TABLE categories (id TEXT);' +
      'CREATE TABLE brands (id TEXT);',
    );
    const insert = catalogue.prepare('INSERT INTO products VALUES (?,?)');
    for (let i = 0; i < ARCHIVED; i += 1) insert.run(`p${i}`, `slug-${i}`);
    catalogue.close();

    const gzipBytes = require('zlib').gzipSync(fs.readFileSync(source));
    const fixtureManifest = path.join(root, 'prod-stale-manifest.json');
    const fixturePart = path.join(root, 'prod-stale-part.gz');
    fs.writeFileSync(fixtureManifest, JSON.stringify({
      format: 1,
      created_at: createdAt,
      products: ARCHIVED,
      counts: { products: ARCHIVED, categories: 0, brands: 0 },
      database_bytes: fs.statSync(source).size,
      gzip_bytes: gzipBytes.length,
      parts: [{
        name: `db/${folder}/catalogue.db.gz.part-01`,
        bytes: gzipBytes.length,
        sha256: require('crypto').createHash('sha256').update(gzipBytes).digest('hex'),
      }],
    }));
    fs.writeFileSync(fixturePart, gzipBytes);

    const preloader = path.join(root, 'mock-prod-stale.cjs');
    fs.writeFileSync(preloader, `
      const fs = require('fs');
      global.fetch = async (input, init = {}) => {
        const url = String(input);
        if (url.includes('/api/version')) {
          return new Response(JSON.stringify({
            sha: 'd1b13596cd898be1f8d958c7504fb4018be4509d',
            builtAt: '2026-12-11T08:11:52.771Z',
            products: ${LIVE},
            database: { external: true, recovery: 'ok' },
            backup: {
              configured: true,
              lastRun: { at: ${JSON.stringify(createdAt)}, ok: true, manifest: ${JSON.stringify(manifestName)} },
              verification: {
                verified: false,
                at: new Date(Date.parse(${JSON.stringify(createdAt)}) + 60 * 60 * 1000).toISOString(),
                backup: ${JSON.stringify(manifestName)},
                createdAt: ${JSON.stringify(createdAt)},
              },
            },
          }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        if (url.includes('/storage/v1/object/list/')) {
          return new Response(JSON.stringify([{ name: ${JSON.stringify(folder)} }]), { status: 200 });
        }
        if (init.method === 'HEAD') return new Response(null, { status: 200 });
        if (url.endsWith('/manifest.json')) {
          return new Response(fs.readFileSync(process.env.ALAYA_TEST_SUPABASE_MANIFEST), {
            status: 200, headers: { 'Content-Type': 'application/json' }
          });
        }
        if (url.includes('catalogue.db.gz.part-01')) {
          return new Response(fs.readFileSync(process.env.ALAYA_TEST_SUPABASE_PART), {
            status: 200, headers: { 'Content-Type': 'application/gzip' }
          });
        }
        return new Response('not found', { status: 404 });
      };
    `);
    const nodeOptions = [process.env.NODE_OPTIONS, `--require=${preloader}`].filter(Boolean).join(' ');
    const out = run(nodejs, home, {
      SUPABASE_URL: 'https://test-project.supabase.co',
      SUPABASE_SERVICE_KEY: 'sb_secret_test-only',
      BACKUP_BUCKET: 'alaya-backups',
      ALAYA_TEST_SUPABASE_MANIFEST: fixtureManifest,
      ALAYA_TEST_SUPABASE_PART: fixturePart,
      NODE_OPTIONS: nodeOptions,
    });

    expect(out.status).toBe(1);
    const line = JSON.parse(out.stdout.split('[predeploy-backup] ')[1]);
    expect(line.liveApp.accepted).toBe(false);
    // The archive is internally sound, so the proof fails on the sync check.
    expect(line.liveApp.backupVerification.storageProven).toBe(false);
    expect(line.liveApp.backupVerification.acceptedOnStorageEvidence).toBe(false);
  });

  it('finds the account-home persistent database even when no database exists inside hbuilds', () => {
    const { nodejs, home } = site(false);
    const persistent = path.join(home, 'alaya-data');
    fs.mkdirSync(persistent, { recursive: true });
    const source = path.join(persistent, 'alaya.db');
    const db = new Database(source);
    db.exec('CREATE TABLE products (id TEXT PRIMARY KEY, slug TEXT); CREATE TABLE categories (id TEXT); CREATE TABLE brands (id TEXT)');
    db.prepare('INSERT INTO products VALUES (?,?)').run('1', 'persistent-home-product');
    db.close();

    const out = run(nodejs, home);
    expect(out.status).toBe(0);
    const line = JSON.parse(out.stdout.split('[predeploy-backup] ')[1]);
    expect(line.ok).toBe(true);
    expect(line.source).toBe('account-home');
    expect(line.counts.products).toBe(1);

    const copy = new Database(line.target, { readonly: true });
    expect(copy.prepare('SELECT slug FROM products').get().slug).toBe('persistent-home-product');
    expect(copy.pragma('integrity_check', { simple: true })).toBe('ok');
    copy.close();
    expect(fs.existsSync(source)).toBe(true);
  });

  it('fails closed when deployment history exists but no database can be found', () => {
    const { nodejs, home } = site(false);
    const hbuilds = path.resolve(nodejs, '..', '..');
    const history = path.join(hbuilds, 'last-source');
    fs.mkdirSync(history, { recursive: true });
    fs.writeFileSync(path.join(history, 'package.json'), '{"name":"previous-deployment"}');

    const out = run(nodejs, home);
    expect(out.status).toBe(1);
    expect(out.stdout).toMatch(/previous Hostinger deployments exist but no database was found/);
  });

  /**
   * The Hostinger build container cannot see the catalogue at all (hPanel
   * injects DATABASE_PATH at run time only), so the account-home candidate is a
   * healthy SQLite file with no `products` table. The build must not publish on
   * the strength of that file alone — but it also must not be blocked forever by
   * a path it cannot read, when the live deployment proves the real catalogue is
   * external, healthy and covered by a verified off-site backup.
   */
  function strayPersistentRoot(home: string) {
    const dir = path.join(home, 'alaya-data');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'alaya.db');
    const db = new Database(file);
    db.exec('CREATE TABLE media (id TEXT PRIMARY KEY, name TEXT)');
    db.prepare('INSERT INTO media VALUES (?,?)').run('m1', 'unrelated.sqlite');
    db.close();
    return { dir, file };
  }

  function backupManifestFor(atMs: number) {
    const iso = new Date(atMs).toISOString();
    const day = iso.slice(0, 10);
    const time = iso.slice(11, 19).replace(/:/g, '');
    return `db/${day}T${time}-a1b2c3d4/manifest.json`;
  }

  function backupEvidence(ageHours = 1) {
    const createdAtMs = Date.now() - ageHours * 60 * 60 * 1000;
    const createdAt = new Date(createdAtMs).toISOString();
    const manifest = backupManifestFor(createdAtMs);
    return {
      configured: true,
      lastRun: { at: createdAt, ok: true, manifest },
      verification: {
        verified: true,
        at: new Date(createdAtMs + 5_000).toISOString(),
        backup: manifest,
        createdAt,
      },
    };
  }

  // Mirrors GET /api/version: product count is top-level; database
  // location and recovery details are a separate object.
  const liveBody = (overrides: any = {}) => ({
    sha: '3dfca7a7b78a7c38caa41c9747632fe20ddcf1b2',
    builtAt: '2026-11-28T09:18:06.887Z',
    products: 1,
    database: { external: true, recovery: 'ok' },
    backup: backupEvidence(),
    ...overrides,
  });

  function runWithLiveApp(root: string, nodejs: string, home: string, body: any, extra: NodeJS.ProcessEnv = {}) {
    const preloader = path.join(root, `mock-live-version-${Math.random().toString(16).slice(2)}.cjs`);
    fs.writeFileSync(
      preloader,
      `global.fetch = async (input, init = {}) => {
         const url = String(input);
         if (url.includes('/api/version')) {
           return new Response(${JSON.stringify(JSON.stringify(body))}, { status: 200, headers: { 'Content-Type': 'application/json' } });
         }
         return new Response('not found', { status: 404 });
       };`,
    );
    const nodeOptions = [process.env.NODE_OPTIONS, `--require=${preloader}`].filter(Boolean).join(' ');
    return run(nodejs, home, { NODE_OPTIONS: nodeOptions, ...extra });
  }

  it('proceeds when the build cannot see the catalogue but the live app proves an external, verified one', () => {
    const { root, nodejs, home } = site(false);
    const stray = strayPersistentRoot(home);
    const strayBefore = fs.readFileSync(stray.file);

    const out = runWithLiveApp(root, nodejs, home, liveBody());
    expect(out.status).toBe(0);
    const line = JSON.parse(out.stdout.split('[predeploy-backup] ')[1]);
    expect(line.ok).toBe(true);
    expect(line.mode).toBe('external-database-served-by-live-deployment');
    expect(line.snapshot).toBe('none');
    expect(line.sourceHasProductsTable).toBe(false);
    expect(line.liveApp).toMatchObject({
      consulted: true,
      reachable: true,
      accepted: true,
      database: { external: true, recovery: 'ok', products: 1 },
      backupVerification: { verified: true },
    });
    // Nothing was copied, nothing was substituted, nothing was touched: the
    // snapshot directory may exist (created before the source is read) but it
    // must stay empty.
    expect(fs.readdirSync(path.join(home, 'alaya-data', 'predeploy'))).toEqual([]);
    expect(fs.readFileSync(stray.file).equals(strayBefore)).toBe(true);
  });

  function runWithForbiddenFirst(root: string, nodejs: string, home: string, body: any, retryStatus = 200) {
    const preloader = path.join(root, 'mock-forbidden-version.cjs');
    const requests = path.join(root, 'requests.jsonl');
    fs.writeFileSync(preloader, `
      const fs = require('fs');
      let calls = 0;
      global.fetch = async (input, init = {}) => {
        calls++;
        fs.appendFileSync(${JSON.stringify(requests)}, JSON.stringify({ url: String(input), headers: init.headers, redirect: init.redirect }) + '\\n');
        if (calls === 1) return new Response('forbidden', { status: 403 });
        return new Response(${JSON.stringify(JSON.stringify(body))}, { status: ${retryStatus}, headers: { 'Content-Type': 'application/json' } });
      };
    `);
    const nodeOptions = [process.env.NODE_OPTIONS, `--require=${preloader}`].filter(Boolean).join(' ');
    const out = run(nodejs, home, { NODE_OPTIONS: nodeOptions });
    const calls = fs.readFileSync(requests, 'utf8').trim().split('\n').map(line => JSON.parse(line));
    return { out, calls };
  }

  it('retries a 403 using browser headers and still requires valid live evidence', () => {
    const { root, nodejs, home } = site(false);
    const stray = strayPersistentRoot(home);
    const before = fs.readFileSync(stray.file);
    const { out, calls } = runWithForbiddenFirst(root, nodejs, home, liveBody());
    expect(out.status).toBe(0);
    expect(calls).toHaveLength(2);
    expect(calls[0].headers).toEqual({ accept: 'application/json' });
    expect(calls[1].headers['user-agent']).toMatch(/^Mozilla\/5\.0/);
    expect(calls[1].url).toBe(calls[0].url);
    expect(calls.every(call => call.redirect === 'error')).toBe(true);
    const line = JSON.parse(out.stdout.split('[predeploy-backup] ')[1]);
    expect(line.liveApp).toMatchObject({ accepted: true, browserRetry: true });
    expect(fs.readFileSync(stray.file).equals(before)).toBe(true);
  });

  it('does not bypass validation if the browser-header retry reports an unsafe catalogue', () => {
    const { root, nodejs, home } = site(false);
    strayPersistentRoot(home);
    const { out, calls } = runWithForbiddenFirst(root, nodejs, home, liveBody({ database: { external: false, recovery: 'ok' } }));
    expect(calls).toHaveLength(2);
    expect(out.status).toBe(1);
    const line = JSON.parse(out.stdout.split('[predeploy-backup] ')[1]);
    expect(line.liveApp).toMatchObject({ accepted: false, browserRetry: true, reason: 'live-database-is-not-external' });
  });

  it('fails closed when the browser-header retry is also forbidden', () => {
    const { root, nodejs, home } = site(false);
    strayPersistentRoot(home);
    const { out, calls } = runWithForbiddenFirst(root, nodejs, home, liveBody(), 403);
    expect(calls).toHaveLength(2);
    expect(out.status).toBe(1);
    const line = JSON.parse(out.stdout.split('[predeploy-backup] ')[1]);
    expect(line.liveApp).toMatchObject({ accepted: false, browserRetry: true, reason: 'http-403' });
    // The actionable blocker is the refused endpoint, not the build-time DB path.
    expect(line.hint).toContain('ALAYA_VERIFY_URL');
    expect(line.hint).toContain('will not fix a 403');
    expect(line.liveAppHint).toContain('will not fix a 403');
  });

  // A hosting edge can refuse one hostname for this build's egress while the
  // site's canonical sibling serves the same deployment. Probing the sibling is
  // allowed only because the accepted body must still satisfy every condition.
  function runApexForbidden(root: string, nodejs: string, home: string, body: any, wwwStatus = 200) {
    const preloader = path.join(root, 'mock-apex-forbidden.cjs');
    const requests = path.join(root, 'requests.jsonl');
    fs.writeFileSync(preloader, `
      const fs = require('fs');
      global.fetch = async (input, init = {}) => {
        const url = String(input);
        fs.appendFileSync(${JSON.stringify(requests)}, JSON.stringify({ url, headers: init.headers, redirect: init.redirect }) + '\\n');
        if (new URL(url).hostname === 'www.alayainsider.com') {
          return new Response(${JSON.stringify(JSON.stringify(body))}, { status: ${wwwStatus}, headers: { 'Content-Type': 'application/json' } });
        }
        return new Response('forbidden', { status: 403 });
      };
    `);
    const nodeOptions = [process.env.NODE_OPTIONS, `--require=${preloader}`].filter(Boolean).join(' ');
    const out = run(nodejs, home, {
      NODE_OPTIONS: nodeOptions,
      ALAYA_VERIFY_URL: 'https://alayainsider.com/api/version',
    });
    const calls = fs.existsSync(requests)
      ? fs.readFileSync(requests, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line))
      : [];
    return { out, calls };
  }

  it('falls back to the same site alternate hostname when the edge refuses the apex', () => {
    const { root, nodejs, home } = site(false);
    const stray = strayPersistentRoot(home);
    const before = fs.readFileSync(stray.file);
    const { out, calls } = runApexForbidden(root, nodejs, home, liveBody());
    expect(out.status).toBe(0);
    // apex plain, apex with browser UA, then the canonical sibling.
    expect(calls.map(call => new URL(call.url).hostname)).toEqual([
      'alayainsider.com',
      'alayainsider.com',
      'www.alayainsider.com',
    ]);
    expect(calls.every(call => call.redirect === 'error')).toBe(true);
    // No cookies or credentials ever leave the build host.
    expect(calls.every(call => !call.headers.cookie && !call.headers.authorization)).toBe(true);
    const line = JSON.parse(out.stdout.split('[predeploy-backup] ')[1]);
    expect(line.liveApp).toMatchObject({ accepted: true, browserRetry: true, probedEndpoint: 'https://www.alayainsider.com/api/version' });
    expect(fs.readFileSync(stray.file).equals(before)).toBe(true);
  });

  it('still fails closed when the alternate hostname serves an unsafe catalogue', () => {
    const { root, nodejs, home } = site(false);
    strayPersistentRoot(home);
    const { out, calls } = runApexForbidden(root, nodejs, home, liveBody({ database: { external: false, recovery: 'ok' } }));
    expect(calls).toHaveLength(3);
    expect(out.status).toBe(1);
    const line = JSON.parse(out.stdout.split('[predeploy-backup] ')[1]);
    // Reachable but refused: the sibling does not widen acceptance.
    expect(line.liveApp).toMatchObject({ accepted: false, reason: 'live-database-is-not-external' });
  });

  it('fails closed when the alternate hostname is refused too, without looping', () => {
    const { root, nodejs, home } = site(false);
    strayPersistentRoot(home);
    const { out, calls } = runApexForbidden(root, nodejs, home, liveBody(), 403);
    expect(calls).toHaveLength(3);
    expect(out.status).toBe(1);
    const line = JSON.parse(out.stdout.split('[predeploy-backup] ')[1]);
    expect(line.liveApp).toMatchObject({ accepted: false, reason: 'http-403' });
    expect(line.hint).toContain('ALAYA_VERIFY_URL');
  });

  it('never downgrades to http or leaves the site when choosing an alternate', () => {
    const { root, nodejs, home } = site(false);
    strayPersistentRoot(home);
    // Plain http has no trustworthy canonical sibling, so no third probe runs.
    const { out, calls } = runWithForbiddenFirst(root, nodejs, home, liveBody(), 403);
    expect(calls).toHaveLength(2);
    expect(out.status).toBe(1);
    expect(calls.every(call => call.url.startsWith('http://'))).toBe(true);
  });

  it('still fails closed when the live deployment has no verified off-site backup', () => {
    const { root, nodejs, home } = site(false);
    strayPersistentRoot(home);

    const backup = backupEvidence();
    backup.verification.verified = false;
    backup.verification.at = null;
    const out = runWithLiveApp(root, nodejs, home, liveBody({ backup }));
    expect(out.status).toBe(1);
    const line = JSON.parse(out.stdout.split('[predeploy-backup] ')[1]);
    expect(line.ok).toBe(false);
    expect(line.stage).toBe('source-validation');
    expect(line.liveApp.reason).toBe('offsite-backup-not-verified');
  });

  it('rejects a previously verified backup that is outside the freshness window', () => {
    const { root, nodejs, home } = site(false);
    strayPersistentRoot(home);

    const out = runWithLiveApp(root, nodejs, home, liveBody({ backup: backupEvidence(40) }));
    expect(out.status).toBe(1);
    const line = JSON.parse(out.stdout.split('[predeploy-backup] ')[1]);
    expect(line.liveApp.accepted).toBe(false);
    expect(line.liveApp.reason).toBe('offsite-backup-is-stale');
  });

  it('does not reuse an older verified result after a newer successful upload', () => {
    const { root, nodejs, home } = site(false);
    strayPersistentRoot(home);

    const backup = backupEvidence(1);
    const newerAt = Date.now() - 30 * 60 * 1000;
    backup.lastRun = {
      at: new Date(newerAt).toISOString(),
      ok: true,
      manifest: backupManifestFor(newerAt),
    };
    const out = runWithLiveApp(root, nodejs, home, liveBody({ backup }));
    expect(out.status).toBe(1);
    const line = JSON.parse(out.stdout.split('[predeploy-backup] ')[1]);
    expect(line.liveApp.accepted).toBe(false);
    expect(line.liveApp.reason).toBe('latest-backup-not-verified');
  });

  it('fails closed when the live deployment reports an in-deploy or empty catalogue', () => {
    const { root, nodejs, home } = site(false);
    strayPersistentRoot(home);

    const internal = runWithLiveApp(root, nodejs, home, liveBody({
      database: { external: false, recovery: 'in-place', counts: { products: 1 } },
    }));
    expect(internal.status).toBe(1);
    expect(JSON.parse(internal.stdout.split('[predeploy-backup] ')[1]).liveApp.reason).toBe('live-database-is-not-external');

    const empty = runWithLiveApp(root, nodejs, home, liveBody({
      products: 0,
      database: { external: true, recovery: 'ok' },
    }));
    expect(empty.status).toBe(1);
    expect(JSON.parse(empty.stdout.split('[predeploy-backup] ')[1]).liveApp.reason).toBe('live-catalogue-has-no-products');
  });

  it('honours strict mode: live evidence is never consulted when ALAYA_PREDEPLOY_STRICT=1', () => {
    const { root, nodejs, home } = site(false);
    strayPersistentRoot(home);

    const out = runWithLiveApp(root, nodejs, home, liveBody(), { ALAYA_PREDEPLOY_STRICT: '1' });
    expect(out.status).toBe(1);
    const line = JSON.parse(out.stdout.split('[predeploy-backup] ')[1]);
    expect(line.liveApp).toMatchObject({ consulted: false, accepted: false, reason: 'strict-mode-requested' });
  });

  it('is a no-op on a machine that is not a Hostinger deployment', () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-home-'));
    const out = run(process.cwd(), home);
    expect(out.status).toBe(0);
    expect(out.stdout).toMatch(/not a Hostinger deployment/);
    expect(fs.existsSync(path.join(home, 'alaya-data'))).toBe(false);
  });

  function folderNameFor(atMs: number, suffix = 'be1924e9') {
    const iso = new Date(atMs).toISOString().replace(/\.\d{3}Z$/, '');
    return `${iso.slice(0, 10)}T${iso.slice(11).replace(/:/g, '')}-${suffix}`;
  }

  function buildSyntheticArchive(
    root: string,
    tag: string,
    folder: string,
    createdAt: string,
    counts: { products: number; categories: number; brands: number },
    tamperSha = false,
  ) {
    const source = path.join(root, `archive-${tag}.db`);
    const db = new Database(source);
    db.exec(
      'CREATE TABLE products (id TEXT PRIMARY KEY, slug TEXT, deleted_at TEXT);' +
      'CREATE TABLE categories (id TEXT PRIMARY KEY);' +
      'CREATE TABLE brands (id TEXT PRIMARY KEY);',
    );
    const insP = db.prepare('INSERT INTO products VALUES (?, ?, NULL)');
    const insC = db.prepare('INSERT INTO categories VALUES (?)');
    const insB = db.prepare('INSERT INTO brands VALUES (?)');
    db.transaction(() => {
      for (let i = 0; i < counts.products; i += 1) insP.run(`p${i}`, `slug-${i}`);
      for (let i = 0; i < counts.categories; i += 1) insC.run(`c${i}`);
      for (let i = 0; i < counts.brands; i += 1) insB.run(`b${i}`);
    })();
    db.close();

    const gzipBytes = require('zlib').gzipSync(fs.readFileSync(source));
    const realSha = require('crypto').createHash('sha256').update(gzipBytes).digest('hex');
    const sha = tamperSha ? `${realSha.slice(0, -1)}${realSha.endsWith('0') ? '1' : '0'}` : realSha;
    const manifestObj = {
      format: 1,
      created_at: createdAt,
      products: counts.products,
      counts,
      database_bytes: fs.statSync(source).size,
      gzip_bytes: gzipBytes.length,
      parts: [
        {
          name: `db/${folder}/catalogue.db.gz.part-01`,
          bytes: gzipBytes.length,
          sha256: sha,
        },
      ],
    };
    return {
      manifestJson: JSON.stringify(manifestObj),
      partBase64: gzipBytes.toString('base64'),
    };
  }

  function runDeadlockScenario(opts: {
    liveCounts?: { products: number; categories: number; brands: number };
    archiveCounts?: { products: number; categories: number; brands: number };
    manifestMissingFolders?: number;
    archiveAgeHours?: number;
    tamperNewestManifestArchive?: boolean;
    includeOlderValidBackup?: boolean;
    verificationBackupFolder?: string | null;
    lastRunOk?: boolean;
    lastRunManifest?: string | null;
  } = {}) {
    const {
      liveCounts = { products: 57, categories: 5, brands: 8 },
      archiveCounts = liveCounts,
      manifestMissingFolders = 5,
      archiveAgeHours = 48,
      tamperNewestManifestArchive = false,
      includeOlderValidBackup = false,
      verificationBackupFolder = null,
      lastRunOk = false,
      lastRunManifest = null,
    } = opts;

    const { nodejs, home, root } = site(true);
    const persistent = path.join(home, 'alaya-data');
    fs.mkdirSync(persistent, { recursive: true });
    const accountDbPath = path.join(persistent, 'alaya.db');
    const accountDb = new Database(accountDbPath);
    accountDb.exec('CREATE TABLE unrelated_settings (key TEXT PRIMARY KEY, value TEXT)');
    accountDb.close();
    const accountDbBefore = fs.readFileSync(accountDbPath);
    const hbuildsDbBefore = fs.readFileSync(path.join(nodejs, 'data', 'alaya.db'));

    const now = Date.now();
    const listEntries: { name: string }[] = [];
    for (let i = 1; i <= manifestMissingFolders; i += 1) {
      listEntries.push({
        name: folderNameFor(now - i * 60 * 1000, i.toString(16).padStart(8, '0')),
      });
    }

    const effectiveAgeHours = Math.max(archiveAgeHours, Math.ceil((manifestMissingFolders + 60) / 60));
    const newestManifestAt = now - effectiveAgeHours * 3600 * 1000;
    const newestManifestIso = new Date(newestManifestAt).toISOString();
    const newestFolder = folderNameFor(newestManifestAt, 'be1924e9');
    listEntries.push({ name: newestFolder });

    const archives: Record<string, { manifestJson: string; partBase64: string }> = {
      [newestFolder]: buildSyntheticArchive(
        root,
        'newest',
        newestFolder,
        newestManifestIso,
        archiveCounts,
        tamperNewestManifestArchive,
      ),
    };

    if (includeOlderValidBackup) {
      const olderAt = now - (archiveAgeHours + 24) * 3600 * 1000;
      const olderFolder = folderNameFor(olderAt, 'edeac61d');
      listEntries.push({ name: olderFolder });
      archives[olderFolder] = buildSyntheticArchive(
        root,
        'older',
        olderFolder,
        new Date(olderAt).toISOString(),
        liveCounts,
        false,
      );
    }

    const versionBody = {
      sha: '561bced03ba342660de8ef2c821d2ea9f38622fb',
      builtAt: '2026-12-12T17:14:16.794Z',
      products: liveCounts.products,
      database: {
        external: true,
        recovery: 'ok',
        counts: liveCounts,
      },
      backup: {
        configured: true,
        lastRun: {
          at: new Date(now - 10 * 60 * 1000).toISOString(),
          ok: lastRunOk,
          ...(lastRunOk && lastRunManifest ? { manifest: lastRunManifest } : { reason: 'snapshot upload failed: 413 EntityTooLarge' }),
        },
        verification: {
          verified: false,
          at: new Date(now - 10 * 60 * 1000).toISOString(),
          backup: verificationBackupFolder ? `db/${verificationBackupFolder}/manifest.json` : null,
        },
      },
    };

    const fixturePath = path.join(root, 'deadlock-fixture.json');
    fs.writeFileSync(fixturePath, JSON.stringify({ listEntries, archives, versionBody }));

    const listRequestsPath = path.join(root, 'list-requests.jsonl');
    const preloader = path.join(root, 'mock-deadlock.cjs');
    fs.writeFileSync(
      preloader,
      `
      const fs = require('fs');
      const fixture = JSON.parse(fs.readFileSync(${JSON.stringify(fixturePath)}, 'utf8'));
      global.fetch = async (input, init = {}) => {
        const url = String(input);
        if (url.includes('/api/version')) {
          return new Response(JSON.stringify(fixture.versionBody), {
            status: 200, headers: { 'Content-Type': 'application/json' },
          });
        }
        if (url.includes('/storage/v1/object/list/')) {
          const reqBody = JSON.parse(String(init.body || '{}'));
          const limit = Number(reqBody.limit || fixture.listEntries.length);
          const offset = Number(reqBody.offset || 0);
          fs.appendFileSync(${JSON.stringify(listRequestsPath)}, JSON.stringify({ limit, offset }) + '\\n');
          return new Response(JSON.stringify(fixture.listEntries.slice(offset, offset + limit)), {
            status: 200, headers: { 'Content-Type': 'application/json' },
          });
        }
        const m = /\\/db\\/([^/]+)\\/(manifest\\.json|catalogue\\.db\\.gz\\.part-01)$/.exec(url);
        if (m) {
          const entry = fixture.archives[m[1]];
          if (!entry) return new Response('not found', { status: 404 });
          if (init.method === 'HEAD') return new Response(null, { status: 200 });
          if (m[2] === 'manifest.json') {
            return new Response(entry.manifestJson, { status: 200, headers: { 'Content-Type': 'application/json' } });
          }
          return new Response(Buffer.from(entry.partBase64, 'base64'), {
            status: 200, headers: { 'Content-Type': 'application/gzip' },
          });
        }
        return new Response('not found', { status: 404 });
      };
      `,
    );

    const nodeOptions = [process.env.NODE_OPTIONS, `--require=${preloader}`].filter(Boolean).join(' ');
    const out = run(nodejs, home, {
      SUPABASE_URL: 'https://test-project.supabase.co',
      SUPABASE_SERVICE_KEY: 'sb_secret_test-only',
      BACKUP_BUCKET: 'alaya-backups',
      NODE_OPTIONS: nodeOptions,
    });
    const parsed = JSON.parse(out.stdout.split('[predeploy-backup] ')[1]);
    const listRequests = fs.existsSync(listRequestsPath)
      ? fs.readFileSync(listRequestsPath, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l))
      : [];
    return {
      out,
      parsed,
      listRequests,
      persistent,
      accountDbPath,
      accountDbBefore,
      hbuildsDbPath: path.join(nodejs, 'data', 'alaya.db'),
      hbuildsDbBefore,
      newestFolder,
    };
  }

  it('unblocks the Task 1 deadlock when newer uploads fail 413 and the newest manifest-bearing archive proves exact live count parity', () => {
    const res = runDeadlockScenario();
    expect(res.out.status).toBe(0);
    expect(res.parsed.ok).toBe(true);
    expect(res.parsed.mode).toBe('external-database-served-by-live-deployment');
    expect(res.parsed.snapshot).toBe('none');
    expect(res.parsed.sourceHasProductsTable).toBe(false);
    expect(res.parsed.liveApp).toMatchObject({
      consulted: true,
      reachable: true,
      accepted: true,
      reason: 'external-database-healthy-and-stale-offsite-backup-verified-with-exact-live-count-parity',
      backupVerification: {
        backup: `db/${res.newestFolder}/manifest.json`,
        storageProven: true,
        acceptedOnStorageEvidence: true,
        staleWaived: true,
      },
    });
    expect(typeof res.parsed.liveApp.backupVerification.archiveAgeHours).toBe('number');
    expect(res.parsed.liveApp.backupVerification.archiveAgeHours).toBeGreaterThanOrEqual(47);
    expect(fs.readdirSync(path.join(res.persistent, 'predeploy'))).toEqual([]);
    expect(fs.readFileSync(res.accountDbPath).equals(res.accountDbBefore)).toBe(true);
    expect(fs.readFileSync(res.hbuildsDbPath).equals(res.hbuildsDbBefore)).toBe(true);
  });

  it('refuses stale-waiver fallback when archive products, categories, or brands diverge from live counts', () => {
    const res = runDeadlockScenario({
      liveCounts: { products: 57, categories: 6, brands: 8 },
      archiveCounts: { products: 57, categories: 5, brands: 8 },
    });
    expect(res.out.status).toBe(1);
    expect(res.parsed.ok).toBe(false);
    expect(res.parsed.liveApp.accepted).toBe(false);
    expect(res.parsed.liveApp.backupVerification.storageProven).toBe(false);
    expect(res.parsed.liveApp.backupVerification.staleWaived).toBe(false);
  });

  it('fails closed when the newest manifest-bearing archive fails SHA/integrity even if an older valid backup exists', () => {
    const res = runDeadlockScenario({
      tamperNewestManifestArchive: true,
      includeOlderValidBackup: true,
    });
    expect(res.out.status).toBe(1);
    expect(res.parsed.ok).toBe(false);
    expect(res.parsed.liveApp.accepted).toBe(false);
    expect(res.parsed.liveApp.backupVerification.storageProven).toBe(false);
    expect(res.parsed.offsiteBackups.verifiedCandidateFound).toBe(false);
    expect(res.parsed.offsiteBackups.newestManifestCandidate).toMatchObject({
      backup: res.newestFolder,
      verified: false,
    });
  });

  it('preserves exact-archive matching when live verification names archive A while newest manifest-bearing verified archive is B', () => {
    const res = runDeadlockScenario({
      verificationBackupFolder: '2026-12-10T010101-aaaaaaaa',
    });
    expect(res.out.status).toBe(1);
    expect(res.parsed.ok).toBe(false);
    expect(res.parsed.liveApp.accepted).toBe(false);
    expect(res.parsed.liveApp.backupVerification.storageProven).toBe(false);
    expect(res.parsed.liveApp.backupVerification.staleWaived).toBe(false);
    expect(res.parsed.liveApp.backupVerification.storageInspectionMatched).toBe(false);
  });

  it('refuses stale-waiver fallback if live lastRun succeeded with a newer manifest that is not the inspected archive', () => {
    const res = runDeadlockScenario({
      lastRunOk: true,
      lastRunManifest: 'db/2026-12-19T000000-deadbeef/manifest.json',
    });
    expect(res.out.status).toBe(1);
    expect(res.parsed.ok).toBe(false);
    expect(res.parsed.liveApp.accepted).toBe(false);
    expect(res.parsed.liveApp.backupVerification.storageProven).toBe(false);
  });

  it('paginates newest-first beyond 250 manifest-missing folders to find and verify the newest manifest-bearing archive', () => {
    const res = runDeadlockScenario({
      manifestMissingFolders: 320,
      includeOlderValidBackup: true,
    });
    expect(res.listRequests).toEqual([
      { limit: 200, offset: 0 },
      { limit: 200, offset: 200 },
    ]);
    expect(res.out.status).toBe(0);
    expect(res.parsed.ok).toBe(true);
    expect(res.parsed.offsiteBackups.pagesListed).toBe(2);
    expect(res.parsed.offsiteBackups.manifestScanCap).toBe(2000);
    expect(res.parsed.offsiteBackups.newestManifestCandidate).toMatchObject({
      backup: res.newestFolder,
      verified: true,
    });
    expect(res.parsed.liveApp).toMatchObject({
      accepted: true,
      reason: 'external-database-healthy-and-stale-offsite-backup-verified-with-exact-live-count-parity',
      backupVerification: {
        backup: `db/${res.newestFolder}/manifest.json`,
        storageProven: true,
        staleWaived: true,
      },
    });
    expect(fs.readdirSync(path.join(res.persistent, 'predeploy'))).toEqual([]);
  });

  it('stops on page 2 and fails closed when the newest manifest-bearing archive beyond 250 folders is corrupt', () => {
    const res = runDeadlockScenario({
      manifestMissingFolders: 320,
      tamperNewestManifestArchive: true,
      includeOlderValidBackup: true,
    });
    expect(res.listRequests).toEqual([
      { limit: 200, offset: 0 },
      { limit: 200, offset: 200 },
    ]);
    expect(res.out.status).toBe(1);
    expect(res.parsed.ok).toBe(false);
    expect(res.parsed.offsiteBackups.verifiedCandidateFound).toBe(false);
    expect(res.parsed.offsiteBackups.newestManifestCandidate).toMatchObject({
      backup: res.newestFolder,
      verified: false,
    });
    expect(res.parsed.liveApp.accepted).toBe(false);
    expect(res.parsed.liveApp.backupVerification.storageProven).toBe(false);
  });
});
