/**
 * Scratch-environment proof for the owner's 410 matrix (2026-09-25).
 * NOT wired into CI, NOT run against production. Steps:
 *   1. Build a scratch DB (app schema + one published product + roles/admin).
 *   2. Start the real Next server (start), DATABASE_PATH pointed at scratch.
 *   3. Log in as the seeded admin, purge the row via the real API
 *      (POST /api/admin/products/purge) — gates open in scratch.
 *   4. curl every URL variant of the purged slug + never-existed controls.
 *   5. Print RAW status lines + headers. Teardown in finally.
 */
const { execFileSync, spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = process.cwd();
const SCRATCH_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-410-'));
const DB = path.join(SCRATCH_DIR, 'scratch.db');
const PORT = 3211;
const BASE = `http://localhost:${PORT}`;
const SLUG = 'live-410-proof-row';
const mediaRoot = path.join(SCRATCH_DIR, 'media');
fs.mkdirSync(mediaRoot, { recursive: true });

let server;
const results = [];
const net = require('net');

function assertPortFree(port) {
  return new Promise((resolve, reject) => {
    const probe = net.connect({ port, host: '127.0.0.1' });
    probe.once('connect', () => { probe.destroy(); reject(new Error(`port ${port} is already in use — an orphaned server (or another harness run) is listening; refusing to produce cross-wired evidence. Kill the holder first.`)); });
    probe.once('error', () => resolve());
  });
}

function killTree(pid) {
  if (process.platform === 'win32') {
    // Windows: server.kill() only kills the shell, the node child survives.
    try { execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch { /* already gone */ }
  } else {
    try { process.kill(-pid, 'SIGKILL'); } catch { try { server.kill('SIGKILL'); } catch { /* already gone */ } }
  }
}

function db() {
  return new (require('better-sqlite3'))(DB);
}

async function waitForServer() {
  for (let i = 0; i < 90; i++) {
    try {
      const r = await fetch(`${BASE}/api/products?limit=1`);
      if (r.status < 500) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 1000));
    process.stdout.write('.');
  }
  throw new Error('server did not come up in 90s');
}

async function main() {
  await assertPortFree(PORT); // orphaned-server guard: never share a port

  // 1. Scratch DB — the REAL schema module, so DDL matches production.
  process.env.AUTH_SECRET = 'scratch-secret-0123456789abcdef';
  process.env.NODE_ENV = 'test';
  process.env.ADMIN_SEED_PASSWORD = 'scratch-admin-password-123';
  process.env.DATABASE_PATH = DB;
  process.env.PURGE_MEDIA_ROOT = mediaRoot;
  const jiti = require('jiti')(__filename);
  const { initializeDatabase, seedRoles, seedAdmin } = jiti('../src/lib/schema.ts');
  initializeDatabase();
  seedRoles();
  seedAdmin();

  const d = db();
  d.prepare(
    `INSERT INTO products (id, name, slug, status, primary_image, india_affiliate_url)
     VALUES ('p-410', 'Live 410 Proof Row', ?, 'published', '/images/live/hero.jpg', 'https://www.amazon.in/dp/B0410PROOF?tag=alayainsider-21')`,
  ).run(SLUG);
  d.close();

  // 1b. Open the purge backup gate the SAME way prod opens it: run the app's
  //     own snapshot opportunist against the scratch DB (SNAPSHOT_DIR outside
  //     the app root). This stamps the 'snapshot_daily' marker the gate reads.
  const { maybeRunSnapshot } = jiti('../src/lib/snapshot-opp.ts');
  const snapDir = path.join(SCRATCH_DIR, 'snapshots');
  fs.mkdirSync(snapDir, { recursive: true });
  const conn = db();
  const opp = await maybeRunSnapshot({ env: { SNAPSHOT_DIR: snapDir, DATABASE_PATH: DB }, appRoot: ROOT, db: conn });
  conn.close();
  results.push(`snapshot opportunist: ${JSON.stringify(opp)}`);

  // 2. Real server on the scratch DB.
  //    AUTH_SECRET must be passed explicitly (the server process re-reads env).
  server = spawn('npx', ['next', 'start', '-p', String(PORT)], {
    cwd: ROOT,
    env: {
      ...process.env,
      DATABASE_PATH: DB,
      AUTH_SECRET: 'scratch-secret-0123456789abcdef',
      NODE_ENV: 'production',
      PURGE_MEDIA_ROOT: mediaRoot,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: true, // npx is a .cmd shim on Windows — spawn needs the shell
  });
  server.stderr.on('data', (b) => { /* keep scratch noise out of the report */ });

  await waitForServer();

  // 3. Login (cookie jar) + purge through the REAL route.
  const login = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'Alayainsider@gmail.com', password: 'scratch-admin-password-123' }),
  });
  results.push(`login: ${login.status}`);
  const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
  results.push(`cookie set: ${cookie ? 'yes' : 'no'}`);

  const purge = await fetch(`${BASE}/api/admin/products/purge`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ ids: ['p-410'] }),
  });
  const purgeBody = await purge.json().catch(() => ({}));
  results.push(`purge: ${purge.status} purged=${JSON.stringify(purgeBody.purged)} mediaRemoved=${JSON.stringify(purgeBody.mediaRemoved)} gate=${purgeBody.gate || 'none'}`);
  // A 404 here means the row was already gone — the run is cross-wired (stale
  // server, wrong DB) and every line below would be tainted. Refuse to report.
  if (purge.status !== 200 || !Array.isArray(purgeBody.purged) || purgeBody.purged[0] !== 'p-410') {
    throw new Error(`purge did not succeed as expected: HTTP ${purge.status} ${JSON.stringify(purgeBody)}`);
  }

  // 4. The matrix — RAW status line + headers per URL.
  const variants = [
    [`/product/${SLUG}`, 'plain'],
    [`/product/${SLUG}/`, 'trailing slash'],
    [`/product/${SLUG.toUpperCase()}`, 'upper-case'],
    [`/product/${encodeURIComponent(SLUG)}`, 'percent-encoded'],
    [`/product/${SLUG}?utm_source=newsletter&id=7`, 'query string'],
    ['/product/never-existed-410-control', 'never-existed control'],
    ['/product/never-existed-410-control/', 'never-existed control, trailing slash'],
  ];
  for (const [v, label] of variants) {
    const url = `${BASE}${v}`;
    let out = '';
    try {
      out = execFileSync('curl', ['-s', '-o', '/dev/null', '-D', '-', '--max-time', '20', url], { encoding: 'utf8' });
    } catch (e) {
      out = String(e && e.stdout ? e.stdout : e);
    }
    results.push(`\n=== ${label}: ${v}\n${out.trim()}`);
  }

  // 5. The 410 BODY (back-link + no fragments).
  const gone = await fetch(`${BASE}/product/${SLUG}`);
  const body = await gone.text();
  results.push(`\n=== 410 body checks: status=${gone.status} noindex=${gone.headers.get('x-robots-tag')} cache=${gone.headers.get('cache-control')}`);
  results.push(`back-link to /products: ${body.includes('href="/products"')}`);
  results.push(`no slug fragment in body: ${!body.includes(SLUG)}`);
  results.push(`no product name in body: ${!body.includes('Live 410 Proof Row')}`);
  results.push(`no image path in body: ${!body.includes('/images/live/hero.jpg')}`);
  results.push(`no Link header: ${gone.headers.get('link') === null}`);

  // Tombstone state after the real purge — must contain exactly our row.
  const t = db();
  const row = t.prepare('SELECT product_id, slug, clicks FROM purged_products').all();
  results.push(`tombstone rows: ${JSON.stringify(row)}`);
  t.close();
  if (!Array.isArray(row) || row.length !== 1 || row[0].product_id !== 'p-410') {
    throw new Error(`tombstone verification failed: ${JSON.stringify(row)} — the 410s above are not tombstone-backed; refusing to report them.`);
  }

  console.log('\n' + results.join('\n'));
}

main()
  .catch((e) => { console.error('HARNESS FAILURE:', e); process.exitCode = 1; })
  .finally(() => {
    try { if (server && server.pid) killTree(server.pid); } catch { /* already down */ }
    // Kill tree BEFORE rm: on Windows the open DB handle blocks deletion.
    try { fs.rmSync(SCRATCH_DIR, { recursive: true, force: true }); } catch { /* windows lock; tmp cleans itself */ }
    try { execFileSync('npx', ['tsc', '--noEmit'], { cwd: ROOT, stdio: 'ignore' }); } catch { /* type noise only */ }
  });
