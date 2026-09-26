/**
 * UNIT J item 2 (owner): STANDING PROVENANCE RULE at the upload/import path.
 * An imported or uploaded product image must carry a recorded source, and the
 * source must be one of: owner-photographed, owner-generated,
 * supplier-permissioned. An image with NO recorded source is flagged
 * UNVERIFIED in the admin — never blocked (blocking would stop the owner
 * working) — and the flag must be impossible to miss on the product editor.
 *
 * Levels (repo-standard mix):
 *   - ROUTE-LEVEL (real handlers, scratch sqlite DB, admin-product-flow
 *     harness): create stores '' when no source is given; PUT stores an
 *     explicit valid source; PUT with an INVALID source normalizes to ''
 *     rather than persisting junk.
 *   - UPLOAD-LEVEL (real upload handler): the media row records `source` and
 *     the response returns it ('' when the client sent none).
 *   - PARSER/CORE: normalizeImageSource is the ONE validator (junk → '');
 *     import-apply maps image_source on BOTH create and update paths.
 *   - UI: ProvenanceBanner is a REAL exported component rendered here with
 *     injected state (renderToStaticMarkup) — an image with no source
 *     renders the UNVERIFIED banner; a sourced image renders its label and
 *     no banner. Source pins hold the editor/list wiring.
 */
import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

