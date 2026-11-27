/**
 * UNIT Y2 — NO DB WRITES AT BUILD TIME (owner-authorized hotfix, 2026-09-28).
 *
 * THE HOST FAILURE (four consecutive failed builds since W, 1f84c2bc first):
 * /sitemap.xml is PRERENDERED AT BUILD TIME (it sits in .next/prerender-manifest.json),
 * so next build executes sitemap() -> ensureDbReady() -> the full boot chain.
 * W's reconciliation is the FIRST UNCONDITIONAL DB-WRITE in that path (every
 * pre-W boot statement was a try/catch-swallowed no-op or count-guarded seed),
 * so the first W build attempted to write the LIVE PROD DATABASE from the
 * build process and the build died. Local builds survived (writable local DB
 * — data/alaya.db demonstrably flipped 48 -> 59 rows during a local build);
 * the host build environment cannot write the serving DB.
 *
 * THE FIX (removes the class, does not guess the sub-cause):
 *  1. sitemap.ts goes force-dynamic — next build never executes it; it
 *     regenerates per request (the hcdn edge no-stores everything anyway,
 *     TASK 11 verdict, so nothing is lost).
 *  2. applyCategoryTaxonomy NO-OPS LOUDLY under NEXT_PHASE=phase-production-build:
 *     the reconciliation is a RUNTIME-boot migration. Never silent — the skip
 *     prints its reason. One guard, THE ONE place, covering every call site.
 *
 * RED-FIRST: before the fix, (a) the guard test fails because the
 * reconciliation STILL WRITES under the build phase, and (b) the manifest
 * test fails because the last build DID prerender /sitemap.xml.
 */
import Database from 'better-sqlite3';
import os from 'os';
import fs from 'fs';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = os.tmpdir() + `/alaya-y2-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({
  v4: () => `y2-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
}));

function prodShapedDb(): Database.Database {
  const db = new Database(tmpDbPath + '-' + Math.random().toString(36).slice(2));
  db.exec(`
    CREATE TABLE categories (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE,
      description TEXT DEFAULT '', image TEXT DEFAULT '', parent_id TEXT,
      sort_order INTEGER DEFAULT 0, is_featured INTEGER DEFAULT 0,
      seo_title TEXT DEFAULT '', seo_description TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (parent_id) REFERENCES categories(id) ON DELETE SET NULL
    );
  `);
  const ins = db.prepare(
    `INSERT INTO categories (id, name, slug, parent_id, sort_order, is_featured) VALUES (?, ?, ?, ?, ?, ?)`,
  );
  ins.run('m-home', 'Home', 'home', null, 1, 1);
  ins.run('s-kitchen', 'Kitchen', 'kitchen', 'm-home', 1, 0);
  return db;
}

const snap = (db: Database.Database) =>
  JSON.stringify(db.prepare('SELECT slug, parent_id, sort_order FROM categories ORDER BY slug').all());

afterAll(() => { try { fs.unlinkSync(tmpDbPath); } catch {} });

describe('UNIT Y2 — the reconciliation never writes during the build phase', () => {
  test('NEXT_PHASE=phase-production-build: the prod-shaped DB is untouched AND the deferral is LOUD (never silent)', async () => {
    const db = prodShapedDb();
    const before = snap(db);
    const warnings: string[] = [];
    const origWarn = console.warn;
    console.warn = (...args: any[]) => { warnings.push(args.join(' ')); };
    try {
      process.env.NEXT_PHASE = 'phase-production-build';
      const { applyCategoryTaxonomy } = await import('@/lib/category-taxonomy');
      applyCategoryTaxonomy(db);
    } finally {
      console.warn = origWarn;
      delete process.env.NEXT_PHASE;
    }
    expect(snap(db)).toBe(before); // NO writes at build time — the class is removed
    expect(warnings.some((w) => w.includes('category-taxonomy') && w.includes('build'))).toBe(true);
  });

  test('outside the build phase the reconciliation applies normally (non-regression)', async () => {
    const db = prodShapedDb();
    delete process.env.NEXT_PHASE;
    const { applyCategoryTaxonomy } = await import('@/lib/category-taxonomy');
    applyCategoryTaxonomy(db);
    const mains = db.prepare('SELECT COUNT(*) n FROM categories WHERE parent_id IS NULL').get() as any;
    expect(mains.n).toBeGreaterThanOrEqual(14); // 13 new + home + kitchen... (kitchen re-parents under home)
    const home = db.prepare('SELECT parent_id FROM categories WHERE slug = ?').get('home') as any;
    expect(home.parent_id).not.toBeNull(); // demoted
  });

  test('a build-time guard test must never depend on call order: guard sits INSIDE applyCategoryTaxonomy (the ONE place)', async () => {
    const src = fs.readFileSync('src/lib/category-taxonomy.ts', 'utf8');
    expect(src).toMatch(/NEXT_PHASE/);
    expect(src).toMatch(/phase-production-build/);
    // the guard must be the first thing the function does, not a caller's job:
    const fn = src.slice(src.indexOf('export function applyCategoryTaxonomy'));
    const guardPos = fn.indexOf('phase-production-build');
    const firstStatement = fn.indexOf('const ensure');
    expect(guardPos).toBeGreaterThan(-1);
    expect(guardPos).toBeLessThan(firstStatement);
  });
});

describe('UNIT Y2 — the DB-reading sitemap is never prerendered at build time', () => {
  test('the sitemap route carries force-dynamic (source pin) and the built manifest excludes /sitemap.xml', async () => {
    // 2026-11-27: the list moved to src/lib/sitemap-entries.ts so it can be
    // SHARDED (2 lakh products), and the runtime file became a route handler.
    // The pin follows the file that the build can actually execute.
    const src = fs.readFileSync('src/app/sitemap.xml/route.ts', 'utf8');
    expect(src).toMatch(/export const dynamic = 'force-dynamic'/);
    // behavioural pin against the REAL build output (exists after any build):
    if (fs.existsSync('.next/prerender-manifest.json')) {
      const manifest = JSON.parse(fs.readFileSync('.next/prerender-manifest.json', 'utf8'));
      const routes = Object.keys(manifest.routes || {});
      expect(routes).not.toContain('/sitemap.xml'); // RED before the fix: the old manifest lists it
    } else {
      console.log('Y2 NAMED GAP: no .next/prerender-manifest.json on disk — run npm run build to activate the behavioural half of this pin.');
    }
  });
});
