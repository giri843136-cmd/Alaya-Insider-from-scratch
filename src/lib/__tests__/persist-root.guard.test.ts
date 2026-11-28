/**
 * GUARD — the application must be able to protect its own database without the
 * owner configuring anything by hand.
 *
 * Owner requirement (2026-11-27, restated): "I will not create directories
 * through File Manager, manually create .env.local, or manually configure
 * database files." So the app has to answer, for itself and with evidence:
 * *which directory on this machine survives a deployment?*
 *
 * The hard part is Hostinger's layout. From
 * `~/domains/{domain}/hbuilds/current/nodejs`, the old "sibling of the
 * deployment" idea (`../alaya-data`) resolves to
 * `hbuilds/versions/{id}/alaya-data` — still inside the tree a deploy deletes.
 * So the sibling candidate is only correct on an ordinary host, and the account
 * home is only correct inside `hbuilds`.
 *
 * What these tests pin:
 *   1. ordinary host  → the sibling, exactly as before (no behaviour change)
 *   2. hbuilds layout → the sibling is REJECTED by reason, the home is chosen
 *   3. an explicit ALAYA_DATA_DIR wins; a refused candidate never stops the search
 *   4. nothing writable → "none" with reasons, never a guessed path
 *   5. DATABASE_PATH pointing INSIDE the deployment is carried across to the
 *      persistent root (and reported), not silently obeyed into the void
 *   6. bootstrap creates snapshots/ + the marker ONCE, and never as a side
 *      effect of merely listing
 *   7. SNAPSHOT_DIR still wins over the bootstrap; without a marker the owner's
 *      original rule holds — unset means disabled
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

function tmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-persist-'));
}

/** A Hostinger-shaped tree: <root>/domains/site/hbuilds/<current|versions/x>/nodejs */
function hbuildsSite(root: string) {
  const nodejs = path.join(root, 'domains', 'alayainsider.com', 'hbuilds', 'current', 'nodejs');
  fs.mkdirSync(path.join(nodejs, 'data'), { recursive: true });
  return nodejs;
}

function ordinarySite(root: string) {
  const site = path.join(root, 'public_html');
  fs.mkdirSync(path.join(site, 'data'), { recursive: true });
  return site;
}

