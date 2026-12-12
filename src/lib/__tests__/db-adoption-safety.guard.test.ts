/**
 * SAFETY REVIEW — the eight failure scenarios the owner required before the
 * first production deployment (2026-11-27).
 *
 * The rule these tests exist for:
 *
 *   "The application must never silently initialize a fresh production
 *    catalogue when the existing production database cannot be recovered.
 *    If recovery fails, stop database initialization and seeding, preserve
 *    every available source file and report a clear error."
 *
 * Every scenario below is therefore asserted twice: what happened to the data
 * (adopted / served in place / refused) and what did NOT happen (no fresh file,
 * no deleted source, no leftover partial copy).
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

const Database = require('better-sqlite3');

function tmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-safety-'));
}

/** <root>/domains/site/hbuilds/{current,versions/x}/nodejs */
function hbuilds(root: string) {
  const base = path.join(root, 'domains', 'alayainsider.com', 'hbuilds');
  fs.mkdirSync(path.join(base, 'current', 'nodejs'), { recursive: true });
  return {
    base,
    nodejs: path.join(base, 'current', 'nodejs'),
    version(id: string, withData = true) {
      const dir = path.join(base, 'versions', id, 'nodejs');
      fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
      if (!withData) fs.rmSync(path.join(dir, 'data'), { recursive: true, force: true });
      return dir;
    },
  };
}

