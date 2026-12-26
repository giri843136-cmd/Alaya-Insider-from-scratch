/**
 * GUARD — a refused slice must surface Google's own wait, so the press can wait
 * for the real quota window instead of hammering the same minute.
 *
 * The previous panel waited a flat 4 s between refused rounds and gave up after
 * 10 of them, so a catalogue that indexes 100 products per minute looked frozen
 * after one successful batch. The runner now carries the provider's named delay
 * out ("Google asks for 47s" -> 47,000 ms) so the press can wait for the actual
 * window to refill.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

describe('a fully-refused slice carries the delay it was given', () => {
  it('names the retry delay, makes one batch attempt, and stays honestly incomplete', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'discovery-retry-delay-'));
    const prevDb = process.env.DATABASE_PATH;
    const prevKey = process.env.GEMINI_API_KEY;
    const origFetch = global.fetch;

    process.env.DATABASE_PATH = path.join(tmp, 'retry.db');
    process.env.GEMINI_API_KEY = 'AIzaSyTestRetryDelayKey01';

    let fetchCalls = 0;
    global.fetch = jest.fn(async () => {
      fetchCalls += 1;
      return new Response(
        JSON.stringify({ error: { details: [{ retryDelay: '47s' }] } }),
        { status: 429, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    try {
      jest.resetModules();
      require('@/lib/schema').initializeDatabase();
      const { closeDb } = require('@/lib/db');
      const Database = require('better-sqlite3');
      const raw = new Database(process.env.DATABASE_PATH);
      const ins = raw.prepare(
        "INSERT INTO products (id, slug, name, status, created_at, updated_at) VALUES (?,?,?,'published',datetime('now'),datetime('now'))",
      );
      for (let i = 1; i <= 250; i += 1) {
        ins.run(`rd-${String(i).padStart(4, '0')}`, `rd-slug-${i}`, `Retry delay item ${i}`);
      }
      raw.close();

      const { backfillEverything } = require('@/lib/discovery/backfill-runner');

      const budgetMs = 700;
      const run = await backfillEverything({ budgetMs });
      // One batch attempt, honestly refused; the run must report Google's own
      // delay so the panel waits for the real window — not a guess.
      expect(run.text.throttled).toBeGreaterThan(0);
      expect(run.retryAfterMs).toBe(47_000);
      expect(run.complete).toBe(false);
      expect(fetchCalls).toBe(1);
      expect(run.resumeAfter).toBeGreaterThan(Date.now());
      const next = await backfillEverything({ budgetMs });
      expect(next.resumeAfter).toBe(run.resumeAfter);
      expect(next.text.rounds).toBe(0);
      expect(fetchCalls).toBe(1);

      closeDb();
    } finally {
      global.fetch = origFetch;
      if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = prevKey;
      if (prevDb === undefined) delete process.env.DATABASE_PATH;
      else process.env.DATABASE_PATH = prevDb;
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }, 15_000);
});
