/**
 * OWNER BRAND-BUG, STEP 5 (2026-09-21): the permanent gate.
 *
 * Owner ruling, verbatim requirements:
 *   - NOT label-only: the failure was <option value={undefined}> and the
 *     label was present, so a test that selects by visible label alone
 *     would PASS on the broken tree.
 *   - Every select gate asserts TWO things: (a) no option in the rendered
 *     markup has an absent or empty value attribute, and (b) the saved row
 *     on disk carries the matching id.
 *   - "A test that cannot fail against the pre-fix tree is not a guard."
 *   - The same empty-value assertion applies to EVERY admin form, not just
 *     the product editor.
 *
 * Implementation:
 *   LAYER 1 (markup-equivalent, per select, EVERY admin form): the row
 *   arrays that RENDER options are validated with validateSelectOptionContract()
 *   — no row may render as <option value={undefined}> or value="" or with an
 *   empty label. Layer 1 fails against the pre-fix tree by construction
 *   (brand rows had no id).
 *   LAYER 2 (disk): a submission derived FROM THE OPTION LIST (not from a
 *   hardcoded id) must persist the matching id on the saved row — asserted
 *   against the real schema through the real admin handlers.
 *
 * Row-mapped selects in admin sources (static-value selects excluded —
 * their option values are literals in source, enumerated in the queue):
 *   ProductEditor.tsx: brands, categories, subcategories
 *   admin/categories/page.tsx: parent-category select
 */
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = require('os').tmpdir() + `/alaya-select-contract-${Date.now()}.db`;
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

import {
  validateSelectOptionContract,
  savedRowCarriesSelectedId,
} from '@/lib/admin-select-contract';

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

describe('step 5 · LAYER 1: the validator itself fails against the PRE-FIX tree', () => {
  it('flags the exact pre-fix shape: rows with NO id (the reproduced defect)', () => {
    const preFixBrandRows = [
      { name: 'Le Creuset', slug: 'le-creuset', product_count: 5 },
      { name: 'Aesop', slug: 'aesop', product_count: 4 },
    ];
    const failures = validateSelectOptionContract(preFixBrandRows);
    expect(failures).toHaveLength(2);
    expect(failures.every(f => f.problem === 'missing-id')).toBe(true);
  });

  it('flags empty-string and null ids and empty labels (the other renderable defects)', () => {
    const failures = validateSelectOptionContract([
      { id: '', name: 'Empty id' },
      { id: null, name: 'Null id' },
      { id: 'ok', name: '' },
      { id: 'ok', name: undefined },
    ]);
    const problems = failures.map(f => f.problem).sort();
    expect(problems).toContain('empty-id');
    expect(problems).toContain('missing-id');
    expect(problems).toContain('empty-label');
    expect(problems).toContain('missing-label');
  });

  it('passes a healthy option list (the post-fix shape)', () => {
    expect(validateSelectOptionContract([
      { id: 'b1', name: 'Le Creuset' },
      { id: 'b2', name: 'Aesop' },
    ])).toEqual([]);
  });
});

