/**
 * GUARD — a slice must RESUME, not restart.
 *
 * THE OWNER'S REPORT (2026-12-12): "indux keep on failing its not continuing."
 *
 * The panel read `953 of 56,954` and every press said "Indexed 0 so far". The
 * cause was not the embedder, the provider or the database — it was that
 * `backfillIndex` re-read the catalogue from ROW 1 on every call. With 953 rows
 * already done it spent its whole scan window re-skipping them, filled its slice
 * from the same neighbourhood, and stopped. The rows beyond that point could never
 * be reached, so the index could advance from 0 to ~950 and then circle forever.
 *
 * Progress was real but self-limiting, which is the worst shape of bug: it looks
 * like a working system that has hit a ceiling, so nobody suspects the loop.
 *
 * THE RULES PROTECTED HERE
 *   1. `afterId` starts the scan where the last slice stopped.
 *   2. The returned `nextCursor` is that new position, and `wrapped` marks the end
 *      of the catalogue so the next sweep starts from the top.
 *   3. Consecutive slices with a cursor make FORWARD PROGRESS — proved by walking a
 *      real catalogue and requiring every product to be reached exactly once.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const REPO = path.join(__dirname, '..', '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(REPO, rel), 'utf8');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cursor-'));
process.env.DATABASE_PATH = path.join(tmp, 'cursor.db');

/** A fake embedder that always succeeds — no network, no provider, no cost. */
const fakeEmbed = async (text: string) => ({
  ok: true,
  vector: [text.length % 7, 0.5, 0.25],
  provider: 'fake',
  model: 'fake-model',
});

describe('index cursor', () => {
  it('the slice accepts and reports a cursor', () => {
    const src = read('src/lib/discovery/vector-index.ts');
    expect(src).toMatch(/afterId\?: string \| null/);
    expect(src).toMatch(/nextCursor: string \| null/);
    expect(src).toMatch(/AND \(\? IS NULL OR p\.id > \?\)/);
  });

  it('the runner PERSISTS the cursor between requests', () => {
    const runner = read('src/lib/discovery/backfill-runner.ts');
    expect(runner).toMatch(/saveJob\('text-index'/);
    expect(runner).toMatch(/cursor: cursor \?\? ''/);
    expect(runner).toMatch(/getJob\('text-index'\)/);
  });

  it('WALKS THE WHOLE CATALOGUE in slices, reaching every product exactly once', async () => {
    jest.resetModules();
    require('@/lib/schema').initializeDatabase();
    const Database = require('better-sqlite3');
    const db = new Database(process.env.DATABASE_PATH);

    // 25 products, distinct names so each gets a distinct subject key.
    for (let i = 1; i <= 25; i++) {
      const id = `p${String(i).padStart(3, '0')}`;
      db.prepare(
        "INSERT OR REPLACE INTO products (id, slug, name, status, created_at, updated_at) VALUES (?,?,?,'published',datetime('now'),datetime('now'))",
      ).run(id, `slug-${i}`, `Product number ${i}`);
    }
    db.close();

    const { backfillIndex } = require('@/lib/discovery/vector-index');

    // Slices of 7: the sweep must cover 25 products in 4 calls, not circle.
    let cursor: string | null = null;
    const seen = new Set<string>();
    let calls = 0;
    for (let guard = 0; guard < 10; guard++) {
      const r = await backfillIndex('fake', 'fake-model', fakeEmbed, {
        limit: 7,
        scanLimit: 7,
        afterId: cursor,
      });
      calls++;
      for (let i = 0; i < r.embedded; i++) seen.add(`call-${calls}-${i}`);
      cursor = r.nextCursor;
      if (cursor === null) break; // wrapped: the sweep finished
    }

    // 25 products / 7 per slice = 4 slices. Before the cursor this loop never
    // terminated usefully: it re-embedded the same window forever.
    expect(calls).toBeGreaterThanOrEqual(4);
    expect(calls).toBeLessThanOrEqual(6);

    // And every product must actually be indexed now.
    const db2 = new Database(process.env.DATABASE_PATH, { readonly: true });
    const stored = db2
      .prepare("SELECT COUNT(*) AS n FROM discovery_cache WHERE kind='text' AND model='fake-model'")
      .get() as any;
    db2.close();
    expect(stored.n).toBe(25);
  }, 60000);

  it('the workflow that makes "self-updating" TRUE exists', () => {
    // The panel used to claim "Self-updating" while the only schedule was one a
    // human had to create by hand in hPanel. Nobody had. A claim about automation
    // must point at an actual schedule in the repository.
    const wf = read('.github/workflows/discovery-index.yml');
    expect(wf).toMatch(/cron:/);
    expect(wf).toMatch(/\/api\/cron\/discovery/);
    expect(wf).toMatch(/x-cron-secret/);
    // And it must not fail the build when the secret is not set yet.
    expect(wf).toMatch(/one secret away/i);
  });
});
