/**
 * UNIT A (owner, 2026-09-25): the slash + tombstone URL contract, as an
 * AUTOMATED test — not a scratch harness. The scratch harness proved the
 * behavior once but cross-wired two runs (an orphaned server from a prior run
 * answered its curls); a contract that can silently lie is not a contract.
 *
 * This suite boots the REAL Next server (real next.config.mjs + real
 * middleware, the pair that production runs) against a throwaway SQLite DB,
 * then asserts the URL matrix over HTTP. Redirects are NEVER followed
 * (redirect: 'manual') so a 308 can never masquerade as the status behind it.
 *
 * THE CONTRACT (owner ruling 2026-09-25):
 *  1. LIVE slug:   slash form 308 → Location == plain form; plain form 200.
 *  2. PURGED slug: EVERY variant (plain, trailing slash, upper case,
 *     percent-encoded, query string) is 410 — and NONE of them 308s, because
 *     a 308 on a purged slug would leak the live form of a dead URL.
 *  3. NEVER-EXISTED slug: plain 404, slash 308. The asymmetry with the purged
 *     case is DELIBERATE (live navigation keeps Next's canonical redirect;
 *     only tombstones answer Gone at every variant) and is asserted here.
 *  4. If ANYTHING is already listening on the test port, the suite FAILS
 *     LOUDLY before asserting anything — the false-green failure mode the
 *     scratch harness hit.
 *
 * History: assertions 2 (trailing-slash variant) and 3's slash form cannot
 * both hold before 03ee764 — Next's built-in trailing-slash 308 fired BEFORE
 * middleware, so /product/<purged-slug>/ redirected (leaking the live form of
 * a dead URL). The red run against the 9ae46d7 tree is pasted in the ledger.
 *
 * CONVENTION NOTE: env (DATABASE_PATH etc.) is set at MODULE SCOPE, before
 * any dynamic import — src/lib/db.ts captures the path at module load, and a
 * jiti-side second module graph read it too late (the DDL briefly landed in
 * data/alaya.db; cleaned and re-verified). The jest-registry import is the
 * only graph the suite drives.
 */
import { spawn, execFileSync, type ChildProcess } from 'child_process';
import fs from 'fs';
import net from 'net';
import os from 'os';
import path from 'path';

jest.setTimeout(180_000);

const PORT = 3271;
const BASE = `http://127.0.0.1:${PORT}`;
const LIVE_SLUG = 'contract-live-row';
const PURGED_SLUG = 'contract-purged-row';
const NEVER_SLUG = 'contract-never-row';

const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-contract-'));
const tmpDbPath = path.join(scratchDir, 'contract.db');

