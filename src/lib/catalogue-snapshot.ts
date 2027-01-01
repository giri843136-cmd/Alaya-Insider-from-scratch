import type Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

/**
 * THE CATALOGUE AS A FILE — built from the database at request time.
 *
 * Owner (2026-11-26): "what ever i will do on admin that should be the final
 * everywhere same should run" and "i cant request you to make changes for every
 * time when i will import products".
 *
 * Until now the only way to turn what the owner had done in the panel into the
 * catalogue a host boots from was `scripts/export-catalogue-seed.mjs` run on a
 * developer machine, committed, redeployed. That is exactly the loop the owner
 * does not want to need. This module produces the identical payload from the
 * live database, so the panel can export it (download) and write it onto the
 * host (`data/seed/catalogue.json`), which is the file the boot loader reads
 * first.
 *
 * SAME SHAPE AS THE SCRIPT, deliberately: foreign keys are SLUGS, not ids,
 * because the receiving database mints its own ids on boot; ids and author/
 * category links that belong to another table are dropped. `seed-catalogue.ts`
 * consumes both interchangeably — a guard test pins that.
 */

type Row = Record<string, unknown>;

const pick = (row: Row, drop: string[] = []): Row => {
  const out: Row = {};
  for (const [key, value] of Object.entries(row)) {
    if (drop.includes(key)) continue;
    out[key] = value ?? null;
  }
  return out;
};

const slugMap = (db: Database.Database, sql: string): Map<string, string> => {
  const map = new Map<string, string>();
  for (const row of db.prepare(sql).all() as { id: string; slug: string }[]) map.set(row.id, row.slug);
  return map;
};

export type CatalogueSnapshot = {
  version: number;
  generated_at: string;
  source: string;
  note: string;
  brands: Row[];
  products: Row[];
  collections: Row[];
  collection_products: { collection_slug: string | null; product_slug: string | null }[];
  articles: Row[];
  comparisons: Row[];
  affiliate_links: Row[];
};

/**
 * @param db open handle — the caller owns readiness.
 * Soft-deleted products are EXCLUDED: an archived row the operator removed from
 * the panel must not come back on the next boot.
 */
function snapshotSource(db: Database.Database): Omit<CatalogueSnapshot, 'products'> & {products: Iterable<Row>} {
  const categories = slugMap(db, 'SELECT id, slug FROM categories');
  const brands = slugMap(db, 'SELECT id, slug FROM brands');
  const products = slugMap(db, 'SELECT id, slug FROM products WHERE deleted_at IS NULL');
  const collections = slugMap(db, 'SELECT id, slug FROM collections');

  let articleCategories = new Map<string, string>();
  try {
    articleCategories = slugMap(db, 'SELECT id, slug FROM article_categories');
  } catch {
    /* an older database without the table still exports everything else */
  }

  const alive = "deleted_at IS NULL";

  function* productRows(): Iterable<Row> {
    const stmt = db.prepare(`SELECT * FROM products WHERE ${alive} ORDER BY slug`);
    // The serving SQLite adapter supports iterate(); keep the snapshot API
    // usable with other adapters while avoiding a full wide-row array here.
    const rows = (typeof stmt.iterate === 'function' ? stmt.iterate() : stmt.all()) as Iterable<Row>;
    for (const row of rows) yield {
      ...pick(row, ['id', 'brand_id', 'category_id', 'subcategory_id']),
      brand_slug: brands.get(row.brand_id as string) ?? null,
      category_slug: categories.get(row.category_id as string) ?? null,
      subcategory_slug: categories.get(row.subcategory_id as string) ?? null,
    };
  }

  return {
    version: 1,
    generated_at: new Date().toISOString(),
    source: 'admin-panel',
    note:
      'Catalogue snapshot written from the admin panel. Loaded once by src/lib/seed-catalogue.ts on a production boot whose products table is empty. Foreign keys are slugs so the receiving database can mint its own ids.',
    brands: (db.prepare('SELECT * FROM brands ORDER BY slug').all() as Row[]).map((row) => pick(row, ['id'])),
    products: productRows(),
    collections: (db.prepare('SELECT * FROM collections ORDER BY slug').all() as Row[]).map((row) => pick(row, ['id'])),
    collection_products: (
      db
        .prepare(
          `SELECT cp.collection_id, cp.product_id FROM collection_products cp
             JOIN products p ON p.id = cp.product_id AND p.deleted_at IS NULL
           ORDER BY cp.collection_id, cp.product_id`,
        )
        .all() as { collection_id: string; product_id: string }[]
    ).map((row) => ({
      collection_slug: collections.get(row.collection_id) ?? null,
      product_slug: products.get(row.product_id) ?? null,
    })),
    articles: (() => {
      try {
        return (db.prepare(`SELECT * FROM articles WHERE ${alive} ORDER BY slug`).all() as Row[]).map((row) => ({
          ...pick(row, ['id', 'category_id', 'author_id']),
          category_slug: articleCategories.get(row.category_id as string) ?? null,
        }));
      } catch {
        return [];
      }
    })(),
    /**
     * COMPARISONS TRAVEL AS SLUGS (owner: "go ahead", 2026-11-27).
     *
     * `product_ids` is a JSON list of THIS database's ids. Every other reference
     * in this file is a slug for one reason: the receiving database mints its own
     * ids on boot. Comparisons were the exception, so after any rebuild they
     * pointed at ids that did not exist — a comparison page rendered an empty
     * table and the sitemap dropped it, silently.
     *
     * `product_slugs` carries the members in the author's order, and the ids of
     * rows that no longer exist are simply not carried (a member that is gone is
     * gone). `product_ids` is left out entirely: nothing from another database's
     * id space may travel.
     */
    comparisons: (() => {
      try {
        return (db.prepare('SELECT * FROM comparisons ORDER BY id').all() as Row[]).map((row) => {
          const { id: _id, product_ids, ...rest } = pick(row, ['id']);
          void _id;
          let members: string[] = [];
          try {
            const parsed = JSON.parse(String(product_ids ?? '[]'));
            if (Array.isArray(parsed)) members = parsed.map(String);
          } catch {
            members = [];
          }
          const product_slugs = members
            .map((memberId) => products.get(memberId) ?? null)
            .filter((slug): slug is string => Boolean(slug));
          return { ...rest, product_slugs };
        });
      } catch {
        return [];
      }
    })(),
    affiliate_links: (() => {
      try {
        return (
          db
            .prepare(
              `SELECT al.* FROM affiliate_links al
                 JOIN products p ON p.id = al.product_id AND p.deleted_at IS NULL
               ORDER BY al.id`,
            )
            .all() as Row[]
        ).map((row) => ({ ...pick(row, ['id', 'product_id']), product_slug: products.get(row.product_id as string) ?? null }));
      } catch {
        return [];
      }
    })(),
  };
}

