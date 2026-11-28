/**
 * UNIT E guard (owner, 2026-09-25): the shape mismatch that would block the
 * first real import — the Octoparse export carries URLs/ASINs/titles and NO
 * category column. As the contract stood, that file refused 100% of rows as
 * unknown/missing-category: correct, but useless, and delivered as 5,000
 * identical row errors.
 *
 * THE CONTRACT:
 *  1. PRE-PARSE COLUMN CHECK: before any row is parsed, the file's detected
 *     columns are checked against the required set. A missing REQUIRED
 *     column is ONE refusal naming the missing columns and the detected
 *     ones — never per-row noise. (Rows carry no array in that response.)
 *  2. DEFAULT CATEGORY: an explicitly named, EXISTING category may be
 *     supplied for rows that carry none. Never auto-created (a non-existent
 *     name is refused, one line), never silent (rows carry a warning; the
 *     result records the default).
 *  3. NAME MAPPING: a file with `title` but no `name` gets the mapping
 *     SHOWN in preview (computed WITH it, marked unconfirmed) and apply
 *     refuses until the operator confirms via nameColumn=title.
 *  4. A file with no ASIN column at all is refused in one line — the stable
 *     external key is not optional at file level.
 */
import Database from 'better-sqlite3';

const SECRET = 'column-map-secret-0123456789abcdef';
const tmpDbPath = require('os').tmpdir() + `/alaya-column-map-${Date.now()}.db`;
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

