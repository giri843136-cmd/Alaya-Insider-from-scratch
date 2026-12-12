/**
 * A PRODUCTION BOOT NEVER SEEDS THE DEMO CATALOGUE — guard.
 *
 * Same owner report as unit-seed-once.guard.test.ts ("products come back after
 * a while"), different cause: a production host whose data/alaya.db was lost
 * or replaced boots against an empty catalogue. Before this change, that boot
 * silently created twenty demo products the owner had already removed.
 *
 * The contract: with NODE_ENV=production and no SEED_DEMO=1, an empty database
 * stays empty. SEED_DEMO=1 remains the explicit way to bring the demo rows back
 * (a demo box, a sales preview).
 */
const tmpDbPath = require('os').tmpdir() + `/alaya-seed-prod-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
process.env.DATABASE_PATH = tmpDbPath;
process.env.AUTH_SECRET = 'test-secret-value-0123456789abcdef';
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('uuid', () => ({
  v4: () => `u-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
}));

import getDb from '@/lib/db';
import { initializeDatabase } from '@/lib/schema';
import { seedDemoData } from '@/lib/seed-demo';

describe('seedDemoData in production', () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalSeedDemo = process.env.SEED_DEMO;

  beforeAll(() => {
    (process.env as any).NODE_ENV = 'production';
    delete process.env.SEED_DEMO;
    initializeDatabase();
  });

  afterAll(() => {
    (process.env as any).NODE_ENV = originalNodeEnv;
    if (originalSeedDemo === undefined) delete process.env.SEED_DEMO;
    else process.env.SEED_DEMO = originalSeedDemo;
  });

  it('leaves an empty production catalogue empty (no demo rows resurrected)', () => {
    seedDemoData();
    const n = (getDb().prepare('SELECT COUNT(*) AS n FROM products').get() as any).n;
    expect(n).toBe(0);
  });

  it('SEED_DEMO=1 is the explicit way back (demo box / preview)', () => {
    (process.env as any).SEED_DEMO = '1';
    getDb().prepare('DELETE FROM site_settings WHERE key = ?').run('demo_seed_completed');
    seedDemoData();
    const n = (getDb().prepare('SELECT COUNT(*) AS n FROM products').get() as any).n;
    expect(n).toBeGreaterThan(0);
    delete process.env.SEED_DEMO;
  });
});