describe('step 5 · LAYER 1 live: EVERY admin row-mapped select source serves contract-clean options', () => {
  let adminToken = '';

  beforeAll(async () => {
    const { initializeDatabase, seedRoles, seedAdmin } = await import('@/lib/schema');
    initializeDatabase();
    seedRoles();
    seedAdmin();
    const db = new Database(tmpDbPath);
    db.pragma('foreign_keys = ON');
    db.prepare("INSERT INTO brands (id, name, slug) VALUES ('b-live', 'Live Brand', 'live-brand')").run();
    db.prepare("INSERT INTO categories (id, name, slug, parent_id) VALUES ('c-root', 'Root Cat', 'root-cat', NULL)").run();
    db.prepare("INSERT INTO categories (id, name, slug, parent_id) VALUES ('c-child', 'Child Cat', 'child-cat', 'c-root')").run();
    db.prepare("UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE username = 'admin'").run();
    const adminUser = db.prepare("SELECT id, email FROM users WHERE username = 'admin'").get() as any;
    db.close();
    adminToken = jwt.sign(
      { id: adminUser.id, email: adminUser.email, role: 'super_admin' },
      SECRET,
      { expiresIn: '1h' },
    );
    holder.auth = `Bearer ${adminToken}`;
  });

  it('product editor brand options (/api/admin/brands — the repointed source)', async () => {
    const { GET } = await import('@/app/api/admin/brands/route');
    const res = await callHandler({ GET }, 'GET', makeRequest('/api/admin/brands', 'GET'));
    expect(res.status).toBe(200);
    const rows = (await res.json()).brands || [];
    expect(rows.length).toBeGreaterThan(0);
    // THE assertion the pre-fix tree cannot pass:
    expect(validateSelectOptionContract(rows)).toEqual([]);
  });

  it('product editor category options (/api/admin/categories?flat=true&admin=true)', async () => {
    const { GET } = await import('@/app/api/admin/categories/route');
    const res = await callHandler(
      { GET },
      'GET',
      makeRequest('/api/admin/categories?flat=true&admin=true', 'GET'),
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    const rows = data.categories || data;
    expect(rows.length).toBeGreaterThan(0);
    expect(validateSelectOptionContract(rows)).toEqual([]);
  });

  it('lightweight authenticated editor options provide IDs without catalogue counts', async () => {
    const { GET:brands }=await import('@/app/api/admin/brands/route');
    const { GET:categories }=await import('@/app/api/admin/categories/route');
    const b=await callHandler({GET:brands},'GET',makeRequest('/api/admin/brands?options=1','GET'));
    const c=await callHandler({GET:categories},'GET',makeRequest('/api/admin/categories?flat=true&admin=true&options=1','GET'));
    expect(b.status).toBe(200);expect(c.status).toBe(200);
    const brand=(await b.json()).brands[0]; const category=(await c.json()).categories[0];
    expect(Object.keys(brand).sort()).toEqual(['id','name']);
    expect(Object.keys(category).sort()).toEqual(['id','name','parent_id','slug','sort_order']);
    expect(b.headers.get('cache-control')).toContain('no-store');
    expect(c.headers.get('cache-control')).toContain('no-store');
  });

  it('product editor subcategory options (the admin=true children arrays)', async () => {
    const { GET } = await import('@/app/api/admin/categories/route');
    const res = await callHandler(
      { GET },
      'GET',
      makeRequest('/api/admin/categories?admin=true', 'GET'),
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    const roots = data.categories || data;
    const kids: unknown[] = roots.flatMap((r: any) => r.children || []);
    expect(kids.length).toBeGreaterThan(0);
    expect(validateSelectOptionContract(kids)).toEqual([]);
  });

  it('categories editor parent select (same admin categories source)', async () => {
    const { GET } = await import('@/app/api/admin/categories/route');
    const res = await callHandler(
      { GET },
      'GET',
      makeRequest('/api/admin/categories?flat=true&admin=true', 'GET'),
    );
    const data = await res.json();
    const rows = data.categories || data;
    expect(validateSelectOptionContract(rows)).toEqual([]);
  });
});

describe('step 5 · LAYER 2: submission derived FROM the option list persists the matching id on disk', () => {
  it('brand option picked from the live list → saved product row carries that option id', async () => {
    // 1. Load the option list exactly as the editor does.
    const brandsRoute = await import('@/app/api/admin/brands/route');
    const list = await callHandler(brandsRoute, 'GET', makeRequest('/api/admin/brands', 'GET'));
    const rows = (await list.json()).brands || [];
    // 2. Pick the option by its visible label (as an editor would)…
    const chosen = rows.find((r: any) => r.name === 'Live Brand');
    expect(chosen).toBeTruthy();
    // …and derive the DOM-submitted value: with a contract-clean row the
    // option renders value="<id>", so that is what the form submits.
    expect(chosen.id).toBeTruthy();
    const submittedValue = String(chosen.id);
    // 3. Save through the real admin handler.
    const editor = await import('@/app/api/admin/products/route');
    const res = await callHandler(editor, 'POST', makeRequest('/api/admin/products', 'POST', {
      name: 'Step 5 Disk Product',
      brand_id: submittedValue,
      status: 'draft',
    }));
    expect(res.status).toBe(201);
    const data = await res.json();
    // 4. Read the row back ON DISK through the real schema.
    const db = new Database(tmpDbPath, { readonly: true });
    const saved = db.prepare('SELECT brand_id FROM products WHERE id = ?').get(data.id) as any;
    db.close();
    expect(saved).toBeTruthy();
    expect(savedRowCarriesSelectedId(saved.brand_id, submittedValue)).toBe(true);
  });
});