/** In-memory export contract remains unchanged for explicit callers. */
export function buildCatalogueSnapshot(db: Database.Database): CatalogueSnapshot {
  const source = snapshotSource(db);
  return { ...source, products: Array.from(source.products) };
}

/** Stream the persistent recovery seed from the same transforms, not a second
 * format. A read transaction pins one catalogue view; a unique temporary file
 * is only renamed over the last good seed after every row has been written. */
export function writeCatalogueSnapshotAtomic(db: Database.Database, target: string): number {
  const dir = path.dirname(target);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, `.${path.basename(target)}.${process.pid}.${randomUUID()}.tmp`);
  let fd: number | null = null;
  let products = 0;
  let pending = '';
  const flush = () => {
    if (pending) fs.writeFileSync(fd!, pending, { encoding: 'utf8' });
    pending = '';
  };
  const write = (text: string) => {
    pending += text;
    if (pending.length >= 128 * 1024) flush();
  };
  try {
    fd = fs.openSync(tmp, 'wx', 0o600);
    const read = db.transaction(() => {
      const snapshot = snapshotSource(db);
      write('{\n');
      let firstField = true;
      for (const [key, value] of Object.entries(snapshot)) {
        if (!firstField) write(',\n');
        firstField = false;
        write(JSON.stringify(key) + ':');
        if (key === 'products' || Array.isArray(value)) {
          write('[');
          let firstRow = true;
          for (const row of value as Iterable<unknown>) {
            if (!firstRow) write(',');
            firstRow = false;
            write('\n' + JSON.stringify(row));
            if (key === 'products') products++;
          }
          write('\n]');
        } else write(JSON.stringify(value));
      }
      write('\n}\n');
      flush();
    });
    read();
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    fs.renameSync(tmp, target); // atomic on the same filesystem
    return products;
  } finally {
    if (fd !== null) fs.closeSync(fd);
    fs.rmSync(tmp, { force: true });
  }
}

/** One-line summary for the panel: "21 products · 6 brands · 3 collections". */
export function summarizeSnapshot(s: CatalogueSnapshot): string {
  return [`${s.products.length} products`, `${s.brands.length} brands`, `${s.collections.length} collections`].join(' · ');
}
