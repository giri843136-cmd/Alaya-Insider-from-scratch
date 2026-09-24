/**
 * TASK 18 guard (owner run, 2026-09-23): the outbound click becomes a
 * DECISION-SUPPORT input — "which products deserve more pages" — so it must
 * actually arrive. The defect it fixes: both fire paths used bare
 * fetch('/api/clicks') from a click handler; when the origin tab unloads
 * before the request finishes (mobile webviews, quick closes, slow
 * networks), the browser cancels the request and the click never existed.
 * A revenue loop with silent input loss is worse than none: it says the
 * quiet products are unloved when the data just never arrived.
 *
 * THE CONTRACT UNDER TEST (owner ruling):
 *   1. DURABILITY — sendBeacon as the primary transport, image-ping as the
 *      fallback, proven by BEHAVIOUR (a record exists in the database after
 *      a click that navigates away), not by reading the component source.
 *   2. NO AMAZON DATA — no price, rating or review data can enter any
 *      analytics table from the beacon path.
 *   3. NO CLOAKING — outbound anchors stay DIRECT amazon URLs, never an
 *      internal redirector; rel="noopener noreferrer nofollow sponsored"
 *      preserved on every outbound link.
 *   4. NO VISITOR IDENTIFIER — nothing visitor-identifying is written
 *      (the ip_hash column exists in schema and must stay empty).
 *
 * Node environment (no jsdom): the transport takes injectable primitives,
 * so the unload race is simulated by a beacon that throws / refuses —
 * exactly what happens at page-unload on senders that drop in-flight
 * fetch() work — and the image-ping URL is fed to the real GET handler
 * against a real (hermetic) database. The record's existence is then read
 * back from disk. That is the "prove the record exists" requirement.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = path.join(os.tmpdir(), `task18-clicks-${Date.now()}-${process.pid}.db`);

jest.mock('uuid', () => ({
  v4: () => `u-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
}));

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));

jest.mock('@/lib/geo', () => ({
  resolveVisitorStore: () => ({ store: 'in', country: 'IN', method: 'test-header' }),
}));

// Hermetic DB with the REAL schema (the writer inserts into real tables and
// bumps real product counters). The schema module directly — not the init
// chain, which drags demo populators in.
require('@/lib/schema').initializeDatabase();

function db() {
  return (require('@/lib/db')).default();
}
function row(table: string, id: string): any {
  return db().prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
}
function count(table: string): number {
  return (db().prepare(`SELECT COUNT(*) as c FROM ${table}`).get() as any).c;
}

// Seed one product so the counter increments have a real target. Inserted
// BEFORE the route module is required; seedDemoData early-returns on a
// non-empty products table, so no demo clicks pollute the counts.
db().prepare(
  `INSERT OR IGNORE INTO products (id, name, slug, status) VALUES ('p-task18', 'Task18 Product', 'task18-product', 'published')`,
).run();

const route = require('@/app/api/clicks/route');

function stubReq(json: any, ua = 'jest-agent/1.0') {
  return {
    headers: { get: (_k: string) => ua },
    json: async () => json,
  };
}

/** Wrap the query-string the transport's image-ping fallback produced into a request the GET handler accepts. */
function pingUrlToGetRequest(url: string) {
  return { headers: { get: () => 'jest-agent/1.0' }, url: `https://alayainsider.com${url}` };
}

