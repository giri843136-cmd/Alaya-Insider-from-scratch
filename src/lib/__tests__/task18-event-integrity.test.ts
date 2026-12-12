/**
 * TASK 18 unit 3 — data integrity of the earning panel (owner ruling
 * 2026-09-24: GET /api/clicks answers 204 with no credentials, so the panel
 * is writable by anyone who can type a URL; the defence is a dropped event,
 * never an error — a beacon must never 500 and must never block navigation).
 *
 * FOUR guarantees, proven by BEHAVIOUR (rows read back from a hermetic DB):
 *   1. SHAPE — only event shapes this site actually produces are recorded:
 *      a KNOWN product (products row) or outbound-link id (affiliate_links
 *      row), on a source page this site can actually serve (/product/<slug>
 *      published, /compare/<slug> published, /journal/<slug> published,
 *      /collection/<slug> active, /brand/<slug>, or a known static route).
 *      Anything else is REFUSED SILENTLY BUT COUNTED in click_rejections.
 *   2. BOUND — per-client rate limit (the client key is a salted hash of
 *      IP+UA, never stored alongside the event rows) and a retention window
 *      (default 180 days) enforced by purgeExpiredClickData(); no PII beyond
 *      the privacy-page disclosure.
 *   3. PANEL TRUTH — the earning panel shows the DE-DUPLICATED, rate-limited
 *      truth. Measurement: one legitimate event lands and is visible on the
 *      panel; 500 flood events from one client land as at most a handful —
 *      if the panel said 500 the defence would not work, and this test says
 *      so plainly.
 *   4. LEDGER HONESTY — beacon counts carry no bot filtering; the ceiling
 *      is recorded in the ledger line, not here.
 */
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';
import fs from 'fs';
import path from 'path';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = require('os').tmpdir() + `/task18-integrity-${Date.now()}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';
process.env.DATABASE_PATH = tmpDbPath;

const holder: { auth: string | null } = { auth: null };
jest.mock('next/headers', () => ({
  headers: jest.fn(async () => ({
    get: (k: string) => (k.toLowerCase() === 'authorization' ? holder.auth : null),
  })),
  cookies: jest.fn(async () => ({ get: () => undefined })),
}));

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));

jest.mock('uuid', () => ({
  v4: () => `u-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
}));

jest.mock('@/lib/geo', () => ({
  resolveVisitorStore: () => ({ store: 'in', country: 'IN', method: 'test-header' }),
}));

require('@/lib/schema').initializeDatabase();

function db() {
  return (require('@/lib/db')).default();
}

// Fixtures BEFORE requiring the clicks route (seedDemoData early-returns on
// a non-empty products table).
db().prepare(`INSERT OR IGNORE INTO products (id, name, slug, status) VALUES ('int-1', 'Integrity Product', 'integrity-product', 'published')`).run();
db().prepare(`INSERT OR IGNORE INTO products (id, name, slug, status) VALUES ('int-2', 'Ghost Product', 'ghost-product', 'draft')`).run(); // exists but NOT published
db().prepare(`INSERT OR IGNORE INTO affiliate_links (id, product_id, slug, destination_url) VALUES ('link-int-1', 'int-1', 'integrity-link', 'https://www.amazon.in/dp/TEST01')`).run();
db().prepare(`INSERT OR IGNORE INTO comparisons (id, title, slug, status) VALUES ('cmp-int', 'Integrity Comparison', 'integrity-comparison', 'published')`).run();
db().prepare(`INSERT OR IGNORE INTO articles (id, title, slug, status) VALUES ('art-int', 'Integrity Article', 'integrity-article', 'published')`).run();
db().prepare(`INSERT OR IGNORE INTO collections (id, name, slug) VALUES ('col-int', 'Integrity Collection', 'integrity-collection')`).run();
db().prepare(`INSERT OR IGNORE INTO brands (id, name, slug) VALUES ('brand-int', 'Integrity Brand', 'integrity-brand')`).run();

const route = require('@/app/api/clicks/route');

/** A GET request with a per-test client identity (IP+UA → the rate-limit key). */
function getReq(params: string, ip = '203.0.113.10', ua = 'integrity-agent/1.0') {
  return {
    headers: {
      get: (k: string) => {
        const l = k.toLowerCase();
        if (l === 'user-agent') return ua;
        if (l === 'x-forwarded-for') return ip;
        return null;
      },
    },
    url: `https://alayainsider.com/api/clicks?${params}`,
  };
}
const qs = (o: Record<string, string>) => new URLSearchParams(o).toString();

