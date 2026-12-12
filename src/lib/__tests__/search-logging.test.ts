import Database from 'better-sqlite3';
import {
  pruneSearchLogs,
  recordSearchLog,
  resetSearchLogRetentionClock,
  sanitizeSearchLogQuery,
} from '@/lib/search-logging';

describe('privacy-aware search analytics', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(`
      CREATE TABLE search_logs (
        id TEXT PRIMARY KEY,
        query TEXT NOT NULL,
        results_count INTEGER DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);
    resetSearchLogRetentionClock();
  });
  afterEach(() => db.close());

  it('redacts email addresses, phone-like sequences and long opaque tokens', () => {
    expect(sanitizeSearchLogQuery('chair jane@example.com')).toBe('chair [redacted]');
    expect(sanitizeSearchLogQuery('call +1 (555) 123-4567')).toBe('call [redacted]');
    expect(sanitizeSearchLogQuery('lookup abcdef0123456789abcdef0123456789')).toBe('lookup [redacted]');
  });

  it('caps and normalizes query length and whitespace', () => {
    expect(sanitizeSearchLogQuery('  coffee   machine  ')).toBe('coffee machine');
    expect(sanitizeSearchLogQuery('coffee '.repeat(50))).toHaveLength(120);
  });

  it('prunes at most the configured batch of entries older than 90 days', () => {
    db.prepare("INSERT INTO search_logs (id, query, created_at) VALUES (?, ?, datetime('now', '-120 days'))").run('old', 'old query');
    db.prepare("INSERT INTO search_logs (id, query, created_at) VALUES (?, ?, datetime('now', '-30 days'))").run('new', 'new query');
    expect(pruneSearchLogs(db)).toBe(1);
    expect((db.prepare('SELECT id FROM search_logs').all() as Array<{id:string}>).map(x=>x.id)).toEqual(['new']);
  });

  it('does not store an all-redacted query and safely stores ordinary terms', () => {
    recordSearchLog(db, 'owner@example.com', 2);
    recordSearchLog(db, 'espresso machine', 4);
    const rows = db.prepare('SELECT query, results_count FROM search_logs').all() as Array<{query:string;results_count:number}>;
    expect(rows).toEqual([{ query: 'espresso machine', results_count: 4 }]);
  });
});
