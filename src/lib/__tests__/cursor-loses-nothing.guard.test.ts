/**
 * GUARD — a slice must never STEP OVER a product it did not examine.
 *
 * THE BUG (owner, 2026-12-12, after the cursor was added): the first cron run
 * finished in forty seconds having reported progress, and the index did not move.
 *
 * `backfillIndex` scans a window of `scanLimit` rows to find `limit` that still need
 * vectors. When the window is much larger than the slice — 20,000 scanned, 100
 * embedded — the loop stops COLLECTING at 100 but has not walked the window. Taking
 * the window's LAST id as the resume point therefore set the cursor to row 20,000,
 * and every genuinely-missing row between the hundredth and the twenty-thousandth
 * was skipped permanently. The index could never complete, and it looked like the
 * embedder was refusing work.
 *
 * The first version of this guard used 25 products with a slice of 7 — a window and
 * a slice of the same size — which cannot show the bug at all. A test that cannot
 * fail is not a guard; this one uses a window far larger than the slice, which is
 * the production shape.
 *
 * THE RULE: every product in the catalogue must end up indexed, no matter how the
 * slice size and scan window are mismatched.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const REPO = path.join(__dirname, '..', '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(REPO, rel), 'utf8');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cursor2-'));
process.env.DATABASE_PATH = path.join(tmp, 'cursor2.db');

const fakeEmbed = async (text: string) => ({
  ok: true,
  vector: [text.length % 5, 0.5],
  provider: 'fake2',
  model: 'fake-model-2',
});

describe('a slice steps over nothing', () => {
  it('the cursor is the last row EXAMINED, not the end of the scanned window', () => {
    const src = read('src/lib/discovery/vector-index.ts');
    expect(src).toMatch(/let lastExamined: string \| null = null/);
    expect(src).toMatch(/lastExamined = row\.id/);
    expect(src).toMatch(/const lastRow = lastExamined/);
    // The regression: resuming from `rows[rows.length - 1]`.
    expect(src).not.toMatch(/const lastRow = rows\.length > 0 \? \(rows\[rows\.length - 1\]/);
  });

  it('INDEXES ALL 400 PRODUCTS through a window SMALLER than the catalogue', async () => {
    jest.resetModules();
    require('@/lib/schema').initializeDatabase();
    const Database = require('better-sqlite3');
    const db = new Database(process.env.DATABASE_PATH);
    for (let i = 1; i <= 400; i++) {
      const id = `q${String(i).padStart(3, '0')}`;
      db.prepare(
        "INSERT OR REPLACE INTO products (id, slug, name, status, created_at, updated_at) VALUES (?,?,?,'published',datetime('now'),datetime('now'))",
      ).run(id, `s-${i}`, `Catalogue item ${i}`);
    }
    db.close();

    const { backfillIndex } = require('@/lib/discovery/vector-index');

    // THE PRODUCTION SHAPE, reproduced exactly: the catalogue (400) is LARGER than
    // the scan window (300), and the slice (5) is far smaller than either.
    //
    // The first version of this test had 120 products behind a 300-row window, so
    // the window always reached the end, `wrapped` was always true, and the run
    // restarted from the top each time — which hid the bug completely. A window that
    // does NOT cover the catalogue is what makes the jump visible, and it is the
    // real shape on a 57,000-product catalogue.
    let cursor: string | null = null;
    for (let round = 0; round < 200; round++) {
      const r = await backfillIndex('fake2', 'fake-model-2', fakeEmbed, {
        limit: 5,
        scanLimit: 300,
        afterId: cursor,
      });
      cursor = r.nextCursor;
      if (cursor === null && r.embedded === 0) break;
    }

    const db2 = new Database(process.env.DATABASE_PATH, { readonly: true });
    const stored = db2
      .prepare("SELECT COUNT(*) AS n FROM discovery_cache WHERE kind='text' AND model='fake-model-2'")
      .get() as any;
    db2.close();

    // Every single product, with none stepped over.
    expect(stored.n).toBe(400);
  }, 120000);
});