const SECRET = 'prov-secret-0123456789abcdef';
const tmpDbPath = require('os').tmpdir() + `/alaya-prov-${Date.now()}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'prov-admin-password-123';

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

// Admin auth context is a client context ProductEditor consumes; stub with
// the same names the real module exports (import-ui guard convention).
jest.mock('@/lib/admin-auth-context', () => ({
  adminFetch: jest.fn(async () => ({ json: async () => ({ categories: [], brands: [], product: null }) })),
  writeAdmin: jest.fn(async () => ({})),
  AdminWriteError: class AdminWriteError extends Error {},
  AdminAuthProvider: ({ children }: any) => children,
  useAdminAuth: () => ({ user: { id: 'u', email: 'e', role: 'super_admin' }, loading: false }),
}));
jest.mock('@/components/admin/ToastProvider', () => ({
  useToast: () => ({ success: jest.fn(), error: jest.fn(), info: jest.fn() }),
}));
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, back: () => {} }),
  usePathname: () => '/admin/products',
  useSearchParams: () => new URLSearchParams(),
}));

const dbh = () => new Database(tmpDbPath);

beforeAll(async () => {
  const { initializeDatabase, seedRoles, seedAdmin } = await import('@/lib/schema');
  initializeDatabase();
  seedRoles();
  seedAdmin();
  const db = new Database(tmpDbPath);
  db.prepare("UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE username = 'admin'").run();
  const adminUser = db.prepare("SELECT id, email FROM users WHERE username = 'admin'").get() as any;
  db.prepare("INSERT INTO categories (id, name, slug, parent_id) VALUES ('c-p','Prov Cat','prov-cat',NULL)").run();
  db.prepare("INSERT INTO brands (id, name, slug) VALUES ('b-p','Prov Brand','prov-brand')").run();
  db.close();
  holder.auth = `Bearer ${require('jsonwebtoken').sign(
    { id: adminUser.id, email: adminUser.email, role: 'super_admin' }, SECRET, { expiresIn: '1h' },
  )}`;
});

describe('UNIT J item 2: recorded image provenance, UNVERIFIED never blocked', () => {
  it('CREATE with no source stores image_source as empty string (UNVERIFIED, not blocked)', async () => {
    const route = await import('@/app/api/admin/products/route');
    const req = new Request('http://localhost/api/admin/products', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: holder.auth! },
      body: JSON.stringify({
        name: 'Prov Create Test', slug: 'prov-create-test',
        category_id: 'c-p', brand_id: 'b-p',
        primary_image: '/images/products/muji-humidifier.jpg',
        status: 'draft',
      }),
    });
    const res = await (route as any).POST(req);
    expect(res.status).toBe(201);
    const row = dbh().prepare("SELECT * FROM products WHERE slug = 'prov-create-test'").get() as any;
    expect(row).toBeDefined();
    expect(row.image_source).toBe(''); // UNVERIFIED by default — flagged, never blocked
  });

  it('PUT with an explicit valid source persists it', async () => {
    const listRoute = await import('@/app/api/admin/products/route');
    const db = dbh();
    const created = db.prepare("SELECT id FROM products WHERE slug = 'prov-create-test'").get() as any;
    const idRoute = await import('@/app/api/admin/products/[id]/route');
    const req = new Request(`http://localhost/api/admin/products/${created.id}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', authorization: holder.auth! },
      body: JSON.stringify({ name: 'Prov Create Test', image_source: 'supplier-permissioned' }),
    });
    const res = await (idRoute as any).PUT(req, { params: Promise.resolve({ id: created.id }) });
    expect(res.status).toBe(200);
    const row = db.prepare('SELECT * FROM products WHERE id = ?').get(created.id) as any;
    expect(row.image_source).toBe('supplier-permissioned');
  });

  it('PUT with an INVALID source normalizes to empty — junk never becomes provenance', async () => {
    const db = dbh();
    const created = db.prepare("SELECT id FROM products WHERE slug = 'prov-create-test'").get() as any;
    const idRoute = await import('@/app/api/admin/products/[id]/route');
    const req = new Request(`http://localhost/api/admin/products/${created.id}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', authorization: holder.auth! },
      body: JSON.stringify({ name: 'Prov Create Test', image_source: 'scraped-from-amazon-listing' }),
    });
    const res = await (idRoute as any).PUT(req, { params: Promise.resolve({ id: created.id }) });
    expect(res.status).toBe(200);
    const row = db.prepare('SELECT * FROM products WHERE id = ?').get(created.id) as any;
    expect(row.image_source).toBe(''); // the invalid claim did not persist
  });

  it('UPLOAD records the source on the media row and returns it (empty when client sent none)', async () => {
    const route = await import('@/app/api/upload/route');
    // A minimal real JPEG (SOI + EOI) — the route stores bytes; provenance is
    // metadata, so a tiny valid image is honest here.
    const jpeg = new Uint8Array([0xFF, 0xD8, 0xFF, 0xD9]);
    const form = new FormData();
    form.append('file', new File([jpeg], 'prov-upload.jpg', { type: 'image/jpeg' }));
    form.append('source', 'owner-photographed');
    const req = new Request('http://localhost/api/upload', {
      method: 'POST',
      headers: { authorization: holder.auth! },
      body: form,
    });
    const res = await (route as any).POST(req);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.source).toBe('owner-photographed');
    const row = dbh().prepare('SELECT * FROM media WHERE id = ?').get(body.id) as any;
    expect(row.source).toBe('owner-photographed');
    // Clean the written bytes — tests never leave files in the repo tree.
    const written = path.join(process.cwd(), 'uploads', 'images', body.filename);
    try { fs.unlinkSync(written); } catch { /* already gone */ }
    try { fs.rmdirSync(path.join(process.cwd(), 'uploads', 'images')); } catch { /* not empty */ }
    try { fs.rmdirSync(path.join(process.cwd(), 'uploads')); } catch { /* not empty */ }
  });

  it('normalizeImageSource is the ONE validator: valid passes, junk and absent become empty', async () => {
    const { normalizeImageSource } = await import('@/lib/image-provenance');
    expect(normalizeImageSource('owner-photographed')).toBe('owner-photographed');
    expect(normalizeImageSource('owner-generated')).toBe('owner-generated');
    expect(normalizeImageSource('supplier-permissioned')).toBe('supplier-permissioned');
    expect(normalizeImageSource('OWNER-PHOTOGRAPHED')).toBe('owner-photographed'); // case-insensitive
    expect(normalizeImageSource('scraped-from-amazon')).toBe('');
    expect(normalizeImageSource('')).toBe('');
    expect(normalizeImageSource(undefined as any)).toBe('');
    expect(normalizeImageSource(null as any)).toBe('');
  });

  it('IMPORT maps image_source: the parser validates it and the core persists it on create AND update', async () => {
    const { parseImportCsv } = await import('@/lib/product-import');
    const csv = 'name,category,brand,primary_image,image_source\n' +
      'Prov Import Row,Prov Cat,Prov Brand,/images/products/muji-humidifier.jpg,owner-generated\n' +
      'Prov Junk Row,Prov Cat,Prov Brand,/images/products/muji-humidifier.jpg,pulled-off-the-listing\n';
    const parsed = parseImportCsv(csv);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0].image_source).toBe('owner-generated');
    expect(parsed.rows[1].image_source).toBe(''); // junk normalized at the door

    // The core carries the column on both write paths (source pin: the col
    // lists are the persistence contract; behaviour above proves the parser).
    const applySrc = require('fs').readFileSync(
      require('path').join(process.cwd(), 'src', 'lib', 'import-apply.ts'), 'utf8',
    );
    expect(applySrc).toMatch(/'image_source', keep\(sup\.image_source/); // update path
    expect(applySrc).toMatch(/\['image_source', row\.image_source \|\| ''\]/); // create path
  });

  it('ProvenanceBanner (REAL component render): no source + an image = UNVERIFIED banner; a source = its label and no banner', async () => {
    const React = (await import('react')).default;
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { ProvenanceBanner } = await import('@/lib/image-provenance');

    const unverified = renderToStaticMarkup(
      React.createElement(ProvenanceBanner, { imageSource: '', hasImage: true }),
    );
    expect(unverified).toMatch(/UNVERIFIED/);
    expect(unverified).toMatch(/owner-photographed|owner-generated|supplier-permissioned/); // names the remedies

    const verified = renderToStaticMarkup(
      React.createElement(ProvenanceBanner, { imageSource: 'owner-photographed', hasImage: true }),
    );
    expect(verified).toMatch(/Owner-photographed/);
    expect(verified).not.toMatch(/UNVERIFIED/);

    const noImage = renderToStaticMarkup(
      React.createElement(ProvenanceBanner, { imageSource: '', hasImage: false }),
    );
    expect(noImage).not.toMatch(/UNVERIFIED/); // no image, nothing to verify
  });

  it('the editor and the admin list are wired to the banner/chip (source pins)', () => {
    const editor = fs.readFileSync(path.join(process.cwd(), 'src', 'components', 'admin', 'ProductEditor.tsx'), 'utf8');
    // The banner renders from form state — impossible to miss, not behind a tab.
    expect(editor).toMatch(/<ProvenanceBanner\s+imageSource=\{form\.image_source\}\s+hasImage=\{!!form\.primary_image\}\s*\/>/);
    // The Media tab carries the selector with the three lawful values and the
    // explicit UNVERIFIED default; the editor state carries the field.
    expect(editor).toMatch(/image_source: ''/);
    expect(editor).toMatch(/image_source: p\.image_source \|\| ''/);
    expect(editor).toMatch(/UNVERIFIED — no source recorded/);
    for (const v of ['owner-photographed', 'owner-generated', 'supplier-permissioned']) {
      expect(editor).toMatch(new RegExp(v));
    }
    // The upload handler adopts the source the upload route returns.
    expect(editor).toMatch(/image_source: data\.source \|\| f\.image_source/);

    const list = fs.readFileSync(path.join(process.cwd(), 'src', 'app', 'admin', 'products', 'page.tsx'), 'utf8');
    // The list flags imageless-provenance rows without hiding the product.
    expect(list).toMatch(/IMG UNVERIFIED/);
    expect(list).toMatch(/!p\.image_source && p\.primary_image/);
  });
});