describe('TASK 18: click durability (sendBeacon + image-ping fallback)', () => {
  test('transport module exists and prefers sendBeacon, handing it a JSON-typed payload', () => {
    const mod = require('@/lib/click-beacon');
    expect(typeof mod.sendClickBeacon).toBe('function');

    const seen: { url: string; data: any }[] = [];
    const result = mod.sendClickBeacon(
      { product_id: 'p-task18', destination_type: 'global', store: 'us', source_page: '/product/task18-product' },
      {
        beacon: (url: string, data: any) => {
          seen.push({ url, data });
          return true;
        },
        imagePing: () => { throw new Error('fallback must not run when the beacon accepts'); },
      },
    );
    expect(result).toBe('beacon');
    expect(seen.length).toBe(1);
    expect(seen[0].url).toBe('/api/clicks');
    // application/json so the writer's req.json() path parses it
    expect(seen[0].data.type).toBe('application/json');
  });

  test('BEHAVIOUR: a click whose beacon is refused at unload still leaves BOTH records on disk (image-ping fallback → GET handler → row exists)', async () => {
    const mod = require('@/lib/click-beacon');
    // The unload race: sendBeacon throws (sender dropped the page) —
    // fetch() in this position is what loses clicks today.
    let pingUrl = '';
    const result = mod.sendClickBeacon(
      { product_id: 'p-task18', destination_type: 'india', store: 'in', source_page: '/product/task18-product' },
      {
        beacon: () => { throw new Error('unload race'); },
        imagePing: (url: string) => { pingUrl = url; },
      },
    );
    expect(result).toBe('ping');
    expect(pingUrl.startsWith('/api/clicks?')).toBe(true);

    // The ping arrives at the real writer. This must create the row.
    const res = await route.GET(pingUrlToGetRequest(pingUrl));
    expect(res.status).toBe(204);

    const click = db()
      .prepare(`SELECT * FROM affiliate_clicks WHERE product_id = 'p-task18' AND destination_type = 'india'`)
      .get();
    expect(click).toBeTruthy();
    expect((click as any).source_page).toBe('/product/task18-product');
    const ac = db()
      .prepare(`SELECT * FROM amazon_clicks WHERE product_id = 'p-task18' AND store = 'in'`)
      .get();
    expect(ac).toBeTruthy();
  });

  test('BEHAVIOUR: beacon queued-accept=false (queue full) also falls back and lands the record (unit-3: seeded comparison page)', async () => {
    // Unit 3 shape rules: source pages must EXIST. Seed the comparison the
    // way the site actually produces this event.
    db().prepare(`INSERT OR IGNORE INTO comparisons (id, title, slug, status) VALUES ('cmp-t18', 'T18 Comparison', 't18-comparison', 'published')`).run();
    const mod = require('@/lib/click-beacon');
    let pingUrl = '';
    const result = mod.sendClickBeacon(
      { product_id: 'p-task18', destination_type: 'global', store: 'us', source_page: '/compare/t18-comparison' },
      { beacon: () => false, imagePing: (url: string) => { pingUrl = url; } },
    );
    expect(result).toBe('ping');
    const res = await route.GET(pingUrlToGetRequest(pingUrl));
    expect(res.status).toBe(204);
    const landed = db()
      .prepare(`SELECT id FROM affiliate_clicks WHERE source_page = '/compare/t18-comparison' AND destination_type = 'global'`)
      .get();
    expect(landed).toBeTruthy();
  });

  test('GET handler caps and validates: garbage params cannot corrupt a row (unit-3 rules: dropped AND counted, 204 regardless)', async () => {
    const res = await route.GET(pingUrlToGetRequest(
      `/api/clicks?product_id=${encodeURIComponent('x'.repeat(300))}&destination_type=javascript:alert(1)&store=de&source_page=${encodeURIComponent('y'.repeat(500))}`,
    ));
    expect(res.status).toBe(204);
    const bad = db().prepare(`SELECT * FROM affiliate_clicks WHERE destination_type NOT IN ('global','india')`).get();
    expect(bad).toBeUndefined();
    const overlong = db().prepare(`SELECT COUNT(*) as c FROM affiliate_clicks WHERE length(source_page) > 200`).get() as any;
    expect(overlong.c).toBe(0);
    // Unit 3: the garbage is now also a COUNTED rejection, not a silent void.
    expect(db().prepare(`SELECT COUNT(*) c FROM click_rejections`).get().c).toBeGreaterThan(0);
  });

  test('GET handler is a silent telemetry sink: a payload with an unknown product must still answer 204 (a beacon must never surface an error page). Unit 3: it is ALSO counted, not landed', async () => {
    const before = db().prepare(`SELECT COUNT(*) c FROM affiliate_clicks`).get().c;
    const res = await route.GET(pingUrlToGetRequest(
      `/api/clicks?product_id=no-such-product&destination_type=global&store=us&source_page=/nowhere`,
    ));
    expect(res.status).toBe(204);
    expect(db().prepare(`SELECT COUNT(*) c FROM affiliate_clicks`).get().c).toBe(before); // dropped
    expect(db().prepare(`SELECT COUNT(*) c FROM click_rejections WHERE reason = 'unknown-product'`).get().c).toBeGreaterThan(0); // counted
  });
});

