/**
 * UNIT 1 (owner run order, 2026-09-23): the CSV upload — the feature the
 * owner actually asked for.
 *
 * Contract under test:
 *   1. The admin import page is a FILE PICKER: choose a .csv, submit. No
 *      paste textarea, no instructions block, no required-columns prose, no
 *      warning banner, no insert-example button. "Download sample CSV" is
 *      generated from the REAL import contract (IMPORT_COLUMNS + the sample
 *      row lives in product-import.ts so it cannot drift from the parser).
 *   2. The importer REFUSES sample rows rather than trusting a name.
 *   3. Header map: case-insensitive + trimmed; absent column = absent field,
 *      NEVER an invented default; unknown columns are a NAMED warning, never
 *      an error, never a silent drop.
 *   4. Duplicate slugs: within the file AND across the catalogue — both
 *      reported on the row outcome.
 *   5. UTF-8 BOM + CRLF tolerated (Excel-on-Windows reality) — proven by an
 *      import, including a quoted field containing a comma.
 *   6. Failures are downloadable as CSV (refused rows + error column), via
 *      the admin-namespaced endpoint the page calls.
 *
 * The import endpoint under test IS the admin-namespaced twin
 * (/api/admin/products/import re-exporting the canonical POST) per the
 * P-series repoint — the page may call nothing else.
 */
import Database from 'better-sqlite3';
import os from 'os';
import jwt from 'jsonwebtoken';
import { readFileSync } from 'fs';
import { join } from 'path';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = os.tmpdir() + `/alaya-u1-import-${Date.now()}.db`;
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

const callImport = async (csv: string) => {
  // Real Request so the route's content-type branch (JSON vs FormData) runs
  // exactly as it does in production.
  const req = new Request('http://localhost/api/admin/products/import', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ csv }),
  });
  const res = await importRoute.POST(req as any);
  return { status: res.status, body: await res.json() };
};

beforeAll(async () => {
  const { initializeDatabase, seedRoles, seedAdmin } = await import('@/lib/schema');
  initializeDatabase();
  seedRoles();
  seedAdmin();

  const db = new Database(tmpDbPath);
  db.prepare("UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE username = 'admin'").run();
  const adminUser = db.prepare("SELECT id, email FROM users WHERE username = 'admin'").get() as any;
  db.prepare("INSERT INTO brands (id, name, slug) VALUES ('b-1','Guard Brand','guard-brand')").run();
  db.prepare("INSERT INTO categories (id, name, slug, parent_id) VALUES ('c-1','Guard Beauty','guard-beauty',NULL)").run();
  // A pre-existing catalogue product whose slug an upload will collide with:
  db.prepare(`INSERT INTO products (id, name, slug, brand_id, category_id, status, created_at)
    VALUES ('p-dup','Guard Dup','guard-dup','b-1','c-1','draft', datetime('now'))`).run();
  db.close();

  holder.auth = `Bearer ${jwt.sign({ id: adminUser.id, email: adminUser.email, role: 'super_admin' }, SECRET, { expiresIn: '1h' })}`;
  importRoute = await import('@/app/api/admin/products/import/route');
});

const HEAD = 'name,category,brand,india_asin,current_price,currency,status';

describe('UNIT 1: sample CSV is generated from the real contract and refused by the importer', () => {
  it('the sample row lives beside the parser and its shape matches IMPORT_COLUMNS', async () => {
    const lib = await import('@/lib/product-import');
    expect((lib as any).SAMPLE_CSV).toBeDefined();
    const sampleHeader = (lib as any).SAMPLE_CSV.split('\n')[0].split(',').map((s: string) => s.trim().toLowerCase());
    expect(sampleHeader).toEqual([...lib.IMPORT_COLUMNS]);
  });

  it('importing the sample itself REFUSES every row (never trusts a name) and creates nothing', async () => {
    const lib = await import('@/lib/product-import');
    const csv = `name,category\n${(lib as any).SAMPLE_CSV.split('\n')[1]}`;
    const r = await callImport(csv);
    expect(r.status).toBe(200);
    expect(r.body.imported).toBe(0);
    expect(r.body.rows.length).toBeGreaterThan(0);
    for (const row of r.body.rows) {
      expect(row.ok).toBe(false);
      expect(row.error).toMatch(/SAMPLE/i);
    }
  });
});

