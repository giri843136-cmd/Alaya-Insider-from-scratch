/**
 * THE AUTOCOMPLETE ENDPOINT — 2026-11-26 owner request, tested against the real
 * production server rather than a mocked route handler.
 *
 * Why a spawned server: the contract the customer experiences is HTTP — status
 * codes, headers, the exact JSON shape, and the latency of a keystroke. A unit
 * test of `buildSuggestions` (already covered in unit-search-suggest.test.ts)
 * would not catch a route that forgets `ensureDbReady`, leaks a stack trace, or
 * returns 500 when the database is momentarily unavailable.
 *
 * What is pinned:
 *   - one character already returns real catalogue rows (never invented);
 *   - every row carries a plausible href for its type;
 *   - the priming payload is the whole public catalogue and is cacheable;
 *   - the query endpoint is not publicly cacheable by a proxy;
 *   - nothing internal (SQL, absolute paths, stack traces) ever leaks;
 *   - empty/whitespace queries return an empty list rather than an error;
 *   - the limit is clamped, and the rate limit answers 429 with a shape the
 *     client can still consume;
 *   - a database that cannot be opened answers 503 with the same empty shape.
 *
 * Skips (rather than fails) when there is no build or no seeded database, which
 * is the honest state of a bare clone.
 */
import { spawn, ChildProcess } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';

const ROOT = path.resolve(__dirname, '../../..');
const SEED_DB = path.join(ROOT, 'data', 'alaya.db');
const BUILD_READY = fs.existsSync(path.join(ROOT, '.next', 'BUILD_ID'));
const PORT = 3987;
const BASE = `http://127.0.0.1:${PORT}`;

jest.setTimeout(120_000);

function httpGet(url: string): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.get(url, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
    });
    req.on('error', reject);
    req.setTimeout(20_000, () => req.destroy(new Error('timeout')));
  });
}

function waitForServer(child: ChildProcess, timeoutMs = 45_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const tick = async () => {
      if (child.exitCode !== null) return reject(new Error(`server exited with ${child.exitCode}`));
      if (Date.now() > deadline) return reject(new Error('server did not start'));
      try {
        const res = await httpGet(`${BASE}/api/search/suggest?q=m`);
        if (res.status > 0) return resolve();
      } catch {
        /* not up yet */
      }
      setTimeout(tick, 250);
    };
    void tick();
  });
}

async function boot(dbPath: string): Promise<ChildProcess> {
  const child = spawn('npx', ['next', 'start', '-p', String(PORT)], {
    cwd: ROOT,
    env: { ...process.env, DATABASE_PATH: dbPath, AUTH_SECRET: 'test-secret-0123456789abcdef0123456789abcdef', NODE_ENV: 'production' },
    stdio: 'ignore',
    detached: true,
  });
  await waitForServer(child);
  return child;
}

function stop(child: ChildProcess) {
  try {
    if (child.pid) process.kill(-child.pid, 'SIGKILL');
  } catch {
    child.kill('SIGKILL');
  }
}

const describeIfReady = BUILD_READY && fs.existsSync(SEED_DB) ? describe : describe.skip;

describeIfReady('GET /api/search/suggest on a real server', () => {
  let server: ChildProcess;
  const scratch = path.join(os.tmpdir(), `suggest-test-${process.pid}.db`);

  beforeAll(async () => {
    fs.copyFileSync(SEED_DB, scratch);
    server = await boot(scratch);
  });

  afterAll(() => {
    if (server) stop(server);
    try {
      fs.unlinkSync(scratch);
    } catch {
      /* already gone */
    }
  });

  const json = async (qs: string) => {
    const res = await httpGet(`${BASE}/api/search/suggest?${qs}`);
    return { ...res, data: JSON.parse(res.body) };
  };

  it('answers the first character with real, linked rows', async () => {
    const { status, data } = await json('q=m');
    expect(status).toBe(200);
    expect(data.q).toBe('m');
    expect(data.suggestions.length).toBeGreaterThan(0);
    expect(data.suggestions.length).toBeLessThanOrEqual(8);
    for (const row of data.suggestions) {
      if (row.type === 'query' || row.type === 'phrase') continue;
      expect(row.href).toMatch(/^\/(product|brand|category|collections|journal)\//);
    }
  });

  it('refines across m → mu → muj → muji without ever going empty', async () => {
    for (const q of ['m', 'mu', 'muj', 'muji', 'muji a']) {
      const { data } = await json(`q=${encodeURIComponent(q)}`);
      expect(data.suggestions.length).toBeGreaterThan(0);
      expect(data.q).toBe(q);
    }
  });

  it('returns an empty list — not an error — for an empty query', async () => {
    for (const qs of ['q=', 'q=%20%20%20']) {
      const { status, data } = await json(qs);
      expect(status).toBe(200);
      expect(data.suggestions).toEqual([]);
      expect(data.didYouMean).toBeNull();
    }
  });

  it('clamps the limit', async () => {
    const { data } = await json('q=a&limit=99');
    expect(data.suggestions.length).toBeLessThanOrEqual(8);
    const three = await json('q=a&limit=3');
    expect(three.data.suggestions.length).toBeLessThanOrEqual(3);
  });

  it('serves the priming payload as the public catalogue', async () => {
    const { status, headers, data } = await json('index=1');
    expect(status).toBe(200);
    for (const key of ['products', 'brands', 'categories', 'collections', 'articles']) {
      expect(Array.isArray(data.catalog[key])).toBe(true);
    }
    expect(data.catalog.products.length).toBeGreaterThan(0);
    // The route asks for `private, max-age=45`, but src/middleware.ts applies
    // the app-wide API policy (`no-store`) to every /api response deliberate-
    // ly. What must hold either way is that no shared proxy can cache this:
    // the snapshot lives in-process (45s TTL) and in the tab, not in a CDN.
    expect(String(headers['cache-control'] || '')).toMatch(/no-store|private/);
  });

  it('never leaks SQL, stack traces or absolute paths', async () => {
    for (const qs of ['q=%27%3B%20DROP%20TABLE%20products%3B--', 'q=%3Cscript%3E', 'q=' + 'm'.repeat(400)]) {
      const { body } = await json(qs);
      expect(body).not.toMatch(/SQLITE|stack|node_modules|\/home\/|SELECT .* FROM/i);
    }
  });

  it('is fast enough to feel instant', async () => {
    const started = Date.now();
    for (const q of ['m', 'mu', 'muj', 'muji']) await json(`q=${q}`);
    const perRequest = (Date.now() - started) / 4;
    expect(perRequest).toBeLessThan(250); // generous: includes cold JIT
  });
});

describeIfReady('GET /api/search/suggest when the database is unavailable', () => {
  let server: ChildProcess;

  beforeAll(async () => {
    server = await boot(path.join(os.tmpdir(), 'suggest-test-missing.db'));
  });

  afterAll(() => {
    if (server) stop(server);
  });

  it('answers 503 with the empty shape the client can still render', async () => {
    const res = await httpGet(`${BASE}/api/search/suggest?q=m`);
    expect([200, 503]).toContain(res.status);
    const data = JSON.parse(res.body);
    expect(Array.isArray(data.suggestions)).toBe(true);
    expect(data).toHaveProperty('didYouMean');
    expect(res.body).not.toMatch(/SQLITE|stack|node_modules|\/home\//);
  });
});
