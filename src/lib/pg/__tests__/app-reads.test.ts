import fs from 'fs';
import path from 'path';
import { createPgDatabase, type PgDatabase } from '../db-shim';
import { closeBridge } from '../sync-bridge';
import { loadSearchCatalog } from '../../search-index';

/** The shim's handle, in the shape the loader declares it needs. */
type LoaderDb = Parameters<typeof loadSearchCatalog>[0];

/**
 * Not a fixture — the application's own catalogue loader, reading a real
 * Postgres (PGlite) through the shim. `loadSearchCatalog` is the module behind
 * the header autocomplete: it reads products, brands, categories, collections,
 * articles and comparisons with the SQL the app ships.
 *
 * If this returns the same catalogue from Postgres as it does from SQLite, the
 * read path is migrated in fact rather than in principle.
 */
jest.setTimeout(180_000);

const schema = fs.readFileSync(path.join(process.cwd(), 'db/postgres/schema.sql'), 'utf8');
const data = fs.readFileSync(path.join(process.cwd(), 'db/postgres/data.sql'), 'utf8');

let db: PgDatabase;

beforeAll(() => {
  db = createPgDatabase({ mode: 'pglite' });
  db.exec(schema);
  db.exec(data.replace(/^begin;|commit;\s*$/g, ''));
});

afterAll(async () => {
  await closeBridge();
});

describe('the catalogue loader on Postgres', () => {
  it('reads the published catalogue with the same shape as SQLite', () => {
    const catalog = loadSearchCatalog(db as unknown as LoaderDb);

    expect(catalog.products.length).toBe(20);
    expect(catalog.categories.length).toBeGreaterThan(400);
    expect(catalog.brands.length).toBe(5);
    expect(catalog.comparisons?.length).toBe(2);

    const muji = catalog.products.find((p) => p.name.includes('Muji'));
    expect(muji).toBeTruthy();
    expect(muji?.slug).toBeTruthy();
  });

  it('keeps departments to real top-level categories', () => {
    const catalog = loadSearchCatalog(db as unknown as LoaderDb);
    const departments = catalog.categories.filter((c) => c.is_department);
    expect(departments.length).toBeGreaterThan(5);
    // The parked-bucket rows must never leak out as departments.
    expect(departments.every((d) => !d.slug.startsWith('__'))).toBe(true);
    expect(departments.map((d) => d.slug)).toContain('home-kitchen');
  });

  it('attributes products to departments after the copy', () => {
    const catalog = loadSearchCatalog(db as unknown as LoaderDb);
    const assigned = catalog.products.filter((p) => p.department_slug);
    expect(assigned.length).toBe(20);
  });

  it('still serves rows when asked twice (no stale prepared statement)', () => {
    const first = loadSearchCatalog(db as unknown as LoaderDb);
    const second = loadSearchCatalog(db as unknown as LoaderDb);
    expect(second.products.length).toBe(first.products.length);
    expect(second.categories.length).toBe(first.categories.length);
  });
});