// Repo convention (every guard suite): env BEFORE any db-touching import runs.
process.env.AUTH_SECRET = 'contract-secret-0123456789abcdef';
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'contract-admin-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({
  v4: () => `u-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
}));

function assertPortFree(port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const probe = net.connect({ port, host: '127.0.0.1' });
    probe.once('connect', () => {
      probe.destroy();
      reject(
        new Error(
          `CONTRACT REFUSED: port ${port} is already in use — an orphaned server ` +
            `(or another run of this suite) is listening. Asserting against a stranger ` +
            `is how the scratch harness produced a false green. Kill the holder first.`,
        ),
      );
    });
    probe.once('error', () => resolve());
  });
}

function killTree(pid: number) {
  if (process.platform === 'win32') {
    // Windows: child.kill() only reaches the shell wrapper; the node server
    // survives — the exact mechanism behind the orphaned-server false green.
    try {
      execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    } catch {
      /* already gone */
    }
  } else {
    try {
      process.kill(-pid, 'SIGKILL');
    } catch {
      /* already gone */
    }
  }
}

// This suite boots `next start`, which only exists after a production
// build. In a fresh checkout there is no .next/BUILD_ID and the server can
// never come up — the old behaviour was 90s of probes then 8 misleading
// failures. Skip loudly instead, and run whenever a build is present.
const hasProductionBuild = fs.existsSync(path.join(process.cwd(), '.next', 'BUILD_ID'));
const contractDescribe = hasProductionBuild ? describe : describe.skip;

contractDescribe('UNIT A: slash + tombstone URL contract (real server, real config)', () => {
  let server: ChildProcess | undefined;

  beforeAll(async () => {
    await assertPortFree(PORT);

    // Real schema module through the JEST registry (same graph the suites
    // that pass use) → DDL matches production, DB_PATH reads the env above.
    const { initializeDatabase, seedRoles, seedAdmin } = await import('@/lib/schema');
    initializeDatabase();
    seedRoles();
    seedAdmin();

    const Database = require('better-sqlite3');
    const db = new Database(tmpDbPath);
    db.prepare(
      `INSERT INTO products (id, name, slug, status, primary_image, india_affiliate_url)
       VALUES ('c-live', 'Contract Live Row', ?, 'published', '/images/c/none.jpg', 'https://www.amazon.in/dp/CLIVE?tag=alayainsider-21')`,
    ).run(LIVE_SLUG);
    db.prepare(
      `INSERT INTO products (id, name, slug, status, primary_image, india_affiliate_url)
       VALUES ('c-purge', 'Contract Purged Row', ?, 'published', '/images/c/none.jpg', 'https://www.amazon.in/dp/CPURGE?tag=alayainsider-21')`,
    ).run(PURGED_SLUG);
    // The tombstone is the URL-contract input; the purge transaction itself is
    // guarded by purge-semantics.guard.test.ts and is NOT this suite's subject.
    db.prepare(
      `INSERT INTO purged_products (product_id, slug, purged_at, clicks) VALUES ('c-purge', ?, datetime('now'), 0)`,
    ).run(PURGED_SLUG);
    db.prepare('DELETE FROM products WHERE id = ?').run('c-purge');
    db.close();

    server = spawn('npx', ['next', 'start', '-p', String(PORT)], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        NODE_ENV: 'production',
        DATABASE_PATH: tmpDbPath,
        AUTH_SECRET: 'contract-secret-0123456789abcdef',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: true, // npx is a .cmd shim on Windows
      detached: process.platform !== 'win32',
    });
    server.stderr!.on('data', () => {
      /* scratch noise; a boot failure surfaces as probe timeouts below */
    });

    for (let i = 0; i < 90; i++) {
      try {
        const r = await fetch(`${BASE}/api/products?limit=1`);
        if (r.status < 500) return;
      } catch {
        /* not up yet */
      }
      await new Promise((r) => setTimeout(r, 1000));
    }
    throw new Error('contract server did not come up in 90s');
  });

  afterAll(() => {
    if (server?.pid) killTree(server.pid);
    // Kill the tree BEFORE rm: on Windows the open DB handle blocks deletion.
    try {
      fs.rmSync(scratchDir, { recursive: true, force: true });
    } catch {
      /* tmp cleans itself */
    }
  });

  async function raw(url: string) {
    // Loopback-only test server bound to 127.0.0.1; no external network traffic.
    const res = await fetch(url, { redirect: 'manual' });
    return {
      status: res.status,
      location: res.headers.get('location'),
      rewrite: res.headers.get('x-middleware-rewrite'),
      robots: res.headers.get('x-robots-tag'),
    };
  }

  it('1. LIVE slug: slash form 308s to the plain form; plain form is 200', async () => {
    const slashed = await raw(`${BASE}/product/${LIVE_SLUG}/`);
    expect(slashed.status).toBe(308);
    expect(slashed.location).toBe(`/product/${LIVE_SLUG}`);
    const plain = await raw(`${BASE}/product/${LIVE_SLUG}`);
    expect(plain.status).toBe(200);
    expect(plain.rewrite).toBeNull();
  });

  it.each([
    [`/product/${PURGED_SLUG}`, 'plain'],
    [`/product/${PURGED_SLUG}/`, 'trailing slash'],
    [`/product/${PURGED_SLUG.toUpperCase()}`, 'upper case'],
    [`/product/${encodeURIComponent(PURGED_SLUG)}`, 'percent-encoded'],
    [`/product/${PURGED_SLUG}?utm_source=newsletter&id=7`, 'query string'],
  ])('2. PURGED slug %s (%s): 410 — and NEVER a redirect', async (v) => {
    const r = await raw(`${BASE}${v}`);
    // The redirect refusal is the point: a 308 on a purged slug leaks the
    // live form of a dead URL to every crawler that ever knew the page.
    expect([301, 302, 307, 308]).not.toContain(r.status);
    expect(r.status).toBe(410);
    expect(r.rewrite).toMatch(new RegExp(`/product/${PURGED_SLUG}/gone$`));
    expect(r.robots).toMatch(/noindex/i);
  });

  it('3. NEVER-EXISTED slug: plain 404, slash 308 — the deliberate asymmetry', async () => {
    const plain = await raw(`${BASE}/product/${NEVER_SLUG}`);
    expect(plain.status).toBe(404);
    expect(plain.rewrite).toBeNull();
    const slashed = await raw(`${BASE}/product/${NEVER_SLUG}/`);
    expect(slashed.status).toBe(308);
    expect(slashed.location).toBe(`/product/${NEVER_SLUG}`);
  });

  it('4. the suite refuses to assert against an occupied port (false-green guard)', async () => {
    // Prove the guard, not just claim it: occupy a port, expect the loud
    // refusal, then release it.
    const squatter = net.createServer();
    await new Promise<void>((r) => squatter.listen(PORT + 1, '127.0.0.1', r));
    try {
      await expect(assertPortFree(PORT + 1)).rejects.toThrow(/CONTRACT REFUSED/);
    } finally {
      await new Promise<void>((r) => squatter.close(() => r()));
    }
  });
});