describe('TASK 18: the writer is an allow-list — no Amazon data, no identifiers', () => {
  test('a hostile payload carrying price/rating/review/ip fields leaves nothing of them behind', async () => {
    const before = count('affiliate_clicks');
    const res = await route.POST(stubReq({
      product_id: 'p-task18',
      destination_type: 'global',
      store: 'us',
      source_page: '/product/task18-product',
      price: 129.99,
      rating: 4.7,
      review_count: 1822,
      review_title: 'best ever',
      ip: '203.0.113.9',
      ip_hash: 'deadbeef',
      visitor_id: 'v-123',
      email: 'steal@me.example',
    }));
    expect(res.status).toBe(200);
    expect(count('affiliate_clicks')).toBe(before + 1);

    const stored = db()
      .prepare(`SELECT * FROM affiliate_clicks WHERE product_id = 'p-task18' ORDER BY clicked_at DESC`)
      .get();
    // The stored row cannot contain what was never a column — and the
    // identifier column that DOES exist must stay empty.
    expect((stored as any).ip_hash).toBe('');
    expect((stored as any).referrer).toBe('');
    // Schema-level: no analytics table has a column for amazon-derived or
    // visitor-identifying data at all. The ONE exception is affiliate_clicks.
    // ip_hash — documented, and never written (asserted above).
    for (const [table, expectedIdentifierCols] of [
      ['affiliate_clicks', ['ip_hash']],
      ['amazon_clicks', [] as string[]],
    ] as const) {
      const cols = db().prepare(`PRAGMA table_info(${table})`).all().map((c: any) => c.name.toLowerCase());
      const banned = cols.filter((c: string) => /price|rating|review|star|coupon|deal/.test(c));
      expect(banned).toEqual([]);
      const identifierCols = cols.filter((c: string) => /ip|email|fingerprint|visitor|session|cookie/.test(c));
      expect(identifierCols).toEqual([...expectedIdentifierCols]);
    }
  });

  test('products counters increment exactly once per landed click (the number the read path shows)', async () => {
    const before = db().prepare(`SELECT click_count, global_click_count FROM products WHERE id = 'p-task18'`).get() as any;
    await route.POST(stubReq({ product_id: 'p-task18', destination_type: 'global', store: 'us', source_page: '/product/task18-product' }));
    const after = db().prepare(`SELECT click_count, global_click_count FROM products WHERE id = 'p-task18'`).get() as any;
    expect(after.click_count).toBe(before.click_count + 1);
    expect(after.global_click_count).toBe(before.global_click_count + 1);
  });
});

describe('TASK 18: no cloaking, rel preserved, transport routed structurally', () => {
  const read = (p: string) => fs.readFileSync(path.join(__dirname, '..', '..', '..', p), 'utf8');

  test('every outbound anchor component keeps direct amazon hrefs + rel="noopener noreferrer nofollow sponsored" and never builds an internal redirector', () => {
    for (const f of ['src/components/public/CtaLink.tsx', 'src/components/public/DestinationSelector.tsx']) {
      const src = read(f);
      expect(src).toContain('target="_blank"');
      expect(src).toContain('rel="noopener noreferrer nofollow sponsored"');
      expect(src).not.toMatch(/['"`]\/go\//); // no internal redirect path
      expect(src).not.toMatch(/\/r\?|\/out\?|\/redirect/); // no cloaker variants
    }
  });

  test('the click transport is the ONLY thing that talks to /api/clicks (a second direct fetch would bypass durability)', () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) walk(full);
        else if (/\.(tsx|ts)$/.test(e.name) && !/\.test\.ts$/.test(e.name)) {
          const src = fs.readFileSync(full, 'utf8');
          if (src.includes("'/api/clicks'") || src.includes('"/api/clicks"')) offenders.push(full);
        }
      }
    };
    walk(path.join(__dirname, '..', '..', '..', 'src'));
    const transport = path.join(__dirname, '..', '..', '..', 'src', 'lib', 'click-beacon.ts');
    expect(offenders).toEqual([transport]); // exactly one caller: the durable transport itself
    expect(fs.existsSync(transport)).toBe(true);
  });
});
