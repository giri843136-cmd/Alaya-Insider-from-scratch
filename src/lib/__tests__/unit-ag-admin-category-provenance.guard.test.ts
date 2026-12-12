/**
 * UNIT AG — ADMIN CATEGORY IMAGE PROVENANCE EDITING + IMPORT READINESS.
 *
 * Owner-approved follow-ups (2026-09-29, "go ahead with all of them"):
 *   1. The admin categories editor shows/edits the category IMAGE path and its
 *      image_source — the same standing provenance contract Unit J gave
 *      products (three lawful values; junk normalizes to '' = UNVERIFIED;
 *      never blocked, always visible). The categories table has carried the
 *      image_source column since AE (additive ALTER), but NO admin surface can
 *      read or write it — this unit closes that gap.
 *   2. Import readiness: the import machinery must resolve all 14 AE grid
 *      slugs (+ the Furniture main) and keep refusing unknown categories; the
 *      owner's mapping guide gains the furniture-rows note as IMPORT-MAPPING.md.
 *
 * RED-FIRST: written before any implementation change.
 */
import Database from 'better-sqlite3';
import os from 'os';
import fs from 'fs';
import path from 'path';

const tmpDbPath = os.tmpdir() + `/alaya-unit-ag-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
process.env.AUTH_SECRET = 'test-secret-value-0123456789abcdef';
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({
  v4: () => `ag-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
}));
jest.mock('next/headers', () => ({ headers: async () => ({ get: () => undefined }) }));

afterAll(() => { try { fs.unlinkSync(tmpDbPath); } catch {} });

// AS-1 re-pin (2026-11-19): the AE-era grid was superseded by the master
// plan; the import-readiness law is unchanged, so it is now exercised against
// the plan's live home-kitchen children (names read from the seeded tree).
const GRID: Array<{ name: string; slug: string }> = [
  { name: 'Home & Décor', slug: 'home-decor' },
  { name: 'Furniture by Room', slug: 'furniture-by-room' },
  { name: 'Dreamland Essentials', slug: 'dreamland-essentials' },
  { name: 'The Kitchen Table', slug: 'the-kitchen-table' },
  { name: 'Bath Rituals', slug: 'bath-rituals' },
  { name: 'Organised Living', slug: 'organised-living' },
  { name: 'Home Care & Cleaning', slug: 'home-care-cleaning' },
  { name: 'Light & Ventilation', slug: 'light-ventilation' },
];
const GRID_SLUGS = GRID.map((g) => g.slug);

/** Read a repo file as text (source pins). */
const readSrc = (rel: string): string =>
  fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

