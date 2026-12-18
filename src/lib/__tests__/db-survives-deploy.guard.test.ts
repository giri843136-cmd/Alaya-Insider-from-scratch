/**
 * GUARD — a deploy must not be able to reset the catalogue.
 *
 * Owner, 2026-11-27: "again its showing … products: 21 … what is going on".
 * They had deleted a product. It stayed deleted across restarts and then a
 * DEPLOY brought it back, with its image file. The cause was not the delete:
 *
 *   `data/alaya.db` lives inside the deployment directory, so a git deploy
 *   replaces it with an empty database. The boot loader then refills it from
 *   `data/seed/catalogue.json` — a build-time snapshot that still lists the
 *   deleted product — and the purge tombstones died with the file they were in.
 *
 * The repair keeps the database in `../alaya-data/alaya.db`, a sibling of the
 * deployment that a deploy does not touch, and migrates an existing database
 * into it once. These tests pin the precedence and the two failure modes:
 *
 *   - an explicit DATABASE_PATH always wins (tests, CI, any sane host);
 *   - an existing external database always beats a fresh in-deploy one;
 *   - a host where the sibling directory cannot be written falls back to the old
 *     behaviour rather than failing to boot.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

// seed-catalogue pulls in `uuid`, which ships ESM this transform cannot parse.
jest.mock('uuid', () => ({ v4: () => `u-${Math.random().toString(36).slice(2)}` }));

function makeSite(): { root: string; site: string; cleanup: () => void } {
  const prevCwd = process.cwd();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'deploy-'));
  const site = path.join(root, 'public_html');
  fs.mkdirSync(path.join(site, 'data'), { recursive: true });
  return {
    root,
    site,
    cleanup: () => {
      try { process.chdir(prevCwd); } catch {}
      fs.rmSync(root, { recursive: true, force: true });
    },
  };
}

describe('database location survives a deployment', () => {
  const originalCwd = process.cwd();
  let env: NodeJS.ProcessEnv;

  beforeEach(() => {
    env = { ...process.env };
    jest.resetModules();
  });

  afterEach(() => {
    process.chdir(originalCwd);
    process.env = env;
  });

  const load = () => {
    jest.resetModules();
    return require('@/lib/db-path') as typeof import('@/lib/db-path');
  };

  it('an explicit DATABASE_PATH always wins, verbatim', () => {
    process.env.DATABASE_PATH = '/tmp/somewhere/explicit.db';
    const { resolveDbLocation, resetDbLocationCache } = load();
    resetDbLocationCache();
    const loc = resolveDbLocation('/home/user/app');
    expect(loc.source).toBe('env');
    expect(loc.path).toBe(path.resolve('/tmp/somewhere/explicit.db'));
  });

  it('moves the database out of the deployment on the first boot, carrying the existing rows', () => {
    const { site, root, cleanup } = makeSite();
    try {
      // An existing database inside the deploy, as the owner's host has today.
      const localDb = path.join(site, 'data', 'alaya.db');
      const Database = require('better-sqlite3');
      const seeded = new Database(localDb);
      seeded.exec("CREATE TABLE products (id TEXT PRIMARY KEY, slug TEXT); INSERT INTO products VALUES ('p1','kenhao-67w-3-port-car-charger-dual-usb-c-and-usb-a')");
      seeded.close();

      delete process.env.DATABASE_PATH;
      process.chdir(site);
      const { resolveDbLocation, resetDbLocationCache } = load();
      resetDbLocationCache();

      const loc = resolveDbLocation(site);
      expect(loc.source).toBe('external');
      expect(loc.external).toBe(true);
      expect(loc.migrated).toBe(true);
      expect(loc.path).toBe(path.join(root, 'alaya-data', 'alaya.db'));
      // The data travelled with it, verified, and the original was left alone.
      expect(loc.recovery).toBe('ok');
      const moved = new Database(loc.path, { readonly: true });
      expect(moved.prepare('SELECT slug FROM products').get().slug).toBe(
        'kenhao-67w-3-port-car-charger-dual-usb-c-and-usb-a',
      );
      expect(moved.pragma('integrity_check', { simple: true })).toBe('ok');
      moved.close();
      expect(loc.counts?.products).toBe(1);
      expect(fs.existsSync(localDb)).toBe(true);
    } finally {
      cleanup();
    }
  });

  it('a fresh in-deploy database never overrides an existing external one (the "deleted product came back" case)', () => {
    const { site, root, cleanup } = makeSite();
    try {
      // Deploy just recreated an in-deploy database from the shipped seed…
      const localDb = path.join(site, 'data', 'alaya.db');
      fs.writeFileSync(localDb, 'RESURRECTED-EVERYTHING');
      // …while the real one sits outside, in the sibling directory.
      fs.mkdirSync(path.join(root, 'alaya-data'), { recursive: true });
      fs.writeFileSync(path.join(root, 'alaya-data', 'alaya.db'), 'THE-REAL-CATALOGUE');

      delete process.env.DATABASE_PATH;
      process.chdir(site);
      const { resolveDbLocation, resetDbLocationCache } = load();
      resetDbLocationCache();

      const loc = resolveDbLocation(site);
      expect(loc.path).toBe(path.join(root, 'alaya-data', 'alaya.db'));
      expect(loc.migrated).toBe(false);
      expect(fs.readFileSync(loc.path, 'utf8')).toBe('THE-REAL-CATALOGUE');
    } finally {
      cleanup();
    }
  });

  it('falls back to the old location when the sibling directory cannot be written', () => {
    const { site, root, cleanup } = makeSite();
    try {
      // Something unwritable occupies the name the app would like to use.
      fs.writeFileSync(path.join(root, 'alaya-data'), 'not a directory');
      fs.writeFileSync(path.join(site, 'data', 'alaya.db'), 'local');

      delete process.env.DATABASE_PATH;
      process.chdir(site);
      const { resolveDbLocation, resetDbLocationCache } = load();
      resetDbLocationCache();

      const loc = resolveDbLocation(site);
      expect(loc.source).toBe('deploy-dir');
      expect(loc.external).toBe(false);
      expect(loc.reason).toBeTruthy();
      expect(loc.path).toBe(path.join(site, 'data', 'alaya.db'));
    } finally {
      cleanup();
    }
  });

  it('starts a brand-new external database when there is nothing to migrate', () => {
    const { site, root, cleanup } = makeSite();
    try {
      fs.rmSync(path.join(site, 'data'), { recursive: true, force: true });
      delete process.env.DATABASE_PATH;
      process.chdir(site);
      const { resolveDbLocation, resetDbLocationCache } = load();
      resetDbLocationCache();
      const loc = resolveDbLocation(site);
      expect(loc.source).toBe('external');
      expect(loc.migrated).toBe(false);
      expect(loc.path).toBe(path.join(root, 'alaya-data', 'alaya.db'));
    } finally {
      cleanup();
    }
  });

  it('describes itself without leaking a filesystem path', () => {
    const { site, cleanup } = makeSite();
    try {
      delete process.env.DATABASE_PATH;
      process.chdir(site);
      const { describeDbLocation, resetDbLocationCache } = load();
      resetDbLocationCache();
      const description = JSON.stringify(describeDbLocation());
      expect(description).not.toMatch(/\/tmp\/|alaya\.db|public_html/);
      expect(JSON.parse(description)).toEqual(
        expect.objectContaining({ source: expect.any(String), external: expect.any(Boolean), backend: expect.any(String) }),
      );
    } finally {
      cleanup();
    }
  });
});

describe("the owner's snapshot lives where a deploy cannot reach it", () => {
  const originalCwd = process.cwd();
  afterEach(() => {
    process.chdir(originalCwd);
    jest.resetModules();
  });

  it('a snapshot beside the database is preferred over the tracked seed and the bundle', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'seed-'));
    const site = path.join(root, 'public_html');
    fs.mkdirSync(path.join(site, 'data', 'seed'), { recursive: true });
    try {
      // The build-time copy inside the deploy still lists 21 products.
      fs.writeFileSync(
        path.join(site, 'data', 'seed', 'catalogue.json'),
        JSON.stringify({ version: 1, brands: [], products: [{ slug: 'stale-one' }], collections: [], collection_products: [], articles: [], comparisons: [], affiliate_links: [] }),
      );
      // The owner's snapshot, outside the deploy, lists the truth.
      fs.mkdirSync(path.join(root, 'alaya-data'), { recursive: true });
      fs.writeFileSync(
        path.join(root, 'alaya-data', 'catalogue-seed.json'),
        JSON.stringify({ version: 1, brands: [], products: [{ slug: 'current-truth' }], collections: [], collection_products: [], articles: [], comparisons: [], affiliate_links: [] }),
      );

      delete process.env.DATABASE_PATH;
      process.chdir(site);
      // The persisted copy is a PRODUCTION preference (guard tests build
      // throwaway databases in a shared temp dir), so this case asks for the
      // production reading explicitly.
      const nodeEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      jest.resetModules();
      try {
        const { loadCatalogueSeed } = require('@/lib/seed-catalogue');
        const seed = loadCatalogueSeed();
        expect(seed!.products.map((p: any) => p.slug)).toEqual(['current-truth']);
      } finally {
        process.env.NODE_ENV = nodeEnv;
      }
    } finally {
      process.chdir(originalCwd);
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('falls back to the tracked seed when no snapshot exists outside', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'seed2-'));
    const site = path.join(root, 'public_html');
    fs.mkdirSync(path.join(site, 'data', 'seed'), { recursive: true });
    try {
      fs.writeFileSync(
        path.join(site, 'data', 'seed', 'catalogue.json'),
        JSON.stringify({ version: 1, brands: [], products: [{ slug: 'tracked-one' }], collections: [], collection_products: [], articles: [], comparisons: [], affiliate_links: [] }),
      );
      delete process.env.DATABASE_PATH;
      process.chdir(site);
      const nodeEnv2 = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      jest.resetModules();
      try {
        const { loadCatalogueSeed } = require('@/lib/seed-catalogue');
        expect(loadCatalogueSeed()!.products.map((p: any) => p.slug)).toEqual(['tracked-one']);
      } finally {
        process.env.NODE_ENV = nodeEnv2;
      }
    } finally {
      process.chdir(originalCwd);
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
