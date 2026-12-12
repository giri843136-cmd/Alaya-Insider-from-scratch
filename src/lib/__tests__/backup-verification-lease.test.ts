import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  BACKUP_VERIFY_LEASE_MS,
  createBackupVerificationLease,
} from '@/lib/backup-verify';

describe('atomic backup verification lease', () => {
  let directory: string;
  let file: string;
  let workerADb: Database.Database;
  let workerBDb: Database.Database;
  let now: number;

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-backup-lease-'));
    file = path.join(directory, 'shared.db');
    workerADb = new Database(file);
    workerBDb = new Database(file);
    workerADb.pragma('busy_timeout = 5000');
    workerBDb.pragma('busy_timeout = 5000');
    now = 1_000_000;
  });

  afterEach(() => {
    workerADb.close();
    workerBDb.close();
    fs.rmSync(directory, { recursive: true, force: true });
  });

  it('allows only one of two independent workers to acquire the same live lease', () => {
    const workerA = createBackupVerificationLease(workerADb, () => now, () => 'worker-a-token');
    const workerB = createBackupVerificationLease(workerBDb, () => now, () => 'worker-b-token');

    expect(workerA.acquire()).toBe('worker-a-token');
    expect(workerB.acquire()).toBeNull();

    // A worker without the owner token cannot clear another process's lock.
    workerB.release('not-the-owner');
    expect(workerB.acquire()).toBeNull();

    workerA.release('worker-a-token');
    expect(workerB.acquire()).toBe('worker-b-token');
  });

  it('does not let an expired owner release the newer worker lease', () => {
    const workerA = createBackupVerificationLease(workerADb, () => now, () => 'expired-worker');
    const workerB = createBackupVerificationLease(workerBDb, () => now, () => 'current-worker');

    expect(workerA.acquire()).toBe('expired-worker');
    now += BACKUP_VERIFY_LEASE_MS + 1;
    expect(workerB.acquire()).toBe('current-worker');

    // The old process finally finishes after its lease expired. Its stale
    // token must not delete the fresh lease owned by worker B.
    workerA.release('expired-worker');
    expect(workerA.acquire()).toBeNull();
  });

  it('uses a shared, conditional SQL upsert rather than a read-then-write lease', () => {
    const source = fs.readFileSync(path.join(process.cwd(), 'src/lib/backup-verify.ts'), 'utf8');
    expect(source).toContain('ON CONFLICT(singleton) DO UPDATE SET');
    expect(source).toContain('WHERE backup_verification_leases.lease_until <= ?');
    expect(source).toContain('RETURNING lease_token');
    expect(source).toContain('DELETE FROM backup_verification_leases WHERE singleton = 1 AND lease_token = ?');

    const pgSchema = fs.readFileSync(path.join(process.cwd(), 'db/postgres/schema.sql'), 'utf8');
    const migration = fs.readFileSync(
      path.join(process.cwd(), 'supabase/migrations/20261128130000_atomic_backup_verification_lease.sql'),
      'utf8',
    );
    expect(pgSchema).toContain('create table if not exists "backup_verification_leases"');
    expect(pgSchema).toContain('"lease_until" bigint not null');
    expect(migration).toContain('alter table public.backup_verification_leases enable row level security');
    expect(migration).toContain('revoke all on table public.backup_verification_leases from anon, authenticated');
  });
});