describe('UNIT AG — admin category provenance (API)', () => {
  let db: Database.Database;
  let fixtureId: string;
  const admin = { id: 'ag-admin', role_id: 'r', permissions: { all: true } };

  beforeAll(async () => {
    const schema = await import('@/lib/schema');
    schema.initializeDatabase();
    schema.seedRoles();
    schema.seedAdmin();
    db = new Database(tmpDbPath);
    // The row the editor edits — a plain category the suite owns.
    db.prepare(
      "INSERT INTO categories (id, name, slug, description, image, parent_id, sort_order) VALUES ('ag-fix', 'AG Provenance Cat', 'ag-provenance-cat', 'fixture', '', NULL, 99)",
    ).run();
    fixtureId = 'ag-fix';
  });

  /** Swap getAuthUser for the duration of a handler call. */
  const withAuth = async <T>(fn: () => Promise<T>): Promise<T> => {
    const authMod = await import('@/lib/auth');
    const original = (authMod as any).getAuthUser;
    (authMod as any).getAuthUser = async () => admin;
    try {
      return await fn();
    } finally {
      (authMod as any).getAuthUser = original;
    }
  };

  const NextRequestCtor = () => (require('next/server')).NextRequest;

  const stored = (id: string): any =>
    db.prepare('SELECT * FROM categories WHERE id = ?').get(id);

  test('POST create persists a lawful image_source and the admin list returns it', async () => {
    const { POST } = await import('@/app/api/categories/route');
    const { GET } = await import('@/app/api/categories/route');
    const mk = () =>
      new (NextRequestCtor())('http://localhost/api/categories', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: 'AG Created Cat',
          slug: 'ag-created-cat',
          image: '/images/categories/air-climate.jpg',
          image_source: 'Owner-Generated', // case/space-tolerant input
        }),
      });
    const res = await withAuth(() => POST(mk()));
    expect(res.status).toBe(201);

    const list = await withAuth(() =>
      GET(new (NextRequestCtor())('http://localhost/api/categories?flat=true&admin=true', { method: 'GET' })),
    );
    const body = await list.json();
    const row = body.categories.find((c: any) => c.slug === 'ag-created-cat');
    expect(row).toBeTruthy();
    expect(row.image).toBe('/images/categories/air-climate.jpg');
    expect(row.image_source).toBe('owner-generated');
  });

  test('PUT updates image_source through the ONE validator; junk normalizes to UNVERIFIED', async () => {
    const { PUT } = await import('@/app/api/categories/[id]/route');
    const mk = (over: any = {}) =>
      new (NextRequestCtor())(`http://localhost/api/categories/${fixtureId}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'AG Provenance Cat', slug: 'ag-provenance-cat', ...over }),
      });

    // Lawful value with case/whitespace noise normalizes to the exact token.
    const r1 = await withAuth(() => PUT(mk({ image_source: 'Supplier-Permissioned ' }), { params: Promise.resolve({ id: fixtureId }) }));
    expect(r1.status).toBe(200);
    expect(stored(fixtureId).image_source).toBe('supplier-permissioned');

    // Junk is NEVER provenance — normalizes to '' (UNVERIFIED), never blocked.
    const r2 = await withAuth(() => PUT(mk({ image_source: 'pulled off the listing' }), { params: Promise.resolve({ id: fixtureId }) }));
    expect(r2.status).toBe(200);
    expect(stored(fixtureId).image_source).toBe('');

    // An explicit '' clears (admin semantics — the owner chose UNVERIFIED).
    await withAuth(() => PUT(mk({ image_source: 'owner-photographed' }), { params: Promise.resolve({ id: fixtureId }) }));
    expect(stored(fixtureId).image_source).toBe('owner-photographed');
    const r3 = await withAuth(() => PUT(mk({ image_source: '' }), { params: Promise.resolve({ id: fixtureId }) }));
    expect(r3.status).toBe(200);
    expect(stored(fixtureId).image_source).toBe('');
  });

  test('PUT without an image_source key KEEPS the stored value (never silently cleared)', async () => {
    const { PUT } = await import('@/app/api/categories/[id]/route');
    db.prepare("UPDATE categories SET image_source = 'owner-generated' WHERE id = ?").run(fixtureId);
    const mk = () =>
      new (NextRequestCtor())(`http://localhost/api/categories/${fixtureId}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'AG Provenance Cat', slug: 'ag-provenance-cat', description: 'touched' }),
      });
    const res = await withAuth(() => PUT(mk(), { params: Promise.resolve({ id: fixtureId }) }));
    expect(res.status).toBe(200);
    expect(stored(fixtureId).image_source).toBe('owner-generated');
  });

  test('GET single (admin [id] route) returns image + image_source on the category', async () => {
    const { GET } = await import('@/app/api/categories/[id]/route');
    db.prepare("UPDATE categories SET image = '/images/categories/wall-art.jpg', image_source = 'owner-generated' WHERE id = ?").run(fixtureId);
    const res = await withAuth(() =>
      GET(new (NextRequestCtor())(`http://localhost/api/categories/${fixtureId}`, { method: 'GET' }), { params: Promise.resolve({ id: fixtureId }) }),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.category.image).toBe('/images/categories/wall-art.jpg');
    expect(body.category.image_source).toBe('owner-generated');
  });

  test('PROVENANCE LEAK GUARD: the public projection never carries image_source', async () => {
    const { GET } = await import('@/app/api/categories/route');
    const pub = await GET(new (NextRequestCtor())('http://localhost/api/categories?flat=true', { method: 'GET' }));
    const body = await pub.json();
    const row = body.categories.find((c: any) => c.slug === 'ag-provenance-cat');
    expect(row).toBeTruthy();
    expect('image_source' in row).toBe(false);
  });
});