describe('persist-root', () => {
  const dirs: string[] = [];
  const mk = () => {
    const d = tmp();
    dirs.push(d);
    return d;
  };
  afterAll(() => {
    for (const d of dirs) {
      try {
        fs.rmSync(d, { recursive: true, force: true });
      } catch {
        /* gone */
      }
    }
  });

  it('1: an ordinary host keeps the sibling directory it already used', () => {
    const root = mk();
    const site = ordinarySite(root);
    jest.resetModules();
    const { resolvePersistRoot } = require('@/lib/persist-root');

    const resolved = resolvePersistRoot({ cwd: site, env: {}, home: path.join(root, 'home') });
    expect(resolved.source).toBe('sibling');
    expect(resolved.dir).toBe(path.join(root, 'alaya-data'));
  });

  it('2: on the hbuilds layout the sibling is REFUSED and the home is chosen', () => {
    const root = mk();
    const nodejs = hbuildsSite(root);
    const home = path.join(root, 'home');
    jest.resetModules();
    const { resolvePersistRoot, insideDeploymentTree } = require('@/lib/persist-root');

    // The legacy sibling really is inside the tree a deploy deletes.
    const sibling = path.resolve(nodejs, '..', 'alaya-data');
    expect(insideDeploymentTree(sibling)).toBe(true);

    const resolved = resolvePersistRoot({ cwd: nodejs, env: {}, home });
    expect(resolved.source).toBe('home');
    expect(resolved.dir).toBe(path.join(home, 'alaya-data'));
    expect(insideDeploymentTree(resolved.dir)).toBe(false);
  });

  it('3: an explicit ALAYA_DATA_DIR wins, and a refused candidate does not stop the search', () => {
    const root = mk();
    const nodejs = hbuildsSite(root);
    const chosen = path.join(root, 'chosen');
    jest.resetModules();
    const { resolvePersistRoot } = require('@/lib/persist-root');

    const viaEnv = resolvePersistRoot({ cwd: nodejs, env: { ALAYA_DATA_DIR: chosen }, home: path.join(root, 'home') });
    expect(viaEnv.source).toBe('env');
    expect(viaEnv.dir).toBe(chosen);

    // An ALAYA_DATA_DIR inside the deployment is refused, and the home is used.
    const insideDeploy = resolvePersistRoot({
      cwd: nodejs,
      env: { ALAYA_DATA_DIR: path.join(nodejs, 'nested') },
      home: path.join(root, 'home'),
    });
    expect(insideDeploy.source).toBe('home');
    expect(insideDeploy.reasons.join(' | ')).toMatch(/inside the application directory/);
  });

  it('4: when nothing is writable the answer is "none" with reasons — never a path', () => {
    const root = mk();
    const nodejs = hbuildsSite(root);
    jest.resetModules();
    const { resolvePersistRoot } = require('@/lib/persist-root');

    const resolved = resolvePersistRoot({
      cwd: nodejs,
      env: {},
      home: path.join(root, 'home'),
      canWrite: () => false,
    });
    expect(resolved.dir).toBeNull();
    expect(resolved.source).toBe('none');
    expect(resolved.reasons.length).toBeGreaterThan(0);
    expect(resolved.reasons.join(' ')).toMatch(/not writable/);
  });

  it('5: a DATABASE_PATH inside the deployment is CARRIED to the persistent root, not obeyed', () => {
    const root = mk();
    const nodejs = hbuildsSite(root);
    const persist = path.join(root, 'persist');
    const localDb = path.join(nodejs, 'data', 'alaya.db');
    const Database = require('better-sqlite3');
    const seed = new Database(localDb);
    seed.exec("CREATE TABLE products (id TEXT PRIMARY KEY, slug TEXT); INSERT INTO products VALUES ('1','THE-REAL-CATALOGUE')");
    seed.close();

    const env = { ...process.env };
    const cwd = process.cwd();
    try {
      process.env.DATABASE_PATH = localDb; // exactly today's production shape
      process.env.ALAYA_DATA_DIR = persist;
      jest.resetModules();
      const { resolveDbLocation, resetDbLocationCache } = require('@/lib/db-path');
      resetDbLocationCache();

      const loc = resolveDbLocation(nodejs);
      expect(loc.source).toBe('external');
      expect(loc.external).toBe(true);
      expect(loc.migrated).toBe(true);
      expect(loc.path).toBe(path.join(persist, 'alaya.db'));
      const adopted = new Database(loc.path, { readonly: true });
      expect(adopted.prepare('SELECT slug FROM products').get().slug).toBe('THE-REAL-CATALOGUE');
      adopted.close();
      // The original is left exactly where it was: nothing is deleted.
      expect(fs.statSync(localDb).size).toBeGreaterThan(0);
      expect(loc.recovery).toBe('ok');

      // Second boot: the persistent copy is authoritative even if a deploy
      // recreated the in-deploy file with stale content.
      fs.writeFileSync(localDb, 'stale-from-the-archive');
      resetDbLocationCache();
      const again = resolveDbLocation(nodejs);
      expect(again.path).toBe(path.join(persist, 'alaya.db'));
      expect(again.migrated).toBe(false);
      const still = new Database(again.path, { readonly: true });
      expect(still.prepare('SELECT slug FROM products').get().slug).toBe('THE-REAL-CATALOGUE');
      still.close();
    } finally {
      process.env = env;
      process.chdir(cwd);
    }
  });

  it('rejects DATABASE_PATH anywhere under hbuilds, even when it points outside the current release', () => {
    const root = mk();
    const nodejs = hbuildsSite(root);
    const hbuilds = path.join(root, 'domains', 'alayainsider.com', 'hbuilds');
    const oldDbPath = path.join(hbuilds, 'versions', 'old-release', 'nodejs', 'data', 'alaya.db');
    const currentDbPath = path.join(nodejs, 'data', 'alaya.db');
    const persist = path.join(root, 'persist');
    const Database = require('better-sqlite3');

    fs.mkdirSync(path.dirname(oldDbPath), { recursive: true });
    const oldDb = new Database(oldDbPath);
    oldDb.exec("CREATE TABLE products (id TEXT PRIMARY KEY, slug TEXT); INSERT INTO products VALUES ('1','old-release-catalogue')");
    oldDb.close();

    // Make the current live release newer so it is the recovery source if the
    // explicit env path is correctly rejected as deployment-owned.
    const currentDb = new Database(currentDbPath);
    currentDb.exec("CREATE TABLE products (id TEXT PRIMARY KEY, slug TEXT); INSERT INTO products VALUES ('1','current-live-catalogue')");
    currentDb.close();

    const previousEnv = { ...process.env };
    try {
      process.env.DATABASE_PATH = oldDbPath; // outside cwd, but still under hbuilds
      process.env.ALAYA_DATA_DIR = persist;
      jest.resetModules();
      const { resolveDbLocation, resetDbLocationCache } = require('@/lib/db-path');
      resetDbLocationCache();

      const loc = resolveDbLocation(nodejs);
      expect(loc.source).toBe('external');
      expect(loc.external).toBe(true);
      expect(loc.path).toBe(path.join(persist, 'alaya.db'));
      expect(loc.migrated).toBe(true);

      const adopted = new Database(loc.path, { readonly: true });
      expect(adopted.prepare('SELECT slug FROM products').get().slug).toBe('current-live-catalogue');
      adopted.close();

      // Neither release database is changed or removed by the redirect.
      expect(fs.existsSync(oldDbPath)).toBe(true);
      expect(fs.existsSync(currentDbPath)).toBe(true);
    } finally {
      process.env = previousEnv;
      jest.resetModules();
    }
  });

  it('6: bootstrap creates snapshots/ + the marker once, and listing creates nothing', () => {
    const root = mk();
    const nodejs = hbuildsSite(root);
    const persist = path.join(root, 'persist');
    jest.resetModules();
    const { ensureBootstrap, snapshotDirFromPersistRoot } = require('@/lib/persist-root');

    // Listing first: no marker, no directory created as a side effect.
    const before = snapshotDirFromPersistRoot({ cwd: nodejs, env: { ALAYA_DATA_DIR: persist } });
    expect(before.dir).toBeNull();
    expect(fs.existsSync(persist)).toBe(false);

    const first = ensureBootstrap(persist, { cwd: nodejs, source: 'env' });
    expect(first.ok).toBe(true);
    expect(fs.existsSync(path.join(persist, 'snapshots'))).toBe(true);
    expect(fs.existsSync(path.join(persist, 'snapshots-enabled'))).toBe(true);
    const record = JSON.parse(fs.readFileSync(path.join(persist, 'bootstrap.json'), 'utf8'));
    expect(record.source).toBe('env');
    expect(record.appDir).toBe(nodejs);

    const second = ensureBootstrap(persist, { cwd: nodejs, source: 'env' });
    expect(second.created).toEqual([]); // idempotent

    const after = snapshotDirFromPersistRoot({ cwd: nodejs, env: { ALAYA_DATA_DIR: persist } });
    expect(after.dir).toBe(path.join(persist, 'snapshots'));
  });

  it("7: SNAPSHOT_DIR still wins, and no marker means the owner's rule holds", () => {
    const root = mk();
    const nodejs = hbuildsSite(root);
    const persist = path.join(root, 'persist');
    jest.resetModules();
    const { resolveSnapshotDir } = require('@/lib/snapshot-policy');

    const unset = resolveSnapshotDir(undefined, { cwd: nodejs });
    expect(unset.dir).toBeNull();
    expect(unset.source).toBe('unset');

    process.env.ALAYA_DATA_DIR = persist;
    try {
      const { ensureBootstrap } = require('@/lib/persist-root');
      ensureBootstrap(persist, { cwd: nodejs, source: 'env' });

      const bootstrapped = resolveSnapshotDir(undefined, { cwd: nodejs });
      expect(bootstrapped.source).toBe('persistent-root');
      expect(bootstrapped.dir).toBe(path.join(persist, 'snapshots'));

      const explicit = resolveSnapshotDir('/explicit/place', { cwd: nodejs });
      expect(explicit.source).toBe('env');
      expect(explicit.dir).toBe('/explicit/place');
    } finally {
      delete process.env.ALAYA_DATA_DIR;
    }
  });

  it('8: end to end — a bootstrapped root makes an unattended VACUUM INTO snapshot real', async () => {
    const root = mk();
    const nodejs = hbuildsSite(root);
    const persist = path.join(root, 'persist');
    const dbPath = path.join(persist, 'alaya.db');

    jest.resetModules();
    const { ensureBootstrap, resolvePersistRoot } = require('@/lib/persist-root');
    const { resolveSnapshotDir } = require('@/lib/snapshot-policy');
    const asEnv = { ALAYA_DATA_DIR: persist };
    const { runSnapshotUnderPolicy } = require('@/lib/snapshot');
    const Database = require('better-sqlite3');

    // A database in the persistent root, as the redirected boot leaves it.
    fs.mkdirSync(persist, { recursive: true });
    const db = new Database(dbPath);
    db.exec('CREATE TABLE products (id TEXT PRIMARY KEY, slug TEXT); INSERT INTO products VALUES (1, \'real\')');
    db.close();

    ensureBootstrap(persist, { cwd: nodejs, source: 'env' });
    const resolved = resolveSnapshotDir(undefined, { cwd: nodejs, env: asEnv });
    expect(resolved.source).toBe('persistent-root');

    const result = await runSnapshotUnderPolicy(
      { SNAPSHOT_DIR: resolved.dir as string, SNAPSHOT_KEEP: '7', DATABASE_PATH: dbPath },
      nodejs,
    );

    expect(result.ok).toBe(true);
    expect(result.integrity).toBe('ok');
    const files = fs.readdirSync(resolved.dir as string);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/^alaya-\d{8}T\d{6}Z\.db$/);

    // The snapshot really contains the row, and the source is untouched.
    const copy = new Database(path.join(resolved.dir as string, files[0]), { readonly: true });
    expect(copy.prepare('SELECT slug FROM products').get().slug).toBe('real');
    expect(copy.pragma('integrity_check', { simple: true })).toBe('ok');
    copy.close();

    const check = resolvePersistRoot({ cwd: nodejs, env: { ALAYA_DATA_DIR: persist } });
    expect(check.dir).toBe(persist);
  });

  it('9: the first boot AFTER a deploy adopts the previous deployment database', () => {
    const root = mk();
    const hbuilds = path.join(root, 'domains', 'alayainsider.com', 'hbuilds');
    const oldVersion = path.join(hbuilds, 'versions', '1111111111111111', 'nodejs');
    const newNodejs = path.join(hbuilds, 'current', 'nodejs');
    fs.mkdirSync(path.join(oldVersion, 'data'), { recursive: true });
    fs.mkdirSync(newNodejs, { recursive: true });
    const persist = path.join(root, 'persist');
    const Database = require('better-sqlite3');

    // The previous build is still serving the real catalogue.
    const oldDb = new Database(path.join(oldVersion, 'data', 'alaya.db'));
    oldDb.exec("CREATE TABLE products (id TEXT PRIMARY KEY, slug TEXT); INSERT INTO products VALUES ('1','kenhao-67w-3-port-car-charger-dual-usb-c-and-usb-a')");
    oldDb.close();

    // A decoy: corrupt, newer, and it must not win.
    fs.writeFileSync(path.join(hbuilds, 'versions', 'zzz-corrupt', '..', 'junk.db').replace('/../', '/'), '');
    fs.mkdirSync(path.join(hbuilds, 'versions', '9999999999999999', 'nodejs', 'data'), { recursive: true });
    fs.writeFileSync(path.join(hbuilds, 'versions', '9999999999999999', 'nodejs', 'data', 'alaya.db'), 'not a database at all');

    const env = { ...process.env };
    try {
      delete process.env.DATABASE_PATH;
      process.env.ALAYA_DATA_DIR = persist;
      jest.resetModules();
      const { resolveDbLocation, resetDbLocationCache } = require('@/lib/db-path');
      resetDbLocationCache();

      const loc = resolveDbLocation(newNodejs);
      expect(loc.source).toBe('external');
      expect(loc.path).toBe(path.join(persist, 'alaya.db'));
      expect(loc.reason).toMatch(/previous deployment/);

      // The adopted file is the genuine catalogue, not the corrupt newer decoy.
      const adopted = new Database(loc.path, { readonly: true });
      expect(adopted.prepare('SELECT slug FROM products').get().slug).toBe(
        'kenhao-67w-3-port-car-charger-dual-usb-c-and-usb-a',
      );
      adopted.close();
      // And the old build's file is untouched.
      expect(fs.statSync(path.join(oldVersion, 'data', 'alaya.db')).size).toBeGreaterThan(0);
    } finally {
      process.env = env;
    }
  });
});
