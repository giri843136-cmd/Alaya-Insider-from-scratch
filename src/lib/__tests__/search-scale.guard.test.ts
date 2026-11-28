/**
 * SEARCH AT SCALE, and the alias/typo behaviour through the REAL handler.
 *
 * The defect this pins (2026-11-19 audit): the typo-tolerant pass loaded
 * `LIMIT 500` published rows with no ordering. Measured on 200,002 synthetic
 * products, the needle product was NOT in that slice — `needle=false` — so a
 * typo could never reach it, while a 3-character prefilter found it in 61 ms and
 * a full scan in 90 ms.
 *
 * These tests use the application's own schema and the real GET handler. They
 * are deliberately small (5,000 rows) so the suite stays fast; the 200k figures
 * come from the measurement recorded in src/lib/search-candidates.ts.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { NextRequest } from 'next/server';

const AUTH = 'test-secret-value-0123456789abcdef';

jest.mock('uuid', () => ({ v4: () => `u-${Math.random().toString(36).slice(2)}` }));

function freshDb(rows: number, needleLast: boolean) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-search-')), 'alaya.db');
  process.env.DATABASE_PATH = file;
  process.env.AUTH_SECRET = AUTH;
  process.env.NODE_ENV = 'test';
  process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';
  jest.resetModules();
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  require('@/lib/db-path').resetDbLocationCache?.();
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const getDb = require('@/lib/db').default;
  const db = getDb();
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  require('@/lib/schema').initializeDatabase();

  db.prepare("INSERT OR IGNORE INTO brands (id,name,slug) VALUES ('sb','Scale Brand','scale-brand')").run();
  db.prepare("INSERT OR IGNORE INTO categories (id,name,slug) VALUES ('sc','Scale Category','scale-category')").run();
  const insert = db.prepare(
    `INSERT INTO products (id,name,slug,brand_id,category_id,status,deleted_at,primary_image)
     VALUES (?,?,?,'sb','sc','published',NULL,NULL)`,
  );
  db.transaction(() => {
    for (let i = 0; i < rows; i += 1) insert.run(`id-${i}`, `Filler Product ${i} widget`, `filler-product-${i}`);
    if (needleLast) {
      insert.run('needle', 'Le Creuset Stoneware Mug', 'le-creuset-stoneware-mug');
    } else {
      db.prepare(
        `INSERT INTO products (id,name,slug,brand_id,category_id,status,deleted_at,primary_image)
         VALUES ('needle','Le Creuset Stoneware Mug','le-creuset-stoneware-mug','sb','sc','published',NULL,NULL)`,
      ).run();
    }
  })();
  return { file, db };
}

async function search(q: string) {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { GET } = require('@/app/api/search/route');
  const request = new NextRequest(`http://localhost/api/search?q=${encodeURIComponent(q)}`);
  const response = await GET(request);
  return (await response.json()) as { products: { name: string }[]; fuzzy: boolean; suggestion: string | null };
}

describe('search reaches the whole catalogue, not an arbitrary slice', () => {
  const cleanups: string[] = [];
  afterAll(() => {
    delete process.env.DATABASE_PATH;
    for (const file of cleanups) fs.rmSync(path.dirname(file), { recursive: true, force: true });
  });

  it('finds a product ranked past the fuzzy pool cap', async () => {
    const { file } = freshDb(5_000, true);
    cleanups.push(file);

    // A typo in the tail: the exact pass cannot match, so this exercises the
    // candidate pool. Before the fix the pool was the first 500 rows by rowid.
    const typo = await search('creusett');
    expect(typo.products.map((p) => p.name)).toContain('Le Creuset Stoneware Mug');
    expect(typo.fuzzy).toBe(true);

    // A correct spelling still wins on the exact pass.
    const exact = await search('le creuset');
    expect(exact.products[0]?.name).toBe('Le Creuset Stoneware Mug');
    expect(exact.fuzzy).toBe(false);
  }, 120_000);

  it('a head typo is caught by the retry pass', async () => {
    const { file } = freshDb(1_200, true);
    cleanups.push(file);
    // "lreusett" keeps the tail but breaks the first three characters.
    const out = await search('lreusett');
    expect(out.products.map((p) => p.name)).toContain('Le Creuset Stoneware Mug');
  }, 120_000);

  it('a small catalogue still scans everything (no prefilter, no regression)', async () => {
    const { file } = freshDb(5, true);
    cleanups.push(file);
    const out = await search('creusett');
    expect(out.products.map((p) => p.name)).toContain('Le Creuset Stoneware Mug');
  }, 120_000);

  it('shorthand still works through the handler', async () => {
    const { file, db } = freshDb(3, false);
    cleanups.push(file);
    db.prepare(
      `INSERT INTO products (id,name,slug,brand_id,category_id,status,deleted_at,primary_image)
       VALUES ('bo','Bang & Olufsen Beosound A1','bang-olufsen-beosound-a1','sb','sc','published',NULL,NULL)`,
    ).run();
    const out = await search('b&o');
    expect(out.products.map((p) => p.name)).toContain('Bang & Olufsen Beosound A1');
  }, 120_000);

  it('a nonsense query returns nothing, and says so honestly', async () => {
    const { file } = freshDb(3, false);
    cleanups.push(file);
    const out = await search('zzzzqqq');
    expect(out.products).toEqual([]);
    expect(out.fuzzy).toBe(false);
  }, 120_000);
});

describe('candidate prefilter unit behaviour', () => {
  it('builds a prefix per word and covers every ranked column', async () => {
    const { prefixVariants, candidatePredicate, needsPrefilter, FUZZY_COLUMNS } = await import(
      '@/lib/search-candidates'
    );
    // Primary prefix, tail (drops the head letter), and a first-two transposition
    // of the prefix ("c-r-e" → "r-c-e") for the common adjacent-key slip.
    expect(prefixVariants('creusett')).toEqual(['cre', 'reu', 'rce']);
    expect(prefixVariants('ab')).toEqual([]);
    const primary = candidatePredicate(['creusett'], 0);
    expect(primary?.sql).toContain(FUZZY_COLUMNS[0]);
    expect(primary?.sql.split('LIKE ?').length).toBe(FUZZY_COLUMNS.length + 1);
    expect(primary?.params).toEqual(['%cre%', '%cre%', '%cre%', '%cre%']);
    const retry = candidatePredicate(['creusett'], 1);
    expect(retry?.params).toEqual(['%reu%', '%reu%', '%reu%', '%reu%', '%rce%', '%rce%', '%rce%', '%rce%']);
    expect(candidatePredicate(['ab', 'cd'], 0)).toBeNull();
  });

  it('only prefilters when the pool cannot cover the catalogue', async () => {
    const { needsPrefilter, SMALL_CATALOGUE_ROWS } = await import('@/lib/search-candidates');
    expect(needsPrefilter(SMALL_CATALOGUE_ROWS)).toBe(false);
    expect(needsPrefilter(SMALL_CATALOGUE_ROWS + 1)).toBe(true);
    expect(needsPrefilter(Number.NaN)).toBe(true);
  });
});