describe('UNIT AG — admin categories editor (UI source pins)', () => {
  const pageSrc = () => readSrc(path.join('src', 'app', 'admin', 'categories', 'page.tsx'));

  test('the editor imports the provenance family and mounts the banner', () => {
    const src = pageSrc();
    expect(src).toMatch(/import\s*{[^}]*ProvenanceBanner[^}]*}\s*from\s*'@\/lib\/image-provenance'/);
    expect(src).toContain('<ProvenanceBanner');
  });

  test('the edit form carries an Image provenance field driven by the ONE lawful-value constant', () => {
    const src = pageSrc();
    expect(src).toMatch(/Image provenance/i);
    // No hand-typed option list: the select maps the exported IMAGE_SOURCES.
    expect(src).toMatch(/IMAGE_SOURCES\.map/);
    // The Category shape carries the column the API now returns.
    expect(src).toMatch(/image_source:\s*string/);
    // The editor state can set it.
    expect(src).toMatch(/image_source/);
  });
});

describe('UNIT AG — API source pins (the write paths use the ONE validator)', () => {
  test('categories route: admin field set includes image_source, public set does not; POST normalizes', () => {
    const src = readSrc(path.join('src', 'app', 'api', 'categories', 'route.ts'));
    expect(src).toMatch(/import\s*{\s*normalizeImageSource\s*}\s*from\s*'@\/lib\/image-provenance'/);
    const adminFields = src.match(/CATEGORY_ADMIN_FIELDS\s*=\s*\[([\s\S]*?)\]/);
    expect(adminFields).toBeTruthy();
    expect(adminFields![1]).toContain('image_source');
    const publicFields = src.match(/CATEGORY_PUBLIC_FIELDS\s*=\s*\[([\s\S]*?)\]/);
    expect(publicFields).toBeTruthy();
    expect(publicFields![1]).not.toContain('image_source');
    const postBody = src.slice(src.indexOf('export async function POST'));
    expect(postBody).toContain('image_source');
    expect(postBody).toMatch(/normalizeImageSource/);
  });

  test('categories [id] route: PUT normalizes, absent key keeps stored', () => {
    const src = readSrc(path.join('src', 'app', 'api', 'categories', '[id]', 'route.ts'));
    expect(src).toMatch(/import\s*{\s*normalizeImageSource\s*}\s*from\s*'@\/lib\/image-provenance'/);
    expect(src).toMatch(/image_source\s*=\s*\?/); // in the UPDATE statement
    // keep-if-absent semantics pinned (the products PUT pattern, copied).
    expect(src).toMatch(/data\.image_source\s*!==\s*undefined\s*\?\s*normalizeImageSource/);
  });
});