describe('TASK 18 unit 3: shape validation — refuse silently, count always', () => {
  test('the rejection ledger table exists and starts empty', () => {
    const cols = db().prepare(`PRAGMA table_info(click_rejections)`).all().map((c: any) => c.name);
    for (const must of ['id', 'reason', 'client_hash', 'created_at']) expect(cols).toContain(must);
    expect(db().prepare(`SELECT COUNT(*) c FROM click_rejections`).get().c).toBe(0);
  });

  test('LEGITIMATE: known published product lands', async () => {
    const res = await route.GET(getReq(qs({ product_id: 'int-1', destination_type: 'global', store: 'us', source_page: '/product/integrity-product' })));
    expect(res.status).toBe(204);
    expect(db().prepare(`SELECT COUNT(*) c FROM affiliate_clicks WHERE product_id = 'int-1'`).get().c).toBe(1);
  });

  test('LEGITIMATE: known outbound-link id (no product) lands', async () => {
    const res = await route.GET(getReq(qs({ link_id: 'link-int-1', destination_type: 'global', store: 'us', source_page: '/product/integrity-product' })));
    expect(res.status).toBe(204);
    expect(db().prepare(`SELECT COUNT(*) c FROM affiliate_clicks WHERE link_id = 'link-int-1'`).get().c).toBe(1);
  });

  test('DROPPED (unknown-product, counted): a fabricated product id never lands', async () => {
    const before = db().prepare(`SELECT COUNT(*) c FROM affiliate_clicks`).get().c;
    const res = await route.GET(getReq(qs({ product_id: 'no-such-product-xyz', destination_type: 'global', store: 'us', source_page: '/product/integrity-product' })));
    expect(res.status).toBe(204); // silent: never an error page, never blocks navigation
    expect(db().prepare(`SELECT COUNT(*) c FROM affiliate_clicks`).get().c).toBe(before); // nothing landed
    expect(db().prepare(`SELECT COUNT(*) c FROM click_rejections WHERE reason = 'unknown-product'`).get().c).toBe(1); // but it is counted
  });

  test('DROPPED (unknown-link, counted): a fabricated link id never lands', async () => {
    await route.GET(getReq(qs({ link_id: 'no-such-link', destination_type: 'global', store: 'us', source_page: '/product/integrity-product' })));
    expect(db().prepare(`SELECT COUNT(*) c FROM click_rejections WHERE reason = 'unknown-link'`).get().c).toBe(1);
  });

  test('DROPPED (unpublished-product, counted): a draft product row is not a click target', async () => {
    await route.GET(getReq(qs({ product_id: 'int-2', destination_type: 'global', store: 'us', source_page: '/product/integrity-product' })));
    expect(db().prepare(`SELECT COUNT(*) c FROM affiliate_clicks WHERE product_id = 'int-2'`).get().c).toBe(0);
    expect(db().prepare(`SELECT COUNT(*) c FROM click_rejections WHERE reason = 'unpublished-product'`).get().c).toBe(1);
  });

  test('DROPPED (unknown-source-page, counted): source pages this site cannot serve are refused', async () => {
    for (const [params, reason] of [
      [qs({ product_id: 'int-1', destination_type: 'global', store: 'us', source_page: '/product/not-a-real-product' }), 'unknown-source-page'],
      [qs({ product_id: 'int-1', destination_type: 'global', store: 'us', source_page: '/compare/not-real' }), 'unknown-source-page'],
      [qs({ product_id: 'int-1', destination_type: 'global', store: 'us', source_page: '/journal/not-real' }), 'unknown-source-page'],
      [qs({ product_id: 'int-1', destination_type: 'global', store: 'us', source_page: '/collection/not-real' }), 'unknown-source-page'],
      [qs({ product_id: 'int-1', destination_type: 'global', store: 'us', source_page: '/brand/not-real' }), 'unknown-source-page'],
      [qs({ product_id: 'int-1', destination_type: 'global', store: 'us', source_page: '/definitely-not-a-route' }), 'unknown-source-page'],
      [qs({ product_id: 'int-1', destination_type: 'global', store: 'us', source_page: 'https://evil.example/spoof' }), 'unknown-source-page'],
    ] as const) {
      await route.GET(getReq(params, '203.0.113.11', 'source-agent/3.0'));
    }
    expect(db().prepare(`SELECT COUNT(*) c FROM click_rejections WHERE reason = 'unknown-source-page'`).get().c).toBe(7);
    // The legit /product/integrity-product page exists and stays accepted.
    // Two rows already landed from earlier tests with this source page
    // (known-product + known-link), so the total after this accept is 3.
    await route.GET(getReq(qs({ product_id: 'int-1', destination_type: 'global', store: 'us', source_page: '/product/integrity-product' }), '203.0.113.11', 'source-agent/3.0'));
    expect(db().prepare(`SELECT COUNT(*) c FROM affiliate_clicks WHERE source_page = '/product/integrity-product'`).get().c).toBe(3);
  });

  test('DROPPED (missing-target, counted): an event for neither a product nor a link is not a click', async () => {
    await route.GET(getReq(qs({ destination_type: 'global', store: 'us', source_page: '/products' }), '203.0.113.12', 'missing-agent/4.0'));
    expect(db().prepare(`SELECT COUNT(*) c FROM click_rejections WHERE reason = 'missing-target'`).get().c).toBe(1);
  });

  test('LEGITIMATE: every real source-page shape this site produces is accepted', async () => {
    const shapes = [
      qs({ product_id: 'int-1', destination_type: 'global', store: 'us', source_page: '/compare/integrity-comparison' }),
      qs({ product_id: 'int-1', destination_type: 'india', store: 'in', source_page: '/journal/integrity-article' }),
      qs({ product_id: 'int-1', destination_type: 'global', store: 'us', source_page: '/collection/integrity-collection' }),
      qs({ product_id: 'int-1', destination_type: 'global', store: 'us', source_page: '/brand/integrity-brand' }),
      qs({ product_id: 'int-1', destination_type: 'global', store: 'us', source_page: '/products' }),
      qs({ product_id: 'int-1', destination_type: 'global', store: 'us', source_page: '/' }),
      qs({ link_id: 'link-int-1', destination_type: 'global', store: 'us', source_page: '/' }),
    ];
    for (const p of shapes) {
      const res = await route.GET(getReq(p, '198.51.100.7', 'shapelist-agent/1.0'));
      expect(res.status).toBe(204);
    }
    const got = (r: any) => r.c;
    expect(got(db().prepare(`SELECT COUNT(*) c FROM affiliate_clicks WHERE source_page = '/compare/integrity-comparison'`).get())).toBe(1);
    expect(got(db().prepare(`SELECT COUNT(*) c FROM affiliate_clicks WHERE source_page = '/journal/integrity-article'`).get())).toBe(1);
    expect(got(db().prepare(`SELECT COUNT(*) c FROM affiliate_clicks WHERE source_page = '/collection/integrity-collection'`).get())).toBe(1);
    expect(got(db().prepare(`SELECT COUNT(*) c FROM affiliate_clicks WHERE source_page = '/brand/integrity-brand'`).get())).toBe(1);
    expect(got(db().prepare(`SELECT COUNT(*) c FROM affiliate_clicks WHERE source_page = '/products'`).get())).toBe(1);
  });

  test('rejection rows store NO event payload and NO identifier beyond the salted client hash', async () => {
    const cols = db().prepare(`PRAGMA table_info(click_rejections)`).all().map((c: any) => c.name);
    for (const banned of ['product_id', 'link_id', 'source_page', 'ip', 'user_agent', 'email']) {
      expect(cols.includes(banned)).toBe(false);
    }
    const sample = db().prepare(`SELECT client_hash FROM click_rejections LIMIT 1`).get() as any;
    expect(sample.client_hash.length).toBe(64); // sha256 hex — not reversible without the server secret
  });
});

