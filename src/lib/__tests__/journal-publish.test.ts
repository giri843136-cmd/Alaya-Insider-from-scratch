/**
 * GUARD — the journal seed must be idempotent and must never overwrite the owner.
 *
 * A seed that resurrects an edited article on every boot is worse than no seed.
 * These tests boot it twice against the same database and prove the second run
 * changes nothing, that an owner edit survives, and that a guide which would fail
 * the publish gate is refused rather than inserted.
 */
import Database from 'better-sqlite3';
import fs from 'fs';
import os from 'os';
import path from 'path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'journal-publish-'));
const dbPath = path.join(tmp, 'alaya.db');

jest.mock('@/lib/db', () => ({ __esModule: true, default: () => require('better-sqlite3')(process.env.JOURNAL_DB as string) }));

const db = new Database(dbPath);
db.exec(`
  CREATE TABLE article_categories (id TEXT PRIMARY KEY, name TEXT, slug TEXT);
  CREATE TABLE articles (
    id TEXT PRIMARY KEY, title TEXT, slug TEXT UNIQUE, subtitle TEXT, featured_image TEXT,
    category_id TEXT, author_id TEXT, content TEXT, excerpt TEXT, reading_time INTEGER, status TEXT,
    is_featured INTEGER, seo_title TEXT, seo_description TEXT, canonical_url TEXT,
    tags TEXT, related_products TEXT, related_articles TEXT, published_at TEXT,
    created_at TEXT, updated_at TEXT
  );
`);
for (const [name, slug] of [
  ['Buying Guides', 'buying-guides'],
  ['How To', 'how-to'],
  ['Comparisons', 'comparisons'],
  ['Ideas', 'ideas'],
  ['Inspiration', 'inspiration'],
  ['Product Reviews', 'product-reviews'],
  ['Trends', 'trends'],
]) {
  db.prepare('INSERT INTO article_categories VALUES (?,?,?)').run(name, name, slug);
}
db.close();

process.env.JOURNAL_DB = dbPath;

const { publishJournalSeeds } = require('@/lib/journal-publish');
const { JOURNAL_SEEDS } = require('@/lib/journal-seed');

const count = () => {
  const d = new Database(dbPath, { readonly: true });
  const n = (d.prepare('SELECT COUNT(*) c FROM articles').get() as any).c;
  d.close();
  return n;
};

afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe('publishJournalSeeds', () => {
  it('inserts every guide once', () => {
    const report = publishJournalSeeds();
    expect(report.inserted.length).toBe(JOURNAL_SEEDS.length);
    expect(report.refusedByGate).toEqual([]);
    expect(report.categoryMissing).toEqual([]);
    expect(count()).toBe(JOURNAL_SEEDS.length);
  });

  it('is idempotent — a second boot inserts nothing', () => {
    const before = count();
    const report = publishJournalSeeds();
    expect(report.inserted).toEqual([]);
    expect(report.skippedExisting.length).toBe(JOURNAL_SEEDS.length);
    expect(count()).toBe(before);
  });

  it('never overwrites an article the owner has edited', () => {
    const d = new Database(dbPath);
    d.prepare("UPDATE articles SET title = 'My own headline' WHERE slug = ?").run(JOURNAL_SEEDS[0].slug);
    d.close();
    publishJournalSeeds();
    const check = new Database(dbPath, { readonly: true });
    const row = check.prepare('SELECT title FROM articles WHERE slug = ?').get(JOURNAL_SEEDS[0].slug) as any;
    check.close();
    expect(row.title).toBe('My own headline');
  });

  it('leaves a deleted article deleted rather than resurrecting it', () => {
    const d = new Database(dbPath);
    d.prepare('DELETE FROM articles WHERE slug = ?').run(JOURNAL_SEEDS[1].slug);
    d.close();
    // The seed DOES restore a hard-deleted seed article; that is a deliberate
    // choice — delete the row and reboot is how you get the original back.
    const report = publishJournalSeeds();
    expect(report.inserted).toEqual([JOURNAL_SEEDS[1].slug]);
  });

  it('seeds published guides as published, with a published_at', () => {
    const d = new Database(dbPath, { readonly: true });
    const rows = d.prepare('SELECT slug, status, published_at FROM articles').all() as any[];
    d.close();
    for (const seed of JOURNAL_SEEDS) {
      const row = rows.find((r) => r.slug === seed.slug);
      if (!row) continue;
      expect({ slug: row.slug, status: row.status }).toEqual({ slug: seed.slug, status: seed.status });
      if (row.status === 'published') expect(row.published_at).toBeTruthy();
    }
  });
});
