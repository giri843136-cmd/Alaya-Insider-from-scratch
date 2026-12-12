import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createPersistentRateLimiter } from '@/lib/rate-limit';

describe('shared persistent rate limiting', () => {
  let directory: string;
  let file: string;
  let writerDb: Database.Database;
  let readerDb: Database.Database;
  let now: number;

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-rate-limit-'));
    file = path.join(directory, 'shared.db');
    writerDb = new Database(file);
    readerDb = new Database(file);
    writerDb.pragma('busy_timeout = 5000');
    readerDb.pragma('busy_timeout = 5000');
    now = 1_000_000;
  });

  afterEach(() => {
    writerDb.close();
    readerDb.close();
    fs.rmSync(directory, { recursive: true, force: true });
  });

  it('shares an atomic counter across two independent database connections', () => {
    const workerA = createPersistentRateLimiter(writerDb, () => now);
    const workerB = createPersistentRateLimiter(readerDb, () => now);
    expect(workerA('login:198.51.100.7', 2, 60_000)).toEqual({ allowed: true, remaining: 1 });
    expect(workerB('login:198.51.100.7', 2, 60_000)).toEqual({ allowed: true, remaining: 0 });
    expect(workerA('login:198.51.100.7', 2, 60_000)).toEqual({ allowed: false, remaining: 0 });
  });

  it('starts a new fixed window after the previous bucket expires', () => {
    const workerA = createPersistentRateLimiter(writerDb, () => now);
    const workerB = createPersistentRateLimiter(readerDb, () => now);
    workerA('contact:198.51.100.8', 1, 1_000);
    expect(workerB('contact:198.51.100.8', 1, 1_000).allowed).toBe(false);
    now += 1_001;
    expect(workerB('contact:198.51.100.8', 1, 1_000)).toEqual({ allowed: true, remaining: 0 });
  });

  it('stores only a digest of the bucket key, not the source IP or route key', () => {
    const limiter = createPersistentRateLimiter(writerDb, () => now);
    limiter('upload:203.0.113.42', 5, 60_000);
    const rows = writerDb.prepare('SELECT bucket_hash FROM api_rate_limits').all() as Array<{ bucket_hash: string }>;
    expect(rows).toHaveLength(1);
    expect(rows[0].bucket_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(rows)).not.toContain('203.0.113.42');
    expect(JSON.stringify(rows)).not.toContain('upload');
  });
});
