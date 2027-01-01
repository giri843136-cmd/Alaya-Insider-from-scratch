/**
 * UNIT B guard (owner, 2026-09-25): the import PREVIEW — the owner must see
 * what WILL happen before anything happens, and a preview that writes a
 * single row is a lie.
 *
 * THE CONTRACT:
 *  1. WRITE-NOTHING, proven not claimed: products + activity_logs counts are
 *     snapshotted before and after the preview call — equal, or the test
 *     fails. The ROUTE also self-checks this and withholds the report on
 *     drift (test 5 induces a leak to prove that refusal is real).
 *  2. THE COUNTS: would-insert / would-update / refused-archived /
 *     refused-duplicate-asin / title-ambiguity / unknown-category /
 *     unknown-brand (now always 0: brands named in a file are created) /
 *     malformed-row — with the ROW NUMBERS behind each.
 *  3. ONE DECISION CORE: for the same file and starting catalogue, the
 *     preview row outcomes equal the APPLY row outcomes (same ok/error/
 *     updated), so the owner's preview is what apply will do.
 *  4. THE IMPORTER NEVER INVENTS A PRODUCT FACT (P4/TASK 4): a row missing
 *     price, rating, or image imports with those columns NULL/'' — never a
 *     fabricated 0, default currency, or placeholder.
 *  5. The route's integrity gate fires on a real leak (the after-snapshot is
 *     poisoned to report drift the gate exists to catch).
 */