/** A real catalogue-shaped database: products, categories, brands, settings, tombstones. */
function makeDb(file: string, slug: string, opts: { products?: number } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE products (id TEXT PRIMARY KEY, slug TEXT, published INTEGER DEFAULT 1);
    CREATE TABLE categories (id TEXT PRIMARY KEY, slug TEXT);
    CREATE TABLE brands (id TEXT PRIMARY KEY, slug TEXT);
    CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE product_tombstones (slug TEXT PRIMARY KEY);
    CREATE TABLE product_categories (product_id TEXT, category_id TEXT);
  `);
  const n = opts.products ?? 21;
  const ins = db.prepare('INSERT INTO products (id, slug) VALUES (?, ?)');
  for (let i = 0; i < n; i += 1) ins.run(String(i + 1), i === 0 ? slug : `product-${i + 1}`);
  db.prepare('INSERT INTO categories VALUES (?,?)').run('c1', 'chargers');
  db.prepare('INSERT INTO brands VALUES (?,?)').run('b1', 'kenhao');
  db.prepare('INSERT INTO settings VALUES (?,?)').run('site_name', 'Alaya Insider');
  db.prepare('INSERT INTO product_tombstones VALUES (?)').run('deleted-thing');
  db.prepare('INSERT INTO product_categories VALUES (?,?)').run('1', 'c1');
  return db;
}

const GENUINE = 'kenhao-67w-3-port-car-charger-dual-usb-c-and-usb-a';

function loadDbPath() {
  jest.resetModules();
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const mod = require('@/lib/db-path') as typeof import('@/lib/db-path');
  mod.resetDbLocationCache();
  return mod;
}

describe('pre-deployment safety review', () => {
  const roots: string[] = [];
  const env = { ...process.env };
  const mk = () => {
    const d = tmp();
    roots.push(d);
    return d;
  };

  beforeEach(() => {
    jest.resetModules();
    delete process.env.DATABASE_PATH;
  });

  afterEach(() => {
    process.env = { ...env };
    (fs.renameSync as unknown as { mockRestore?: () => void }).mockRestore?.();
  });

  afterAll(() => {
    for (const d of roots) {
      try {
        fs.rmSync(d, { recursive: true, force: true });
      } catch {
        /* gone */
      }
    }
  });

  it('1 · a healthy previous deployment database is adopted, verified and complete', () => {
    const root = mk();
    const h = hbuilds(root);
    const live = makeDb(path.join(h.nodejs, 'data', 'alaya.db'), GENUINE);
    // A committed write that has NOT been checkpointed yet: it must survive.
    live.prepare("INSERT INTO products (id, slug) VALUES ('22','written-just-before-the-deploy')").run();
    process.env.ALAYA_DATA_DIR = path.join(root, 'persist');

    const { resolveDbLocation } = loadDbPath();
    const loc = resolveDbLocation(h.nodejs);

    expect(loc.recovery).toBe('ok');
    expect(loc.external).toBe(true);
    expect(loc.path).toBe(path.join(root, 'persist', 'alaya.db'));
    expect(loc.counts).toMatchObject({ products: 22, categories: 1, brands: 1, product_tombstones: 1 });

    const adopted = new Database(loc.path, { readonly: true });
    expect(adopted.pragma('integrity_check', { simple: true })).toBe('ok');
    expect(adopted.pragma('foreign_key_check')).toEqual([]);
    expect(adopted.prepare('SELECT slug FROM products WHERE id = ?').get('1').slug).toBe(GENUINE);
    expect(adopted.prepare('SELECT slug FROM products WHERE id = ?').get('22').slug).toBe(
      'written-just-before-the-deploy',
    );
    adopted.close();

    // Source untouched, WAL included.
    expect(fs.existsSync(path.join(h.nodejs, 'data', 'alaya.db'))).toBe(true);
    live.close();
  });

  it('2 · no previous database anywhere = a declared first boot, never a silent one', () => {
    const root = mk();
    const h = hbuilds(root);
    process.env.ALAYA_DATA_DIR = path.join(root, 'persist');

    const { resolveDbLocation } = loadDbPath();
    const loc = resolveDbLocation(h.nodejs);

    expect(loc.recovery).toBe('fresh');
    expect(loc.external).toBe(true);
    expect(loc.reason).toMatch(/first deployment/i);
    expect(loc.migrated).toBe(false);
  });

  it('3 · a corrupted previous database FAILS CLOSED: nothing created, source preserved', () => {
    const root = mk();
    const h = hbuilds(root);
    const bad = path.join(h.nodejs, 'data', 'alaya.db');
    fs.mkdirSync(path.dirname(bad), { recursive: true });
    fs.writeFileSync(bad, 'this is not a sqlite database at all');
    process.env.ALAYA_DATA_DIR = path.join(root, 'persist');

    const { resolveDbLocation } = loadDbPath();
    const loc = resolveDbLocation(h.nodejs);

    expect(loc.recovery).toBe('failed');
    expect(loc.reason).toMatch(/refusing to start a fresh catalogue/);
    expect(loc.attempts?.[0].file).toBe('alaya.db');
    // Nothing was invented, and the unreadable original is still there, byte for byte.
    expect(fs.existsSync(path.join(root, 'persist', 'alaya.db'))).toBe(false);
    expect(fs.readFileSync(bad, 'utf8')).toBe('this is not a sqlite database at all');
    const leftovers = fs.existsSync(path.join(root, 'persist'))
      ? fs.readdirSync(path.join(root, 'persist')).filter((f) => f.includes('.incoming-'))
      : [];
    expect(leftovers).toEqual([]);
  });

  it('4 · an unwritable persistent directory serves the real data in place, or fails closed', () => {
    const root = mk();
    const h = hbuilds(root);
    makeDb(path.join(h.nodejs, 'data', 'alaya.db'), GENUINE).close();

    // Deterministic: no candidate root passes the writability probe.
    jest.doMock('@/lib/persist-root', () => {
      const actual = jest.requireActual('@/lib/persist-root');
      return { ...actual, resolvePersistRoot: () => ({ dir: null, source: 'none', reasons: ['not writable'] }) };
    });

    const { resolveDbLocation } = loadDbPath();
    const loc = resolveDbLocation(h.nodejs);

    // Data is intact and IS served — from inside the deployment, clearly flagged.
    expect(loc.recovery).toBe('in-place');
    expect(loc.external).toBe(false);
    expect(loc.path).toBe(path.join(h.nodejs, 'data', 'alaya.db'));
    expect(loc.reason).toMatch(/NOT protected/);
    expect(loc.counts?.products).toBe(21);

    // Same host, nothing served locally, but a previous database exists in an
    // older build that cannot be reached: refuse rather than start over.
    fs.rmSync(path.join(h.nodejs, 'data'), { recursive: true, force: true });
    makeDb(path.join(h.version('dddddddddddddddd'), 'data', 'alaya.db'), GENUINE).close();

    const second = loadDbPath();
    const refused = second.resolveDbLocation(h.nodejs);
    expect(refused.recovery).toBe('failed');
    expect(refused.reason).toMatch(/nowhere writable/);

    // Undo the double so later scenarios use the real resolver.
    jest.dontMock('@/lib/persist-root');
    jest.resetModules();
  });

  it('4b · an unrelated in-place SQLite file fails closed when no persistent root is writable', () => {
    const root = mk();
    const h = hbuilds(root);
    const file = path.join(h.nodejs, 'data', 'alaya.db');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const unrelated = new Database(file);
    unrelated.exec('CREATE TABLE unrelated_settings (key TEXT PRIMARY KEY, value TEXT)');
    unrelated.prepare('INSERT INTO unrelated_settings VALUES (?, ?)').run('keep', 'original');
    unrelated.close();
    const before = fs.readFileSync(file);

    jest.doMock('@/lib/persist-root', () => {
      const actual = jest.requireActual('@/lib/persist-root');
      return { ...actual, resolvePersistRoot: () => ({ dir: null, source: 'none', reasons: ['not writable'] }) };
    });

    const { resolveDbLocation } = loadDbPath();
    const loc = resolveDbLocation(h.nodejs);
    expect(loc.recovery).toBe('failed');
    expect(loc.reason).toMatch(/required products table is missing/);
    expect(loc.reason).toMatch(/preserving the original file/);
    expect(loc.attempts?.[0]).toMatchObject({ file: 'alaya.db', error: 'required products table is missing' });
    expect(fs.readFileSync(file)).toEqual(before);

    jest.dontMock('@/lib/persist-root');
    jest.resetModules();
  });

  it('5 · an interrupted copy leaves the target absent, no debris, and the source intact', () => {
    const root = mk();
    const h = hbuilds(root);
    const live = makeDb(path.join(h.nodejs, 'data', 'alaya.db'), GENUINE);
    process.env.ALAYA_DATA_DIR = path.join(root, 'persist');

    // Simulate the power going out exactly between "copy complete" and "publish".
    const spy = jest.spyOn(fs, 'renameSync').mockImplementationOnce(() => {
      throw new Error('EIO: simulated power loss during publish');
    });

    const { resolveDbLocation } = loadDbPath();
    const loc = resolveDbLocation(h.nodejs);

    expect(spy).toHaveBeenCalled();
    expect(loc.recovery).toBe('failed');
    expect(fs.existsSync(path.join(root, 'persist', 'alaya.db'))).toBe(false);
    expect(fs.readdirSync(path.join(root, 'persist')).filter((f) => f.includes('.incoming-'))).toEqual([]);
    expect(fs.statSync(path.join(h.nodejs, 'data', 'alaya.db')).size).toBeGreaterThan(0);
    live.close();
  });

  it('6 · WAL frames committed before the deploy are in the adopted copy; nothing is copied sidecar-by-sidecar', () => {
    const root = mk();
    const h = hbuilds(root);
    const live = makeDb(path.join(h.nodejs, 'data', 'alaya.db'), GENUINE);
    live.pragma('wal_autocheckpoint = 0');
    live.prepare("INSERT INTO products (id, slug) VALUES ('100','committed-in-wal')").run();
    // The connection stays open, so the row lives only in -wal right now.
    expect(fs.existsSync(path.join(h.nodejs, 'data', 'alaya.db-wal'))).toBe(true);

    process.env.ALAYA_DATA_DIR = path.join(root, 'persist');
    const { resolveDbLocation } = loadDbPath();
    const loc = resolveDbLocation(h.nodejs);

    expect(loc.recovery).toBe('ok');
    const adopted = new Database(loc.path, { readonly: true });
    expect(adopted.prepare('SELECT slug FROM products WHERE id = ?').get('100').slug).toBe('committed-in-wal');
    expect(adopted.pragma('integrity_check', { simple: true })).toBe('ok');
    adopted.close();
    // The adopted file is self-contained: a single .db, no sidecars of our own.
    expect(fs.existsSync(`${loc.path}-wal`)).toBe(false);
    live.close();
  });

  it('7 · a database from an OLDER build is adopted when the live build has none', () => {
    const root = mk();
    const h = hbuilds(root);
    fs.rmSync(path.join(h.nodejs, 'data'), { recursive: true, force: true });
    const old = h.version('aaaaaaaaaaaaaaaa');
    makeDb(path.join(old, 'data', 'alaya.db'), GENUINE, { products: 21 }).close();
    process.env.ALAYA_DATA_DIR = path.join(root, 'persist');

    const { resolveDbLocation } = loadDbPath();
    const loc = resolveDbLocation(h.nodejs);

    expect(loc.recovery).toBe('ok');
    expect(loc.counts?.products).toBe(21);
    const adopted = new Database(loc.path, { readonly: true });
    expect(adopted.prepare('SELECT slug FROM products WHERE id = ?').get('1').slug).toBe(GENUINE);
    adopted.close();
  });

  it('8 · the NEW deployment directory has no database: the previous one is adopted, never re-seeded', () => {
    const root = mk();
    const h = hbuilds(root);
    const old = h.version('bbbbbbbbbbbbbbbb');
    makeDb(path.join(old, 'data', 'alaya.db'), GENUINE, { products: 21 }).close();
    // A newer build directory that has no data/ at all — the shape right after a deploy.
    const fresh = h.version('cccccccccccccccc', false);
    expect(fs.existsSync(path.join(fresh, 'data'))).toBe(false);
    process.env.ALAYA_DATA_DIR = path.join(root, 'persist');

    const { resolveDbLocation } = loadDbPath();
    const loc = resolveDbLocation(fresh);

    expect(loc.recovery).toBe('ok');
    expect(loc.external).toBe(true);
    expect(loc.counts?.products).toBe(21);
    expect(loc.reason).toMatch(/previous deployment/);
    // Nothing was created at the in-deploy location.
    expect(fs.existsSync(path.join(fresh, 'data', 'alaya.db'))).toBe(false);
  });

  it('9 · getDb() refuses outright when recovery failed, so seeding cannot run', () => {
    const root = mk();
    const h = hbuilds(root);
    const bad = path.join(h.nodejs, 'data', 'alaya.db');
    fs.mkdirSync(path.dirname(bad), { recursive: true });
    fs.writeFileSync(bad, 'corrupt');
    process.env.ALAYA_DATA_DIR = path.join(root, 'persist');

    const cwd = process.cwd();
    process.chdir(h.nodejs);
    try {
      jest.resetModules();
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { getDb } = require('@/lib/db') as typeof import('@/lib/db');
      expect(() => getDb()).toThrow(/database recovery failed/i);
      expect(() => getDb()).toThrow(/Refusing to initialize a fresh catalogue/);
      expect(fs.existsSync(path.join(root, 'persist', 'alaya.db'))).toBe(false);
    } finally {
      process.chdir(cwd);
    }
  });

  it('10 · a host that has deployed before but has NO database is a loss, not a first boot', () => {
    const root = mk();
    const h = hbuilds(root);
    // Evidence of a previous deployment, and not a single database to adopt.
    fs.mkdirSync(path.join(h.base, 'last-source'), { recursive: true });
    fs.writeFileSync(path.join(h.base, 'last-source', 'package.json'), '{"name":"alaya"}');
    process.env.ALAYA_DATA_DIR = path.join(root, 'persist');

    const { resolveDbLocation } = loadDbPath();
    const loc = resolveDbLocation(h.nodejs);

    expect(loc.recovery).toBe('failed');
    expect(loc.reason).toMatch(/deployed before/);
    expect(loc.reason).toMatch(/refusing to seed a fresh catalogue/);
    expect(fs.existsSync(path.join(root, 'persist', 'alaya.db'))).toBe(false);
  });

  it('11 · a stale EMPTY copy in the new build never beats a populated older database', () => {
    const root = mk();
    const h = hbuilds(root);
    // The new build shipped an empty (seeded, unused) database…
    fs.mkdirSync(path.join(h.nodejs, 'data'), { recursive: true });
    const empty = new Database(path.join(h.nodejs, 'data', 'alaya.db'));
    empty.exec('CREATE TABLE products (id TEXT PRIMARY KEY, slug TEXT)');
    empty.close();
    // …while the previous version holds the real catalogue.
    const old = h.version('eeeeeeeeeeeeeeee');
    makeDb(path.join(old, 'data', 'alaya.db'), GENUINE, { products: 21 }).close();
    process.env.ALAYA_DATA_DIR = path.join(root, 'persist');

    const { resolveDbLocation } = loadDbPath();
    const loc = resolveDbLocation(h.nodejs);

    expect(loc.recovery).toBe('ok');
    expect(loc.counts?.products).toBe(21);
    const adopted = new Database(loc.path, { readonly: true });
    expect(adopted.prepare('SELECT slug FROM products WHERE id = ?').get('1').slug).toBe(GENUINE);
    adopted.close();
  });

  it('13 · an existing unrelated SQLite file is preserved and blocks fresh catalogue initialization', () => {
    const root = mk();
    const h = hbuilds(root);
    const persistent = path.join(root, 'persist');
    fs.mkdirSync(persistent, { recursive: true });
    const target = path.join(persistent, 'alaya.db');
    const unrelated = makeDb(target, GENUINE, { products: 0 });
    unrelated.exec('DROP TABLE products');
    unrelated.exec('CREATE TABLE unrelated_settings (key TEXT PRIMARY KEY, value TEXT)');
    unrelated.prepare('INSERT INTO unrelated_settings VALUES (?, ?)').run('keep', 'original');
    unrelated.close();

    // A plausible previous catalogue exists in Hostinger history, but an
    // existing persistent target is not silently replaced by that candidate.
    const previous = path.join(h.nodejs, 'data', 'alaya.db');
    const old = makeDb(previous, GENUINE, { products: 3 });
    old.close();
    const beforeTarget = fs.readFileSync(target);
    const beforePrevious = fs.readFileSync(previous);
    process.env.ALAYA_DATA_DIR = persistent;

    const { resolveDbLocation } = loadDbPath();
    const loc = resolveDbLocation(h.nodejs);

    expect(loc.recovery).toBe('failed');
    expect(loc.reason).toMatch(/required products table is missing/);
    expect(loc.reason).toMatch(/preserving the original file/);
    expect(loc.attempts?.[0]).toMatchObject({ file: 'alaya.db', error: 'required products table is missing' });
    expect(fs.readFileSync(target)).toEqual(beforeTarget);
    expect(fs.readFileSync(previous)).toEqual(beforePrevious);
    // SQLite may create zero-length -wal/-shm coordination sidecars when a
    // read-only connection verifies a WAL-mode file. They are not a snapshot
    // or a replacement; no temporary copy may be left behind.
    expect(
      fs.readdirSync(persistent).filter((name) => !['alaya.db', 'alaya.db-wal', 'alaya.db-shm'].includes(name)),
    ).toEqual([]);
  });

  it('14 · a corrupt existing persistent SQLite file blocks initialization and remains byte-for-byte intact', () => {
    const root = mk();
    const h = hbuilds(root);
    const persistent = path.join(root, 'persist');
    fs.mkdirSync(persistent, { recursive: true });
    const target = path.join(persistent, 'alaya.db');
    const original = Buffer.from('not a SQLite database');
    fs.writeFileSync(target, original);
    process.env.ALAYA_DATA_DIR = persistent;

    const { resolveDbLocation } = loadDbPath();
    const loc = resolveDbLocation(h.nodejs);

    expect(loc.recovery).toBe('failed');
    expect(loc.reason).toMatch(/could not be verified/);
    expect(loc.reason).toMatch(/preserving the original file/);
    expect(fs.readFileSync(target)).toEqual(original);
    expect(fs.readdirSync(persistent)).toEqual(['alaya.db']);
  });

  it('12 · a database in an unexpected location under hbuilds is still found', () => {
    const root = mk();
    const h = hbuilds(root);
    fs.rmSync(path.join(h.nodejs, 'data'), { recursive: true, force: true });
    // Not versions/<id>/nodejs/data — a layout the code must not have to guess.
    makeDb(path.join(h.base, 'versions', 'ffffffffffffffff', 'data', 'alaya.db'), GENUINE, { products: 21 }).close();
    process.env.ALAYA_DATA_DIR = path.join(root, 'persist');

    const { resolveDbLocation } = loadDbPath();
    const loc = resolveDbLocation(h.nodejs);
    expect(loc.recovery).toBe('ok');
    expect(loc.counts?.products).toBe(21);
  });
});