const call = async (csv: string, opts: { preview?: boolean; defaultCategory?: string; nameColumn?: string } = {}) => {
  const params = new URLSearchParams();
  if (opts.preview) params.set('preview', '1');
  if (opts.defaultCategory) params.set('defaultCategory', opts.defaultCategory);
  if (opts.nameColumn) params.set('nameColumn', opts.nameColumn);
  const qs = params.toString();
  const req = new Request(`http://localhost/api/admin/products/import${qs ? `?${qs}` : ''}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ csv }),
  });
  const res = await importRoute.POST(req as any);
  return { status: res.status, body: await res.json() };
};

const dbh = () => new Database(tmpDbPath);
const counts = (db: Database.Database) => ({
  products: (db.prepare('SELECT COUNT(*) AS n FROM products').get() as any).n,
  activity_logs: (db.prepare('SELECT COUNT(*) AS n FROM activity_logs').get() as any).n,
});

/** The owner's Octoparse shape: URLs, ASINs, titles — no category, no name. */
const OCTOPARSE_NO_CAT = [
  'name,brand,asin,status',
  'Octo Row One,Test Brand,B0OCTO0001,draft',
  'Octo Row Two,Test Brand,B0OCTO0002,draft',
].join('\n') + '\n';

const OCTOPARSE_TITLES = [
  'title,category,brand,asin,status',
  'Octo Title One,Mapped Cat,Test Brand,B0TITL0001,draft',
  'Octo Title Two,Mapped Cat,Test Brand,B0TITL0002,draft',
].join('\n') + '\n';

const NO_ASIN_FILE = 'name,category\nNo Key Row,Some Cat\n';

beforeAll(async () => {
  const { initializeDatabase, seedRoles, seedAdmin } = await import('@/lib/schema');
  initializeDatabase();
  seedRoles();
  seedAdmin();
  const db = new Database(tmpDbPath);
  db.prepare("UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE username = 'admin'").run();
  const adminUser = db.prepare("SELECT id, email FROM users WHERE username = 'admin'").get() as any;
  db.prepare("INSERT INTO brands (id, name, slug) VALUES ('b-cm','Test Brand','test-brand')").run();
  db.prepare("INSERT INTO categories (id, name, slug, parent_id) VALUES ('c-cm','Mapped Cat','mapped-cat',NULL)").run();
  db.close();
  holder.auth = `Bearer ${require('jsonwebtoken').sign(
    { id: adminUser.id, email: adminUser.email, role: 'super_admin' }, SECRET, { expiresIn: '1h' },
  )}`;
  importRoute = await import('@/app/api/admin/products/import/route');
});

describe('UNIT E: pre-parse column check + explicit mappings', () => {
  it('1. missing category column = ONE refusal naming it + detected columns, no row array, nothing written', async () => {
    const before = counts(dbh());
    const { status, body } = await call(OCTOPARSE_NO_CAT, { preview: true });
    expect(status).toBe(422);
    expect(body.error).toMatch(/category/);
    expect(body.error).toMatch(/detected columns/i);
    expect(body.error).toMatch(/name, ?brand, ?asin, ?status/i);
    expect(body.columnReport).toBeDefined();
    expect(body.columnReport.missingRequired).toContain('category');
    // THE one-line guarantee: no per-row refusal spam.
    expect(body.rows).toBeUndefined();
    const after = counts(dbh());
    expect(after).toEqual(before);
  });

  it('2. defaultCategory (existing) applies to category-less files: visible, recorded, rows warn', async () => {
    const before = counts(dbh());
    const { status, body } = await call(OCTOPARSE_NO_CAT, { preview: true, defaultCategory: 'Mapped Cat' });
    expect(status).toBe(200);
    expect(body.defaultCategory).toBe('Mapped Cat');
    expect(body.counts['would-insert']).toBe(2);
    // Never silent: every defaulted row carries the warning.
    for (const r of body.rows) {
      expect(r.warnings.join(' ')).toMatch(/category defaulted to "Mapped Cat"/);
    }
    // Apply for real: rows land in the named category.
    const applied = await call(OCTOPARSE_NO_CAT, { defaultCategory: 'Mapped Cat' });
    expect(applied.status).toBe(200);
    expect(applied.body.imported).toBe(2);
    expect(applied.body.defaultCategory).toBe('Mapped Cat');
    const db = dbh();
    const cat = db.prepare(
      `SELECT c.name FROM products p JOIN categories c ON c.id = p.category_id WHERE p.slug LIKE 'octo-row-one%'`,
    ).get() as any;
    db.close();
    expect(cat.name).toBe('Mapped Cat');
    expect(counts(dbh()).products).toBeGreaterThan(before.products);
  });

  it('3. defaultCategory naming a NON-EXISTENT category is refused in one line — never auto-created', async () => {
    const before = counts(dbh());
    const { status, body } = await call(OCTOPARSE_NO_CAT, { preview: true, defaultCategory: 'Phantom Category' });
    expect(status).toBe(422);
    expect(body.error).toMatch(/Phantom Category/);
    expect(body.error).toMatch(/does not exist/i);
    expect(body.rows).toBeUndefined();
    expect(counts(dbh())).toEqual(before);
  });

  it('4. title without name: preview SHOWS the mapping and computes with it (unconfirmed); apply refuses until confirmed', async () => {
    // Preview: mapping proposed + applied provisionally so counts are real.
    const pre = await call(OCTOPARSE_TITLES, { preview: true });
    expect(pre.status).toBe(200);
    expect(pre.body.columnMapping).toEqual({ name: 'title', confirmed: false });
    expect(pre.body.counts['would-insert']).toBe(2);
    // Apply WITHOUT confirmation: refused, one line, proposing the mapping.
    const refused = await call(OCTOPARSE_TITLES);
    expect(refused.status).toBe(422);
    expect(refused.body.error).toMatch(/nameColumn=title/);
    expect(refused.body.rows).toBeUndefined();
    // Apply WITH confirmation: succeeds, names come from title.
    const applied = await call(OCTOPARSE_TITLES, { nameColumn: 'title' });
    expect(applied.status).toBe(200);
    expect(applied.body.imported).toBe(2);
    expect(applied.body.columnMapping).toEqual({ name: 'title', confirmed: true });
    const db = dbh();
    const row = db.prepare("SELECT name FROM products WHERE slug = 'octo-title-one'").get() as any;
    db.close();
    expect(row.name).toBe('Octo Title One');
  });

  it('5. no ASIN column at all: still parsed — ASIN absence is a ROW-LEVEL rule (title fallback exists), not a file-level one', async () => {
    // INCIDENT UNIT 2 ruling: a file with no ASIN column parses; rows with
    // neither an ASIN nor an affiliate destination receive a named row error
    // (or a title-fallback refusal). The file-level check guards name/category —
    // the columns whose absence makes EVERY row useless.
    const { status, body } = await call(NO_ASIN_FILE, { preview: true });
    expect(status).toBe(200);
    expect(body.rows.length).toBe(1);
    expect(body.rows[0].ok).toBe(false);
    expect(JSON.stringify(body.rows[0].error || body.rows[0].errors)).toMatch(/asin|already exists|title/i);
  });
});