import Database from 'better-sqlite3';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = require('os').tmpdir() + `/alaya-import-preview-${Date.now()}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.IMPORT_MEM_BUDGET_MIB = '4096';
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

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

let importRoute: any;

const call = async (csv: string, preview: boolean) => {
  const url = preview
    ? 'http://localhost/api/admin/products/import?preview=1'
    : 'http://localhost/api/admin/products/import';
  const req = new Request(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ csv }),
  });
  const res = await importRoute.POST(req as any);
  return { status: res.status, body: await res.json() };
};

const dbh = () => new Database(tmpDbPath);

/**
 * Fixture file: every taxonomy bucket the owner named, with the row numbers
 * the assertions pin (line = CSV line; data rows start at 2).
 */
const FIXTURE_CSV = [
  'name,category,brand,asin,current_price,status',
  'Fresh One,Incident Beauty,Incident Brand,B0PREV0011,,draft',        // 2 would-insert
  'Fresh Two,Incident Beauty,Incident Brand,B0PREV0012,,draft',            // 3 would-insert
  'Muji Aroma Diffuser,Incident Beauty,Incident Brand,B0OLDDIFF1,,draft',  // 4 would-update (alive ASIN)
  'Archived Twin,Incident Beauty,Incident Brand,B0BEDSHEE1,,draft',        // 5 would-update (binned row restored)
  'Same Asin One,Incident Beauty,Incident Brand,B0DUPASIN1,,draft',        // 6 refused-duplicate-asin
  'Same Asin Two,Incident Beauty,Incident Brand,B0DUPASIN1,,draft',        // 7 refused-duplicate-asin
  'Ambiguous Title,Incident Beauty,Incident Brand,B0AMBIGUO1,,draft',      // 8 title-ambiguity (ASIN unknown, title alive)
  'Ghost Category Row,Phantom Category,Incident Brand,B0PREV0013,,draft',  // 9 unknown-category
  'Branded Ghost,Incident Beauty,Phantom Brand,B0PREV0014,,draft',         // 10 would-insert (brand created)
  'Bad Price,Incident Beauty,Incident Brand,B0PREV0015,not-a-price,published', // 11 malformed-row
  'Ambiguous Title,Incident Beauty,Incident Brand,B0AMBIGUO0,,draft',      // 12 title-ambiguity (second ASIN, same title)
].join('\n') + '\n';

beforeAll(async () => {
  const { initializeDatabase, seedRoles, seedAdmin } = await import('@/lib/schema');
  initializeDatabase();
  seedRoles();
  seedAdmin();
  const db = new Database(tmpDbPath);
  db.prepare("UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE username = 'admin'").run();
  const adminUser = db.prepare("SELECT id, email FROM users WHERE username = 'admin'").get() as any;
  db.prepare("INSERT INTO brands (id, name, slug) VALUES ('b-inc','Incident Brand','incident-brand')").run();
  db.prepare("INSERT INTO categories (id, name, slug, parent_id) VALUES ('c-inc','Incident Beauty','incident-beauty',NULL)").run();
  db.prepare(
    `INSERT INTO products (id, name, slug, status, brand_id, category_id, india_affiliate_url, created_at, updated_at)
     VALUES ('p-live', 'Muji Aroma Diffuser', 'muji-aroma-diffuser', 'published', 'b-inc', 'c-inc',
             'https://www.amazon.in/dp/B0OLDDIFF1?tag=alayainsider-21', datetime('now'), datetime('now'))`,
  ).run();
  db.prepare(
    `INSERT INTO products (id, name, slug, status, brand_id, category_id, india_affiliate_url, deleted_at, created_at, updated_at)
     VALUES ('p-dead', 'Archived Twin Original', 'archived-twin-original', 'archived', 'b-inc', 'c-inc',
             'https://www.amazon.in/dp/B0BEDSHEE1?tag=alayainsider-21',
             datetime('now'), datetime('now'), datetime('now'))`,
  ).run();
  // The alive row that owns the ambiguous title (neither fixture ASIN is in
  // the catalogue, so both rows hit the ambiguity refusal, not an update).
  db.prepare(
    `INSERT INTO products (id, name, slug, status, brand_id, category_id, created_at, updated_at)
     VALUES ('p-title', 'Ambiguous Title', 'ambiguous-title', 'published', 'b-inc', 'c-inc', datetime('now'), datetime('now'))`,
  ).run();
  db.close();
  holder.auth = `Bearer ${require('jsonwebtoken').sign(
    { id: adminUser.id, email: adminUser.email, role: 'super_admin' }, SECRET, { expiresIn: '1h' },
  )}`;
  importRoute = await import('@/app/api/admin/products/import/route');
});

function counts(db: Database.Database) {
  return {
    products: (db.prepare('SELECT COUNT(*) AS n FROM products').get() as any).n,
    activity_logs: (db.prepare('SELECT COUNT(*) AS n FROM activity_logs').get() as any).n,
  };
}

describe('UNIT B: import preview — see the future, write nothing', () => {
  it('1. preview writes NOTHING: products and activity_logs counts identical, and the payload says preview', async () => {
    const db = dbh();
    const before = counts(db);
    db.close();

    const { status, body } = await call(FIXTURE_CSV, true);
    expect(status).toBe(200);
    expect(body.preview).toBe(true);
    expect(body.counts.total).toBe(11);

    const db2 = dbh();
    const after = counts(db2);
    db2.close();
    expect(after).toEqual(before);
  });

  it('2. the counts summary carries every bucket with its row numbers', async () => {
    const { body } = await call(FIXTURE_CSV, true);
    const c = body.counts;
    expect(c['would-insert']).toBe(3);
    expect(c['would-update']).toBe(2); // the live ASIN, plus the binned row restored
    expect(c['refused-archived']).toBe(0); // a binned row is restored, never refused
    expect(c['refused-duplicate-asin']).toBe(2);
    expect(c['title-ambiguity']).toBe(2);
    expect(c['unknown-category']).toBe(1);
    expect(c['unknown-brand']).toBe(0);
    expect(c['malformed-row']).toBe(1);
    expect(c.total).toBe(11);
    // Row numbers behind each bucket — the owner can open the file at the line.
    expect(body.rowNumbers['would-insert']).toEqual([2, 3, 10]);
    expect(body.rowNumbers['would-update']).toEqual([4, 5]);
    expect(body.rowNumbers['refused-archived'] ?? []).toEqual([]);
    expect(body.rowNumbers['refused-duplicate-asin']).toEqual([6, 7]);
    expect(body.rowNumbers['title-ambiguity']).toEqual([8, 12]);
    expect(body.rowNumbers['unknown-category']).toEqual([9]);
    expect(body.rowNumbers['unknown-brand'] ?? []).toEqual([]);
    expect(body.rowNumbers['malformed-row']).toEqual([11]);
  });

  it('3. ONE decision core: preview outcomes == apply outcomes for the same file', async () => {
    const pre = await call(FIXTURE_CSV, true);
    expect(pre.status).toBe(200);
    const applied = await call(FIXTURE_CSV, false);
    expect(applied.status).toBe(200);

    const strip = (rows: any[], withDecision: boolean) =>
      rows.map((r: any) => ({
        line: r.line,
        ok: r.ok,
        updated: r.updated ?? false,
        ...(withDecision ? { decision: r.decision } : {}),
        error: r.error ? r.error.replace(/".*?"/g, '"…"') : undefined,
      }));
    const previewRows = strip(pre.body.rows, false);
    const applyRows = strip(applied.body.rows, false);
    expect(previewRows).toEqual(applyRows);

    // The catalogue actually moved (apply is not a silent no-op): 3 fixture
    // rows + the 3 creates (Fresh One/Two + the Phantom Brand row) = 6.
    const db = dbh();
    expect(counts(db).products).toBe(6);
    db.close();
  });

  it('4. NO INVENTION: rows without price/rating/image store NULL/"" — never a fabricated fact', async () => {
    const csv = [
      'name,category,brand,asin,status',
      'Bare Import Row,Incident Beauty,Incident Brand,B0BARE0001,draft',
    ].join('\n') + '\n';
    const applied = await call(csv, false);
    expect(applied.status).toBe(200);
    expect(applied.body.imported).toBe(1);

    const db = dbh();
    const row = db.prepare(
      "SELECT current_price, currency, rating, review_count, primary_image FROM products WHERE slug = 'bare-import-row'",
    ).get() as any;
    db.close();
    // The row the operator wrote is the row on disk: absent cells are NULL,
    // never 0, never a defaulted currency, never an invented image URL.
    expect(row.current_price).toBeNull();
    expect(row.currency).toBeNull();
    expect(row.rating).toBeNull();
    expect(row.review_count).toBeNull();
    expect(row.primary_image).toBe('');
  });

  it('5. the route integrity gate fires when the after-snapshot reports drift', async () => {
    // Poison ONLY the route's AFTER snapshot (3rd COUNT-products query in the
    // preview flow: before, after-products, …): the gate must refuse with 500
    // instead of returning a report built on a drifted world.
    const dbAny = require('@/lib/db').default() as any;
    const orig = dbAny.prepare.bind(dbAny);
    let countCalls = 0;
    const spy = jest.spyOn(dbAny, 'prepare').mockImplementation((sql: string) => {
      const stmt = orig(sql);
      if (/COUNT\(\*\)\s+AS n FROM products/.test(sql)) {
        countCalls++;
        if (countCalls === 2) {
          return { get: () => ({ n: 999999 }) } as any;
        }
      }
      return stmt;
    });
    try {
      const res = await call(FIXTURE_CSV, true);
      expect(res.status).toBe(500);
      expect(JSON.stringify(res.body)).toMatch(/preview integrity failure/);
    } finally {
      spy.mockRestore();
    }
  });
});

test('US-only merchant CSV has exact draft-only preview/apply and refuses duplicate or publication',async()=>{
 const csv='name,sku,category,brand,status,currency,global_market_scope,global_active,india_active,global_affiliate_url,global_store_label,global_affiliate_network,primary_image,image_source\nExact US Scoped Fixture,CJ-7889430-123456789,Incident Beauty,Incident Brand,draft,USD,us_only,yes,no,https://affiliate.example.com/verified,Example Merchant,CJ Affiliate,/api/uploads/example.jpg,supplier-permissioned\n';
 const beforeDb=dbh(),before=counts(beforeDb);beforeDb.close();
 const pre=await call(csv,true);
 expect(pre.status).toBe(200);expect(pre.body.counts['would-insert']).toBe(1);
 const afterPreview=dbh();expect(counts(afterPreview)).toEqual(before);afterPreview.close();
 const applied=await call(csv,false);
 expect(applied.status).toBe(200);expect(applied.body.created).toBe(1);expect(applied.body.updated).toBe(0);expect(applied.body.failed).toBe(0);
 const rowDb=dbh();
 expect(rowDb.prepare("SELECT status,currency,global_market_scope,global_active,india_active,india_affiliate_url,us_affiliate_url,affiliate_url FROM products WHERE name='Exact US Scoped Fixture'").get()).toEqual({
  status:'draft',currency:'USD',global_market_scope:'us_only',global_active:1,india_active:0,india_affiliate_url:'',us_affiliate_url:'',affiliate_url:''});
 expect(()=>rowDb.prepare("UPDATE products SET status='published' WHERE name='Exact US Scoped Fixture'").run()).toThrow();
 rowDb.close();
 const duplicate=await call(csv,true);expect(duplicate.body.counts['would-insert']).toBe(0);expect(duplicate.body.counts['would-update']).toBe(0);
 const publication=await call(csv.replace(',draft,',',published,'),true);
 expect(publication.body.counts['would-insert']).toBe(0);expect(publication.body.rows[0].error).toMatch(/US-only/);
});