describe('UNIT AG — import readiness against the AE tree', () => {
  let db: Database.Database;

  beforeAll(async () => {
    const schema = await import('@/lib/schema');
    schema.initializeDatabase();
    db = new Database(tmpDbPath);
  });

  test('every live grid slug + the Furniture main resolve as import categories', async () => {
    const { findCategoryId } = await import('@/lib/import-apply');
    // AS-1: `furniture` is a parked legacy row that a fresh host does not
    // mint (drift rows are never resurrected) — the Furniture CLASS now lives
    // under home-kitchen's children, which the guide pins.
    for (const slug of [...GRID_SLUGS, 'home-kitchen']) {
      const id = findCategoryId(db, slug);
      expect(id).toBeTruthy();
    }
  });

  test('display names resolve by EXACT name — ampersand names cannot ride the slug path (pinned honestly)', async () => {
    const { findCategoryId } = await import('@/lib/import-apply');
    const { slugifyName } = await import('@/lib/product-import');
    // Every grid Name resolves directly (exact name match):
    for (const g of GRID) {
      expect(findCategoryId(db, g.name)).toBeTruthy();
    }
    // Non-ampersand names ALSO slugify to their URL slug — either CSV spelling works:
    expect(slugifyName('Little Rooms')).toBe('little-rooms');
    expect(slugifyName('Wall Art')).toBe('wall-art');
    expect(slugifyName('Furniture')).toBe('furniture');
    // PINNED HONESTLY: EVERY ampersand name slugifies with "and" —
    // slugify("Décor & Styling") = "decor-and-styling", slugify("Home & Kitchen") =
    // "home-and-kitchen" — so ampersand-named categories resolve ONLY by their
    // exact Name cell. The import guide must instruct exact-Name cells for those rows.
    expect(slugifyName('Décor & Styling')).toBe('decor-and-styling');
    expect(slugifyName('Home & Kitchen')).toBe('home-and-kitchen');
  });

  test('one sample row per grid sub inserts; unknown category stays refused (W ruling)', async () => {
    const { insertProduct, buildIdentityMaps } = await import('@/lib/import-apply');
    const { slugifyName } = await import('@/lib/product-import');
    const identity = buildIdentityMaps(db);
    const adminUser = db.prepare("SELECT id FROM users WHERE username = 'admin'").get() as any;
    const uid = adminUser?.id || 'ag-admin';
    let n = 0;
    for (const slug of GRID_SLUGS) {
      const row: any = {
        line: n + 1,
        name: `AG Import Probe ${n}`,
        category: slug,
        brand: '',
        slug: slugifyName(`AG Import Probe ${n}`),
        short_description: '', why_we_recommend: '', best_for: '',
        pros: [], cons: [], tags: [], buying_advice: '',
        primary_image: '', image_source: 'owner-photographed',
        india_asin: null, us_asin: null,
        current_price: 199, currency: 'INR', rating: null, review_count: null,
        status: 'draft', seo_title: '', seo_description: '',
        errors: [], warnings: [], statusSupplied: true,
      };
      const outcome = insertProduct(db, row, uid, identity);
      if (!outcome.ok) throw new Error(`${slug} refused: ${outcome.error}`);
      n++;
    }
    expect(n).toBe(GRID_SLUGS.length); // the plan's live child count

    const unknown: any = {
      line: 99, name: 'AG Unknown Cat Row', category: 'Sample Category', brand: '',
      slug: 'ag-unknown-cat-row', short_description: '', why_we_recommend: '', best_for: '',
      pros: [], cons: [], tags: [], buying_advice: '', primary_image: '', image_source: '',
      india_asin: null, us_asin: null, current_price: null, currency: null,
      rating: null, review_count: null, status: 'draft', seo_title: '', seo_description: '',
      errors: [], warnings: [], statusSupplied: true,
    };
    const refused = insertProduct(db, unknown, uid, identity);
    expect(refused.ok).toBe(false);
    expect(refused.error).toMatch(/Unknown category/);
  });

  test('CSV parser: lawful image_source values survive; junk normalizes to UNVERIFIED', async () => {
    const { parseImportCsv } = await import('@/lib/product-import');
    const csv = [
      'name,category,image_source',
      'AG Parse Row One,Home & Kitchen,Owner-Generated',
      'AG Parse Row Two,Home & Kitchen,pulled off the listing',
    ].join('\n');
    const { rows } = parseImportCsv(csv);
    expect(rows).toHaveLength(2);
    expect(rows[0].image_source).toBe('owner-generated');
    expect(rows[1].image_source).toBe('');
  });
});

describe('UNIT AG — the import mapping guide (furniture-rows note on the record)', () => {
  const guide = () => readSrc('IMPORT-MAPPING.md');

  test('IMPORT-MAPPING.md exists with the live Home & Kitchen children named', () => {
    const src = guide();
    for (const g of GRID) {
      expect(src).toContain(g.name);
      expect(src).toContain(g.slug);
    }
    expect(src).toContain('furniture');
    expect(src.toLowerCase()).toMatch(/never auto-create/);
    expect(src.toLowerCase()).toMatch(/one home/);
    // The ampersand caveat MUST be on the record (slug resolution does not
    // apply to "Home & Décor"-class names — pinned fact above). AS-1 re-pin:
    // the live example is home-decor, whose slugified form is home-and-decor.
    expect(src).toMatch(/home-and-decor/);
  });

  test('RUNBOOK import section matches the P4 refusal rule (stale "created if missing" corrected)', () => {
    const runbook = readSrc('RUNBOOK.md');
    expect(runbook).not.toContain('created if missing');
    expect(runbook.toLowerCase()).toMatch(/never auto-creates categories|must already exist/);
  });
});
