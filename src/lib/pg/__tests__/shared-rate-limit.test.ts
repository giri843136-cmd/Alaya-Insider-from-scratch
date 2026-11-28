import fs from 'node:fs';
import path from 'node:path';
import { createPersistentRateLimiter } from '@/lib/rate-limit';
import { createPgDatabase } from '../db-shim';
import { closeBridge } from '../sync-bridge';

jest.setTimeout(120_000);

describe('PostgreSQL rate limits are shared between worker instances', () => {
  let workerA: ReturnType<typeof createPgDatabase>;
  let workerB: ReturnType<typeof createPgDatabase>;
  let now: number;

  beforeAll(() => {
    workerA = createPgDatabase({ mode: 'pglite' });
    // A second shim instance represents another application worker connected
    // to the same persistent Postgres database. The SQL upsert, not a JS Map,
    // owns the shared counter.
    workerB = createPgDatabase();
  });

  afterAll(async () => {
    await closeBridge();
  });

  beforeEach(() => {
    workerA.exec('DROP TABLE IF EXISTS api_rate_limits');
    now = 1_000_000;
  });

  it('uses one database-backed limiter for every backend and keeps buckets server-only', () => {
    const source = fs.readFileSync(path.join(process.cwd(), 'src/lib/rate-limit.ts'), 'utf8');
    const pgSchema = fs.readFileSync(path.join(process.cwd(), 'db/postgres/schema.sql'), 'utf8');
    const migration = fs.readFileSync(
      path.join(process.cwd(), 'supabase/migrations/20261128120000_shared_api_rate_limits.sql'),
      'utf8',
    );
    expect(source).toContain('const db = getDb()');
    expect(source).toContain('createPersistentRateLimiter(db)');
    expect(source).toContain('Fail closed');
    expect(source).not.toContain('localStore');
    expect(source).not.toContain("DB_BACKEND || 'sqlite'");
    expect(pgSchema).toContain('create table if not exists "api_rate_limits"');
    expect(pgSchema).toContain('"reset_at" bigint not null');
    expect(pgSchema).toContain('idx_api_rate_limits_reset_at');
    expect(migration).toContain('alter table public.api_rate_limits enable row level security');
    expect(migration).toContain('revoke all on table public.api_rate_limits from anon, authenticated');
  });

  it('shares an atomic fixed-window counter across independent database wrappers', () => {
    const limiterA = createPersistentRateLimiter(workerA, () => now);
    const limiterB = createPersistentRateLimiter(workerB, () => now);

    expect(limiterA('login:198.51.100.7', 2, 60_000)).toEqual({ allowed: true, remaining: 1 });
    expect(limiterB('login:198.51.100.7', 2, 60_000)).toEqual({ allowed: true, remaining: 0 });
    expect(limiterA('login:198.51.100.7', 2, 60_000)).toEqual({ allowed: false, remaining: 0 });
  });

  it('starts a fresh shared window after expiry', () => {
    const limiterA = createPersistentRateLimiter(workerA, () => now);
    const limiterB = createPersistentRateLimiter(workerB, () => now);

    limiterA('contact:198.51.100.8', 1, 1_000);
    expect(limiterB('contact:198.51.100.8', 1, 1_000).allowed).toBe(false);
    now += 1_001;
    expect(limiterB('contact:198.51.100.8', 1, 1_000)).toEqual({ allowed: true, remaining: 0 });
  });

  it('stores only hashed bucket identifiers', () => {
    const limiter = createPersistentRateLimiter(workerA, () => now);
    limiter('upload:203.0.113.42', 5, 60_000);
    const rows = workerB.prepare('SELECT bucket_hash FROM api_rate_limits').all() as Array<{ bucket_hash: string }>;
    expect(rows).toHaveLength(1);
    expect(rows[0].bucket_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(rows)).not.toContain('203.0.113.42');
    expect(JSON.stringify(rows)).not.toContain('upload');
  });
});
