/**
 * OWNER BRAND-BUG, STEP 1 (2026-09-21): the red reproduction.
 *
 * Drives the REAL editor path against the REAL schema, exactly as
 * ProductEditor.tsx does it:
 *   1. adminFetch('/api/brands')                       → the editor's brand
 *      option source (ProductEditor.tsx:40)
 *   2. <option key={b.id} value={b.id}>{b.name}</option>
 *      (ProductEditor.tsx:357) — with NO id in the rows, React renders the
 *      option WITHOUT a value attribute, so the browser submits the option's
 *      TEXT (the brand NAME) as form.brand_id
 *   3. POST /api/admin/products with that value        → Save Draft
 *
 * Live-verified on the scratch stack before this test was written (pass C):
 *   brand_id = "<name>" → 400
 *   field_errors.brand_id: "Selected brand does not exist — choose a brand
 *   from the list"
 * which is the owner-observed message, character for character.
 *
 * The test fails (RED) until step 2 lands an id-bearing admin brand lookup
 * and repoints the editor. Assertions are written in their POST-fix (GREEN)
 * form so the same file documents both the defect and the contract.
 */
import Database from 'better-sqlite3';
import bcryptjs from 'bcryptjs';
import jwt from 'jsonwebtoken';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = require('os').tmpdir() + `/alaya-brand-wiring-${Date.now()}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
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

function makeRequest(url: string, method: string, body?: unknown) {
  return new Request(`http://localhost${url}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(holder.auth ? { authorization: holder.auth } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  } as RequestInit);
}

async function callHandler(
  mod: Record<string, unknown>,
  name: string,
  req: Request,
  routeParams?: unknown,
): Promise<Response> {
  const handler = mod[name];
  if (typeof handler !== 'function') {
    throw new Error(`${name} handler DOES NOT EXIST on this route module (would be a bare 405 in production).`);
  }
  return (handler as any)(req, routeParams);
}

describe('admin brand lookup wiring (owner brand bug, step 1 reproduction)', () => {
  let adminToken = '';
  let brandId = '';
  const BRAND_NAME = 'Wiring Test Brand';
  const BRAND_SLUG = 'wiring-test-brand';

  beforeAll(async () => {
    const { initializeDatabase, seedRoles, seedAdmin } = await import('@/lib/schema');
    initializeDatabase();
    seedRoles();
    seedAdmin();

    const db = new Database(tmpDbPath);
    db.pragma('foreign_keys = ON');
    db.prepare("INSERT INTO brands (id, name, slug) VALUES ('brand-wiring-1', ?, ?)").run(BRAND_NAME, BRAND_SLUG);
    db.prepare("UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE username = 'admin'").run();
    const adminUser = db.prepare("SELECT id, email FROM users WHERE username = 'admin'").get() as any;
    db.close();
    brandId = 'brand-wiring-1';

    adminToken = jwt.sign(
      { id: adminUser.id, email: adminUser.email, role: 'super_admin' },
      SECRET,
      { expiresIn: '1h' },
    );
  });

  it('the editor brand-option source carries a resolvable id for every row', async () => {
    holder.auth = `Bearer ${adminToken}`;
    // The EXACT call ProductEditor.tsx makes (repointed 2026-09-21): the
    // admin twin whose GET returns id-bearing rows.
    const { GET } = await import('@/app/api/admin/brands/route');
    const res = await callHandler({ GET }, 'GET', makeRequest('/api/admin/brands', 'GET'));
    expect(res.status).toBe(200);
    const data = await res.json();
    const rows = data.brands || data;
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(typeof row.id).toBe('string');
      expect(row.id.length).toBeGreaterThan(0);
      expect(typeof row.name).toBe('string');
    }
    const wired = rows.find((r: any) => r.id === brandId);
    expect(wired?.name).toBe(BRAND_NAME);
  });

  it('selecting the brand by its visible label and saving produces a draft wired to that brand', async () => {
    holder.auth = `Bearer ${adminToken}`;
    // Drive the REAL editor flow: load the option list the editor loads,
    // pick the option by its visible label, and read the value the DOM
    // would submit. With value={b.id} on an id-bearing row the submitted
    // brand_id IS the id. Pre-fix, React renders <option> WITHOUT a value
    // attribute, and the browser substitutes the option TEXT (the name) —
    // reproduced here by deriving the submission from the row shape itself.
    const brandsRoute = await import('@/app/api/admin/brands/route');
    const list = await callHandler(brandsRoute, 'GET', makeRequest('/api/admin/brands', 'GET'));
    const rows = (await list.json()).brands || [];
    const chosen = rows.find((r: any) => r.name === BRAND_NAME);
    expect(chosen).toBeTruthy();
    // <option key={b.id} value={b.id}> with undefined id → no value attr →
    // browser submits the text content:
    const submittedValue: string = typeof chosen.id === 'string' && chosen.id ? chosen.id : chosen.name;

    const editor = await import('@/app/api/admin/products/route');
    const res = await callHandler(editor, 'POST', makeRequest('/api/admin/products', 'POST', {
      name: 'Wiring Test Product',
      brand_id: submittedValue,
      short_description: 'Created via the editor wiring contract.',
      status: 'draft',
    }));
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.id).toBeTruthy();

    // Read back through the admin route: the saved row must carry the id of
    // the brand whose label the editor displayed.
    const { GET: GET_ID } = await import('@/app/api/admin/products/[id]/route');
    const back = await callHandler(
      { GET: GET_ID },
      'GET',
      makeRequest(`/api/admin/products/${data.id}`, 'GET'),
      { params: Promise.resolve({ id: data.id }) },
    );
    expect(back.status).toBe(200);
    const prod = (await back.json()).product;
    expect(prod.brand_id).toBe(brandId);
  });

  it('RED GUARD: the name-submission the value-less option produces must NEVER be valid', async () => {
    holder.auth = `Bearer ${adminToken}`;
    // This is what the browser sends today (option text as the value). The
    // server must refuse it with the field-level error — never a 500, never
    // a silent NULL brand. It currently does refuse (400) — this assertion
    // pins that the refusal targets the FIELD, so if step 2 ever regresses
    // the validation while "fixing" the lookup, this test still trips.
    const editor = await import('@/app/api/admin/products/route');
    const res = await callHandler(editor, 'POST', makeRequest('/api/admin/products', 'POST', {
      name: 'Wiring Test Product (name-as-value)',
      brand_id: BRAND_NAME, // what a value-less <option> submits
      status: 'draft',
    }));
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.field_errors?.brand_id || data.errors?.join(' ')).toMatch(/brand/i);
  });
});