describe('TASK 18 unit 3: the bound — rate limit, retention, no PII', () => {
  test('RATE LIMIT: 500 events from one client land as a bounded handful, not 500 (the honest number)', async () => {
    const before = db().prepare(`SELECT COUNT(*) c FROM affiliate_clicks WHERE product_id = 'int-1'`).get().c;
    for (let i = 0; i < 500; i++) {
      const res = await route.GET(getReq(qs({
        product_id: 'int-1',
        destination_type: 'global',
        store: 'us',
        source_page: '/product/integrity-product',
        n: String(i), // flood-style unique no-op param, as a scripted abuser would send
      }), '203.0.113.10', 'flood-agent/9.9'));
      expect(res.status).toBe(204); // still silent — the flood never learns anything
    }
    const after = db().prepare(`SELECT COUNT(*) c FROM affiliate_clicks WHERE product_id = 'int-1'`).get().c;
    const landed = after - before;
    expect(landed).toBeGreaterThan(0); // a real click still lands
    expect(landed).toBeLessThanOrEqual(10); // THE DEFENCE: not 500. If this fails, the panel is writable.
    // Rejections attributed to THIS client's salted hash only (other tests'
    // rate-limited events must not leak into the accounting).
    const { clientKey } = require('@/lib/click-integrity');
    const floodHash = clientKey({ headers: { get: (k: string) => (k.toLowerCase() === 'user-agent' ? 'flood-agent/9.9' : '203.0.113.10') } });
    const rejected = db().prepare(`SELECT COUNT(*) c FROM click_rejections WHERE reason = 'rate-limited' AND client_hash = ?`).get(floodHash).c;
    expect(rejected).toBe(500 - landed); // every dropped event is accounted for
  });

  test('CLIENT ID: click throttling ignores spoofed XFF chains and prefers the trusted X-Real-IP', () => {
    const { clientKey } = require('@/lib/click-integrity');
    const key = (realIp: string | null, forwarded: string, ua = 'header-check/1.0') =>
      clientKey({
        headers: {
          get: (name: string) => {
            const header = name.toLowerCase();
            if (header === 'x-real-ip') return realIp;
            if (header === 'x-forwarded-for') return forwarded;
            if (header === 'user-agent') return ua;
            return null;
          },
        },
      });

    // The edge-derived address is authoritative even when the forwarded
    // chain contains a caller-controlled first entry.
    expect(key('203.0.113.10', '198.51.100.99, 203.0.113.10')).toBe(
      key('203.0.113.10', '192.0.2.77, 203.0.113.10'),
    );

    // Without X-Real-IP, a multi-hop chain is not attributed to its left-most
    // value. All such requests share the fail-safe untrusted-IP bucket.
    expect(key(null, '198.51.100.99, 203.0.113.10')).toBe(
      key(null, '192.0.2.77, 203.0.113.10'),
    );
  });

  test('RATE LIMIT: a DIFFERENT client is not throttled by the first one', async () => {
    const res = await route.GET(getReq(qs({ product_id: 'int-1', destination_type: 'global', store: 'us', source_page: '/product/integrity-product' }), '198.51.100.99', 'other-client/2.0'));
    expect(res.status).toBe(204);
    expect(db().prepare(`SELECT COUNT(*) c FROM affiliate_clicks WHERE user_agent = 'other-client/2.0'`).get().c).toBe(1);
  });

  test('RETENTION: purgeExpiredClickData() removes rows past the window (default 180 days) and nothing else', async () => {
    const d = db();
    d.prepare(`INSERT INTO affiliate_clicks (id, product_id, destination_type, source_page, device, user_agent, clicked_at)
      VALUES ('old-1', 'int-1', 'global', '/products', 'desktop', '', datetime('now', '-200 days'))`).run();
    d.prepare(`INSERT INTO affiliate_clicks (id, product_id, destination_type, source_page, device, user_agent, clicked_at)
      VALUES ('old-2', 'int-1', 'global', '/products', 'desktop', '', datetime('now', '-100 days'))`).run();
    d.prepare(`INSERT INTO click_rejections (id, reason, client_hash, created_at)
      VALUES ('old-rej', 'unknown-product', 'x', datetime('now', '-200 days'))`).run();
    const { purgeExpiredClickData, CLICK_RETENTION_DAYS } = require('@/lib/click-integrity');
    expect(CLICK_RETENTION_DAYS).toBe(180);
    const purged = purgeExpiredClickData(d);
    expect(purged.clicks).toBeGreaterThanOrEqual(1);
    expect(purged.rejections).toBeGreaterThanOrEqual(1);
    expect(d.prepare(`SELECT COUNT(*) c FROM affiliate_clicks WHERE id = 'old-1'`).get().c).toBe(0);
    expect(d.prepare(`SELECT COUNT(*) c FROM affiliate_clicks WHERE id = 'old-2'`).get().c).toBe(1); // inside the window
    expect(d.prepare(`SELECT COUNT(*) c FROM click_rejections WHERE id = 'old-rej'`).get().c).toBe(0);
  });

  test('NO PII: the click rows still carry no identifier columns beyond the documented empty ip_hash', async () => {
    const cols = db().prepare(`PRAGMA table_info(affiliate_clicks)`).all().map((c: any) => c.name.toLowerCase());
    const identifierCols = cols.filter((c: string) => /ip|email|fingerprint|visitor|session|cookie/.test(c));
    expect(identifierCols).toEqual(['ip_hash']);
    expect((db().prepare(`SELECT ip_hash FROM affiliate_clicks LIMIT 1`).get() as any).ip_hash).toBe('');
    // The rate-limit key never lands in the event tables:
    const hashes = db().prepare(`SELECT COUNT(*) c FROM affiliate_clicks WHERE user_agent LIKE '%203.0.113%'`).get().c;
    expect(hashes).toBe(0);
  });
});

