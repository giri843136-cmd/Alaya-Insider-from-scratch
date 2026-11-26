import fs from 'fs';
import path from 'path';
import { createPgDatabase, type PgDatabase } from '../db-shim';
import { closeBridge } from '../sync-bridge';

/**
 * The shim, exercised through the same synchronous surface the application
 * uses — `db.prepare(sql).get()`, no `await` anywhere — against a real Postgres
 * (PGlite, in the bridge's worker thread).
 *
 * If these pass, the 1,508 call sites have an engine underneath them that
 * behaves the way they expect. If they fail, the migration is not ready,
 * whatever the SQL looked like.
 */
jest.setTimeout(120_000);

const schema = fs.readFileSync(path.join(process.cwd(), 'db/postgres/schema.sql'), 'utf8');

let db: PgDatabase;

beforeAll(() => {
  db = createPgDatabase({
    mode: 'pglite',
    primaryKeys: { hero_settings: ['key'], site_settings: ['key'] },
  });
  // Apply the generated schema statement by statement (PGlite handles multi-
  // statement scripts, but the shim's own splitter is what production uses).
  db.exec(schema);
  db.exec(`
    insert into brands (id, name, slug) values ('b1', 'Muji', 'muji');
    insert into categories (id, name, slug, parent_id, show_in_nav)
      values ('c1', 'Home, Furniture & Kitchen', 'home-kitchen', null, 1),
             ('c2', 'Decor', 'decor', 'c1', 1);
    insert into products (id, name, slug, brand_id, category_id, status, current_price)
      values ('p1', 'Muji Aroma Diffuser', 'muji-aroma-diffuser', 'b1', 'c2', 'published', 89.5),
             ('p2', 'Muji LED Desk Lamp', 'muji-led-desk-lamp', 'b1', 'c2', 'draft', 45);
  `);
});

afterAll(async () => {
  await closeBridge();
});

describe('the surface better-sqlite3 offers', () => {
  it('get() returns one row', () => {
    const row = db.prepare('select name, slug from products where slug = ?').get('muji-aroma-diffuser');
    expect(row).toEqual({ name: 'Muji Aroma Diffuser', slug: 'muji-aroma-diffuser' });
  });

  it('get() returns undefined when nothing matches', () => {
    expect(db.prepare('select id from products where slug = ?').get('nope')).toBeUndefined();
  });

  it('all() returns every row, in order', () => {
    const rows = db.prepare('select slug from products order by slug').all();
    expect(rows.map((r) => r.slug)).toEqual(['muji-aroma-diffuser', 'muji-led-desk-lamp']);
  });

  it('run() reports how many rows changed', () => {
    const result = db.prepare("update products set status = 'published' where slug = ?").run('muji-led-desk-lamp');
    expect(result.changes).toBe(1);
    expect(result.lastInsertRowid).toBe(0); // text ids: nothing to report
  });

  it('accepts an array of parameters as well as spread ones', () => {
    const row = db.prepare('select id from products where slug = ? and status = ?').get(['muji-led-desk-lamp', 'published']);
    expect(row).toEqual({ id: 'p2' });
  });

  it('handles numbers coming back as numbers, not strings', () => {
    const row = db.prepare('select current_price, count(*) as n from products group by current_price order by current_price desc').get();
    expect(typeof row?.n).toBe('number');
    expect(typeof row?.current_price).toBe('number');
  });
});

describe('the SQLite behaviours the app relies on', () => {
  it('LIKE is case-insensitive, as it was', () => {
    const rows = db.prepare("select slug from products where name like '%AROMA%'").all();
    expect(rows).toHaveLength(1);
  });

  it("datetime('now') writes the same text timestamp", () => {
    db.prepare("update products set updated_at = datetime('now') where id = ?").run('p1');
    const row = db.prepare('select updated_at from products where id = ?').get('p1');
    expect(String(row?.updated_at)).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  });

  it('INSERT OR IGNORE is silent the second time', () => {
    db.exec("insert or ignore into site_settings (key, value) values ('probe', 'one')");
    const second = db.prepare("insert or ignore into site_settings (key, value) values (?, ?)").run('probe', 'two');
    expect(second.changes).toBe(0);
    expect(db.prepare("select value from site_settings where key = 'probe'").get()).toEqual({ value: 'one' });
  });

  it('INSERT OR REPLACE overwrites via the primary key', () => {
    db.prepare('insert or replace into hero_settings (key, value) values (?, ?)').run('banner', 'first');
    db.prepare('insert or replace into hero_settings (key, value) values (?, ?)').run('banner', 'second');
    expect(db.prepare("select value from hero_settings where key = 'banner'").get()).toEqual({ value: 'second' });
    expect(db.prepare("select count(*) as n from hero_settings where key = 'banner'").get()).toEqual({ n: 1 });
  });

  it("answers PRAGMA table_info with sqlite's column shape", () => {
    const columns = db.pragma('table_info(products)') as Array<Record<string, unknown>>;
    const names = columns.map((c) => c.name);
    expect(names).toContain('id');
    expect(names).toContain('global_affiliate_url');
    expect(columns[0]).toHaveProperty('pk');
    expect(columns[0]).toHaveProperty('notnull');
  });

  it('a transaction commits', () => {
    const insert = db.transaction((slug: string) => {
      db.prepare("insert into brands (id, name, slug) values (?, ?, ?)").run('b9', 'Aesop', slug);
    });
    insert('aesop');
    expect(db.prepare("select count(*) as n from brands where slug = 'aesop'").get()).toEqual({ n: 1 });
  });

  it('a transaction rolls back and rethrows', () => {
    const failing = db.transaction(() => {
      db.prepare("insert into brands (id, name, slug) values ('b10', 'Fail', 'fail-brand')").run();
      throw new Error('boom');
    });
    expect(() => failing()).toThrow('boom');
    expect(db.prepare("select count(*) as n from brands where slug = 'fail-brand'").get()).toEqual({ n: 0 });
  });
});