describe('UNIT 1: BOM + CRLF + quoted fields (Excel on Windows)', () => {
  it('imports a BOM-prefixed CRLF file whose quoted name contains a comma', async () => {
    const csv = '\ufeff' + HEAD + '\r\n"Guard BOM Product, Special",Guard Beauty,Guard Brand,B0AAAA1111,1499,INR,draft\r\n';
    const r = await callImport(csv);
    expect(r.status).toBe(200);
    expect(r.body.imported).toBe(1);
    expect(r.body.rows[0].ok).toBe(true);
    expect(r.body.rows[0].name).toBe('Guard BOM Product, Special');
    expect(r.body.rows[0].slug).toBe('guard-bom-product-special');
    const db = new Database(tmpDbPath, { readonly: true });
    const row = db.prepare("SELECT current_price FROM products WHERE slug = 'guard-bom-product-special'").get() as any;
    db.close();
    expect(row.current_price).toBe(1499);
  });
});

describe('UNIT 1: header map — absent column means absent field, never a default', () => {
  it('a file without currency/price/brand columns imports them as NULL, not invented values', async () => {
    const csv = 'name,category,india_asin\nGuard Minimal,Guard Beauty,B0BBBB2222\n';
    const r = await callImport(csv);
    expect(r.status).toBe(200);
    expect(r.body.imported).toBe(1);
    const db = new Database(tmpDbPath, { readonly: true });
    const row = db.prepare("SELECT currency, current_price, brand_id, rating, status FROM products WHERE slug = 'guard-minimal'").get() as any;
    db.close();
    expect(row.currency).toBeNull();          // was auto-'INR' pre-fix — an invented default
    expect(row.current_price).toBeNull();
    expect(row.brand_id).toBeNull();
    expect(row.rating).toBeNull();
    expect(row.status).toBe('draft');          // the documented draft-safe import state
  });
});

describe('UNIT 1: unknown columns are a NAMED warning — never an error, never a silent drop', () => {
  it('a rogue column is listed in unknownColumns AND warned on the row with its name', async () => {
    const csv = HEAD + ',coupon_code\nGuard Rogue,Guard Beauty,Guard Brand,B0CCCC3333,199,INR,draft,SAVE20\n';
    const r = await callImport(csv);
    expect(r.status).toBe(200);
    expect(r.body.imported).toBe(1);
    expect(r.body.unknownColumns).toContain('coupon_code');
    const row = r.body.rows[0];
    expect(row.ok).toBe(true);
    expect(row.warnings.join(' ')).toMatch(/coupon_code/);
  });
});

describe('UNIT 1: duplicate slugs — SUPERSEDED by the INCIDENT 2026-09-24 import-key ruling', () => {
  it('same-title rows are now REFUSED (named, with the existing slug) — the old warned re-suffix still minted a near-duplicate page; distinct ASINs cannot rescue a same-title row', async () => {
    const csv = HEAD + '\nGuard Dup,Guard Beauty,Guard Brand,B0DDDD4444,99,INR,draft\nGuard Dup,Guard Beauty,Guard Brand,B0EEEE5555,98,INR,draft\n';
    const r = await callImport(csv);
    expect(r.status).toBe(200);
    expect(r.body.imported).toBe(0);          // the pre-seeded 'Guard Dup' row owns this title AND asin
    expect(r.body.failed).toBe(2);
    const errs = r.body.rows.map((x: any) => x.error || (x.errors || []).join('; ')).join(' | ');
    expect(errs).toMatch(/ambiguity: asin B0DDDD4444/);  // row 1: title match, asin unknown — named
    expect(errs).toMatch(/ambiguity: asin B0EEEE5555/);  // row 2: same — distinct asins, so no in-file clash
    const db = new Database(tmpDbPath, { readonly: true });
    const n = (db.prepare("SELECT COUNT(*) as n FROM products WHERE slug LIKE 'guard-dup%'").get() as any).n;
    db.close();
    expect(n).toBe(1);                        // exactly the pre-seeded row — no -2 near-duplicate
  });

  it('distinct titles with distinct ASINs still both import (the create path is intact)', async () => {
    const csv = HEAD + '\nGuard Dup One,Guard Beauty,Guard Brand,B0DDDD4444,99,INR,draft\nGuard Dup Two,Guard Beauty,Guard Brand,B0EEEE5555,98,INR,draft\n';
    const r = await callImport(csv);
    expect(r.status).toBe(200);
    expect(r.body.imported).toBe(2);
  });
});