describe('TASK 18 unit 3: the panel shows the defended truth (measurement, not code reading)', () => {
  let adminToken = '';
  beforeAll(async () => {
    const { seedRoles, seedAdmin } = require('@/lib/schema');
    seedRoles();
    seedAdmin();
    const d = new Database(tmpDbPath);
    d.prepare(`UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE username = 'admin'`).run();
    const adminUser = d.prepare(`SELECT id, email FROM users WHERE username = 'admin'`).get() as any;
    d.close();
    adminToken = jwt.sign({ id: adminUser.id, email: adminUser.email, role: 'super_admin' }, SECRET, { expiresIn: '1h' });
  });

  test('ONE legitimate event is visible on the earning panel', async () => {
    const { GET } = await import('@/app/api/analytics/route');
    holder.auth = `Bearer ${adminToken}`;
    const body = await (await (GET as any)()).json();
    const int1 = body.earning.topProducts30d.find((p: any) => p.slug === 'integrity-product');
    expect(int1).toBeTruthy();
    expect(int1.clicks).toBeGreaterThanOrEqual(1);
  });

  test('THE 500-EVENT FLOOD: the panel count does NOT match the events sent (defence works)', async () => {
    const { GET } = await import('@/app/api/analytics/route');
    // Events SENT from the flood client in the test above: 500.
    // Events LANDED: bounded by the rate limit (<=10); the rest are counted
    // rejections attributed to the same salted hash — exact accounting.
    const { clientKey } = require('@/lib/click-integrity');
    const floodHash = clientKey({ headers: { get: (k: string) => (k.toLowerCase() === 'user-agent' ? 'flood-agent/9.9' : '203.0.113.10') } });
    const floodLanded = db().prepare(`SELECT COUNT(*) c FROM affiliate_clicks WHERE product_id = 'int-1' AND user_agent = 'flood-agent/9.9'`).get().c;
    const floodRejected = db().prepare(`SELECT COUNT(*) c FROM click_rejections WHERE reason = 'rate-limited' AND client_hash = ?`).get(floodHash).c;
    expect(floodLanded + floodRejected).toBe(500); // every sent event is accounted for
    expect(floodLanded).toBeLessThanOrEqual(10); // the panel can never show 500 for this client

    holder.auth = `Bearer ${adminToken}`;
    const body = await (await (GET as any)()).json();
    const int1 = body.earning.topProducts30d.find((p: any) => p.slug === 'integrity-product');
    // THE PLAIN STATEMENT, executable: if the panel showed ~500 for this
    // client's flood, the defence would NOT work and these would fail.
    const rawRows = db().prepare(`SELECT COUNT(*) c FROM affiliate_clicks WHERE product_id = 'int-1' AND clicked_at >= datetime('now', '-30 days')`).get().c;
    expect(int1.clicks).toBe(rawRows); // panel == raw landed rows in the panel's own 30-day window (no inflation, no loss)
    expect(int1.clicks).toBeLessThan(500); // the flood did NOT become demand
  });

  test('the integrity module exists with the documented constants (single source of truth)', () => {
    const integrityPath = path.join(__dirname, '..', '..', '..', 'src', 'lib', 'click-integrity.ts');
    expect(fs.existsSync(integrityPath)).toBe(true);
    const mod = require('@/lib/click-integrity');
    expect(mod.CLICK_RATE_LIMIT).toBeGreaterThan(0);
    expect(mod.CLICK_RATE_WINDOW_SECONDS).toBeGreaterThan(0);
    expect(mod.CLICK_RETENTION_DAYS).toBe(180);
    expect(typeof mod.purgeExpiredClickData).toBe('function');
    expect(typeof mod.isAllowedSourcePage).toBe('function');
    expect(typeof mod.clientKey).toBe('function');
    // Hashed, never raw: distinct inputs → distinct 64-hex keys, and the raw
    // input never appears in the key.
    const hdr = (ua: string) => ({ headers: { get: (k: string) => (k.toLowerCase() === 'user-agent' ? ua : '1.1.1.1') } });
    const k1 = mod.clientKey(hdr('ua-one'));
    const k2 = mod.clientKey(hdr('ua-two'));
    expect(k1).toMatch(/^[0-9a-f]{64}$/);
    expect(k2).toMatch(/^[0-9a-f]{64}$/);
    expect(k1).not.toBe(k2);
    expect(k1.includes('ua-one')).toBe(false);
  });
});