describe('UNIT 1: refused rows carry line, name and the named error (the failures-CSV source)', () => {
  it('mixed file returns per-row outcomes with named errors', async () => {
    const csv = HEAD + '\nGuard OK,Guard Beauty,Guard Brand,B0FFFF6666,10,INR,draft\nGuard Ghosted,Guard Ghost,Guard Brand,B0AAAA1111,10,INR,draft\nGuard BadAsin,Guard Beauty,Guard Brand,SHORT,10,INR,draft\n';
    const r = await callImport(csv);
    expect(r.status).toBe(200);
    expect(r.body.imported).toBe(1);
    expect(r.body.failed).toBe(2);
    const ghosts = r.body.rows.filter((x: any) => !x.ok);
    expect(ghosts[0].line).toBeGreaterThan(1);
    expect(ghosts[0].name).toBe('Guard Ghosted');
    expect(ghosts[0].error).toMatch(/Guard Ghost/);
    expect(ghosts[1].error).toMatch(/india_asin|SHORT/i);
  });
});

describe('UNIT 1: failures are downloadable as CSV — client-side, formula-safe', () => {
  it('buildFailuresCsv emits the header, the refused rows + error column, BOM, CRLF', async () => {
    // Client-side by design: the rows are already on the page; no server
    // round-trip, no extra admin route, P2 choke point untouched.
    const { buildFailuresCsv, FORMULA_SAFE } = await import('@/lib/failures-csv');
    const csv = buildFailuresCsv([
      { line: 3, name: 'Guard Ghosted', error: 'Unknown category "Guard Ghost"' },
      { line: 5, name: '=cmd|calc!A0', error: 'invalid india_asin "SHORT"', warnings: ['unknown column "coupon_code" — its value was not imported'] },
    ]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);                      // Excel-friendly BOM
    expect(csv.slice(1).split('\r\n')[0]).toBe('line,name,error,warnings,stored_slug');
    expect(csv).toMatch(/Guard Ghosted/);
    expect(csv).toMatch(/Unknown category/);
    // The hostile name is NEUTERED on export (Unit 2's export rule):
    expect(csv).not.toMatch(/(^|,)=cmd/);
    expect(csv).toMatch(/,'=cmd/);
    expect(FORMULA_SAFE('@sum') ).toBe("'@sum");
  });

  it('the page wires Download failures to the client-side builder (no extra admin route)', () => {
    const src = readFileSync(join(process.cwd(), 'src', 'app', 'admin', 'import', 'page.tsx'), 'utf8');
    expect(src).toMatch(/buildFailuresCsv/);
    expect(src).not.toMatch(/import\/failures/);
  });
});

describe('UNIT 1: the admin page is a file picker — no paste textarea, no prose, no example button', () => {
  it('page source: file input + sample download present; textarea/instructions/example/warning gone', () => {
    const src = readFileSync(join(process.cwd(), 'src', 'app', 'admin', 'import', 'page.tsx'), 'utf8');
    const offenders: string[] = [];
    if (!/type="file"/.test(src)) offenders.push('missing file input');
    if (!/Download sample CSV/.test(src)) offenders.push('missing sample-CSV download');
    if (!/\/api\/admin\/products\/import\/sample/.test(src)) offenders.push('sample not served from the real import contract (sample endpoint)');
    if (!/Download failures/.test(src)) offenders.push('missing failures download');
    if (/<textarea/.test(src)) offenders.push('paste textarea still present');
    if (/Insert example/.test(src)) offenders.push('insert-example button still present');
    if (/required: /i.test(src) || /⚠️/.test(src)) offenders.push('instructions/warning prose still present');
    if (/Paste a CSV/i.test(src)) offenders.push('paste-first flow still present');
    expect(offenders.length === 0 ? '' : `IMPORT PAGE SHAPE: ${offenders.join('; ')}`).toBe('');
  });

  it('the page posts to the admin-namespaced endpoint only', () => {
    const src = readFileSync(join(process.cwd(), 'src', 'app', 'admin', 'import', 'page.tsx'), 'utf8');
    expect(src).toMatch(/\/api\/admin\/products\/import/);
    expect(src).not.toMatch(/['"]\/api\/products\/import['"]/);
  });
});
