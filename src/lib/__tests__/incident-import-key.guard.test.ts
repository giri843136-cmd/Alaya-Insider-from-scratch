/**
 * INCIDENT UNIT 2 — the import key defect (owner question 2, 2026-09-24).
 *
 * THE DEFECT (code-proven, FINDINGS-BATCH2): the importer does not match
 * existing rows AT ALL — it slugifies the name and INSERTs. A user holding a
 * scraped file of ASINs + titles can only mint NEW rows; they can never
 * update, un-archive or re-price an existing row with that file. The "20 of
 * 20 failed / Product not found" panel in the incident came from the admin
 * DELETE (id-addressed), not the importer — but the import plan still has no
 * stable external key, which is its largest blocker.
 *
 * THE CONTRACT THIS UNIT SHIPS (never silent, matching the P4 rulings):
 *   1. `asin` column — India/global. `us_asin`/`india_asin` remain accepted
 *      aliases (back-compat: every existing CSV and test uses them).
 *   2. ASIN IS THE STABLE EXTERNAL KEY: on an ASIN match against an ALIVE
 *      row the importer UPDATES that row in place and names it
 *      ("matched existing product …"). An ASIN match against a SOFT-DELETED
 *      row is REFUSED (red line: never silently resurrect a live page).
 *   3. Two rows in one file claiming the same ASIN = named error, both rows.
 *   4. Title fallback (NO asin AND no affiliate URL of its own in the row):
 *      if a normalized-title match exists the row is an UPDATE of that product
 *      — named on the row, never a silent re-suffix into a near-duplicate page
 *      and never a silent overwrite (absent cells keep the stored values).
 *      A row that brings its own destination still refuses on a title clash.
 *      No match → INSERT as before.
 *   5. `slug` column: an operator-supplied slug must never diverge from the
 *      name's slugify — that mismatch mints two URLs for one product.
 */
import Database from 'better-sqlite3';
import { parseImportCsv, IMPORT_COLUMNS, SAMPLE_CSV } from '@/lib/product-import';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = require('os').tmpdir() + `/alaya-incident-u2-${Date.now()}.db`;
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
  const req = new Request('http://localhost/api/admin/products/import', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ csv }),
  });
  const res = await importRoute.POST(req as any);
  return { status: res.status, body: await res.json() };
};

const dbh = () => new Database(tmpDbPath, { readonly: true });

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
  // The row the operator wants to repair with their scraped file: alive,
  // published, unpriced — the incident's $0.00/no-price shape.
  db.prepare(
    `INSERT INTO products (id, name, slug, status, brand_id, category_id, india_affiliate_url, created_at, updated_at)
     VALUES ('p-live', 'Muji Aroma Diffuser', 'muji-aroma-diffuser', 'published', 'b-inc', 'c-inc',
             'https://www.amazon.in/dp/B0OLDDIFF1?tag=alayainsider-21', datetime('now'), datetime('now'))`,
  ).run();
  // Adoption (below) UPDATES this row, so its pre-test shape is pinned here and
  // restored after every test: one test's update must not decide another's
  // publish check.
  const pinnedDb = new Database(tmpDbPath);
  pinnedProduct = pinnedDb.prepare('SELECT * FROM products WHERE id = ?').get('p-live') as any;
  pinnedDb.close();
  // The archived twin: same ASIN on a soft-deleted row (archived rows keep
  // their affiliate URLs, so their ASINs remain discoverable — that is how
  // the operator's scraped file would find them).
  db.prepare(
    `INSERT INTO products (id, name, slug, status, brand_id, category_id, india_affiliate_url, deleted_at, created_at, updated_at)
     VALUES ('p-dead', 'Muji Cotton Bed Sheets', 'muji-cotton-bed-sheets', 'archived', 'b-inc', 'c-inc',
             'https://www.amazon.in/dp/B0BEDSHEE1?tag=alayainsider-21',
             datetime('now'), datetime('now'), datetime('now'))`,
  ).run();
  db.close();
  holder.auth = `Bearer ${require('jsonwebtoken').sign(
    { id: adminUser.id, email: adminUser.email, role: 'super_admin' }, SECRET, { expiresIn: '1h' },
  )}`;
  importRoute = await import('@/app/api/admin/products/import/route');
});

let pinnedProduct: Record<string, any> | null = null;

afterEach(() => {
  if (!pinnedProduct) return;
  const db = new Database(tmpDbPath);
  const cols = Object.keys(pinnedProduct).filter((c) => c !== 'id');
  db.prepare(`UPDATE products SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).run(
    ...cols.map((c) => pinnedProduct![c]),
    'p-live',
  );
  db.close();
});

describe('parser contract: asin column + back-compat aliases', () => {
  it('`asin` is a known column and lands in india_asin', () => {
    const { rows } = parseImportCsv(
      'name,category,asin\nKey Prod,Incident Beauty,B0ASIN0001\n',
    );
    expect(rows[0].errors).toEqual([]);
    expect(rows[0].india_asin).toBe('B0ASIN0001');
  });

  /**
   * CONTRACT CHANGE (owner report, 2026-11-29).
   *
   * A file carrying BOTH columns used to refuse EVERY row with one sentence
   * ("use asin alone — india_asin is the legacy alias"). A 51-row workbook
   * therefore produced 51 identical failures and could never import, even
   * though the remedy was a single spreadsheet edit. The conflict is about the
   * file's SHAPE, so it is now resolved once: `asin` is the key, the legacy
   * column is ignored, and the operator is told so exactly once.
   *
   * The invariant that still holds — and that this keeps pinning — is that the
   * two columns are never BOTH used as a key, and the value used is `asin`.
   */
  it('both columns present: asin is the key, india_asin is ignored, and one file warning says so', () => {
    const parsed = parseImportCsv(
      'name,category,asin,india_asin\nKey Prod,Incident Beauty,B0ASIN0001,B0OTHER9999\n',
    );
    expect(parsed.rows[0].errors).toEqual([]);
    expect(parsed.rows[0].india_asin).toBe('B0ASIN0001');
    expect(parsed.fileWarnings?.join(' ')).toMatch(/both "asin" and "india_asin"/);
    expect(parsed.fileWarnings?.join(' ')).toMatch(/ignored for every row/);
    expect(parsed.fileWarnings?.join(' ')).not.toMatch(/B0OTHER9999/);
  });

  it('every pre-existing CSV shape still parses (aliases intact, sample header unchanged)', () => {
    expect(IMPORT_COLUMNS).toContain('name');
    expect(IMPORT_COLUMNS).toContain('category');
    expect(IMPORT_COLUMNS).toContain('us_asin');
    expect(IMPORT_COLUMNS).toContain('india_asin');
    expect(IMPORT_COLUMNS).toContain('asin');
    const sampleHeader = SAMPLE_CSV.split('\n')[0].split(',').map((s) => s.trim().toLowerCase());
    expect(sampleHeader).toEqual([...IMPORT_COLUMNS]);

    const legacy = parseImportCsv('name,category,india_asin\nLegacy Prod,Incident Beauty,B0AAAA1111\n');
    expect(legacy.rows[0].errors).toEqual([]);
    expect(legacy.rows[0].india_asin).toBe('B0AAAA1111');
  });
});

describe('ASIN as the stable external key (route level)', () => {
  it('an ASIN match on an ALIVE row UPDATES it in place — no second row minted, no silent anything: the outcome names the match', async () => {
    const csv = [
      'name,category,brand,asin,short_description,status',
      'Muji Aroma Diffuser,Incident Beauty,Incident Brand,B0OLDDIFF1,Updated by operator,published',
    ].join('\n');
    const r = await callImport(csv);
    expect(r.status).toBe(200);
    expect(r.body.imported).toBe(1);
    const row = r.body.rows[0];
    // RED pre-fix: this created a SECOND row (muji-aroma-diffuser-2).
    expect(row.slug).toBe('muji-aroma-diffuser');
    expect((row.warnings || []).join(' ')).toMatch(/matched existing product/i);

    const db = dbh();
    const sameId = db.prepare('SELECT id, short_description FROM products WHERE slug = ?').get('muji-aroma-diffuser') as any;
    db.close();
    expect(sameId.id).toBe('p-live');
    expect(sameId.short_description).toBe('Updated by operator');
  });

  // OWNER RULING 2026-11-30: the delete was a soft delete, so the row is in the
  // bin waiting for a Restore. An import row naming it IS that restore — it
  // brings the SAME row back (same id, same URL) and says so. What must never
  // happen is still never happening: no duplicate row, no `<slug>-2`.
  it('an ASIN match on a SOFT-DELETED row RESTORES that row in place — never a duplicate', async () => {
    const csv = [
      'name,category,brand,asin,status',
      'Muji Cotton Bed Sheets,Incident Beauty,Incident Brand,B0BEDSHEE1,draft',
    ].join('\n');
    const r = await callImport(csv);
    expect(r.status).toBe(200);
    expect(r.body.imported).toBe(1);
    expect(r.body.rows[0].ok).toBe(true);
    expect(r.body.rows[0].warnings.join(' ')).toMatch(/restored "muji-cotton-bed-sheets"/i);
    const db = dbh();
    const rows = db.prepare('SELECT deleted_at FROM products WHERE slug LIKE ?').all('muji-cotton-bed-sheets%') as any[];
    db.close();
    expect(rows).toHaveLength(1); // one row, restored — not a second one
    expect(rows[0].deleted_at).toBeNull();
  });

  it('two rows in one file claiming the same ASIN = named error on BOTH rows', async () => {
    const csv = [
      'name,category,brand,asin',
      'Clash One,Incident Beauty,Incident Brand,B0CLASH001',
      'Clash Two,Incident Beauty,Incident Brand,B0CLASH001',
    ].join('\n');
    const r = await callImport(csv);
    expect(r.status).toBe(200);
    expect(r.body.imported).toBe(0);
    const errs = r.body.rows.map((x: any) => x.error || (x.errors || []).join('; ')).join(' | ');
    expect(errs).toMatch(/B0CLASH001/);
    expect((errs.match(/same asin/gi) || []).length).toBe(2);
  });

  it('a NEW asin with a NEW title still inserts as before (create path unchanged)', async () => {
    const csv = [
      'name,category,brand,asin,status',
      'Brand New Probe,Incident Beauty,Incident Brand,B0NEWPROB1,draft',
    ].join('\n');
    const r = await callImport(csv);
    expect(r.status).toBe(200);
    expect(r.body.imported).toBe(1);
    expect(r.body.rows[0].slug).toBe('brand-new-probe');
  });
});

describe('title fallback: explicit, never silent (no asin in the row)', () => {
  /**
   * CONTRACT CHANGE (owner, 2026-11-30). The ruling this replaces was written
   * against a DOUBLE failure: the importer used to mint `muji-aroma-diffuser-2`
   * silently, and the fix refused instead. Refusing is not the only honest
   * answer. A row with NO identity of its own — no asin, no affiliate URL —
   * that names a product already in the catalogue cannot become a new product
   * (there is nothing to buy it through); it is an UPDATE of the product it
   * names, cell by cell, and the row says so. What must never happen is what
   * started this: a second page under a `-2` URL, or a silent overwrite.
   */
  it('a title match with no identity of its own UPDATES that product — named on the row, never a -2 duplicate', async () => {
    const csv = [
      'name,category,brand,status',
      'Muji Aroma Diffuser,Incident Beauty,Incident Brand,published',
    ].join('\n');
    const r = await callImport(csv);
    expect(r.status).toBe(200);
    expect(r.body.imported).toBe(1);
    const row = r.body.rows[0];
    expect(row.ok).toBe(true);
    expect(row.updated).toBe(true);
    expect(row.slug).toBe('muji-aroma-diffuser');
    expect((row.warnings || []).join(' ')).toMatch(/matched the existing product "muji-aroma-diffuser" by title/i);
    const db = dbh();
    const count = (db.prepare('SELECT COUNT(*) as n FROM products WHERE slug LIKE ?').get('muji-aroma-diffuser%') as any).n;
    const row2 = db.prepare('SELECT id, india_affiliate_url, status FROM products WHERE slug = ?').get('muji-aroma-diffuser') as any;
    db.close();
    expect(count).toBe(1);
    expect(row2.id).toBe('p-live');
    // The stored buy link is kept: an absent cell never erases it.
    expect(row2.india_affiliate_url).toContain('B0OLDDIFF1');
  });

  /**
   * The line is the ASIN, not the buy link (owner, 2026-11-30 — his two
   * remaining rows: no asin, title already here, their own Amazon URL). No asin
   * means the row has no stable external key at all, so the shared title is the
   * only identity on either side; it is adopted, and the row's own link becomes
   * the product's link because the row supplied it.
   */
  it('a row with no asin but its OWN affiliate URL is adopted by title too', async () => {
    const csv = [
      'name,category,brand,affiliate_url,status',
      'Muji Aroma Diffuser,Incident Beauty,Incident Brand,https://www.amazon.in/dp/B0NEWLIST1?tag=x,draft',
    ].join('\n');
    const r = await callImport(csv);
    expect(r.body.imported).toBe(1);
    expect(r.body.rows[0].updated).toBe(true);
    expect(r.body.rows[0].slug).toBe('muji-aroma-diffuser');
    const db = dbh();
    const row = db.prepare('SELECT id, affiliate_url FROM products WHERE slug = ?').get('muji-aroma-diffuser') as any;
    const count = (db.prepare('SELECT COUNT(*) as n FROM products WHERE slug LIKE ?').get('muji-aroma-diffuser%') as any).n;
    db.close();
    expect(count).toBe(1);
    expect(row.id).toBe('p-live');
    expect(row.affiliate_url).toContain('B0NEWLIST1');
  });

  /**
   * The half that must still refuse: the row claims an ASIN the catalogue does
   * not know, and the title belongs to another product. Two identities, one
   * title — importing either one would invent an identity, so the row waits for
   * the operator to say which product it is.
   */
  it('a title match on a row with an UNKNOWN asin is still refused — two identities, one title', async () => {
    const csv = [
      'name,category,brand,asin,status',
      'Muji Aroma Diffuser,Incident Beauty,Incident Brand,B0STRANGER,draft',
    ].join('\n');
    const r = await callImport(csv);
    expect(r.body.imported).toBe(0);
    const msg = r.body.rows[0].error || (r.body.rows[0].errors || []).join('; ');
    expect(msg).toMatch(/ambiguity/i);
    expect(msg).toMatch(/muji-aroma-diffuser/);
  });

  it('an unmatched title still inserts as before — the fallback must not block new work', async () => {
    // Carries an ASIN: a create without an ASIN or affiliate destination
    // is refused by the current product-link requirement.
    const csv = 'name,category,brand,asin,status\nUntitled New Probe,Incident Beauty,Incident Brand,B0UNMATCH1,draft\n';
    const r = await callImport(csv);
    expect(r.status).toBe(200);
    expect(r.body.imported).toBe(1);
  });

  it('title matching is case/punctuation-normalized — "MUJI  Aroma Diffuser!" hits the same row', async () => {
    const csv = 'name,category,brand,status\nMUJI  Aroma Diffuser!,Incident Beauty,Incident Brand,draft\n';
    const r = await callImport(csv);
    expect(r.body.imported).toBe(1);
    expect(r.body.rows[0].updated).toBe(true);
    expect((r.body.rows[0].warnings || []).join(' ')).toMatch(/matched the existing product "muji-aroma-diffuser" by title/i);
  });
});

describe('operator-supplied slug column', () => {
  it('accepts a valid custom slug that differs from the product name', async () => {
    const csv = 'name,category,brand,slug,asin\nSome Prod,Incident Beauty,Incident Brand,totally-different,B0SLUGDIVE\n';
    const r = await callImport(csv);
    expect(r.status).toBe(200);
    expect(r.body.imported).toBe(1);
    expect(r.body.rows[0].slug).toBe('totally-different');
  });

  it('refuses a slug that is not URL-safe', async () => {
    const csv = 'name,category,brand,slug,asin\nUnsafe Slug Prod,Incident Beauty,Incident Brand,Not A Slug!,B0UNSAFE01\n';
    const r = await callImport(csv);
    expect(r.status).toBe(200);
    expect(r.body.imported).toBe(0);
    const msg = r.body.rows[0].error || (r.body.rows[0].errors || []).join('; ');
    expect(msg).toMatch(/slug must use lowercase letters, numbers and single hyphens/i);
  });

  it('applies an explicitly supplied unique custom slug to an ASIN-matched product', async () => {
    const csv = [
      'name,category,brand,slug,asin,status',
      'Muji Aroma Diffuser,Incident Beauty,Incident Brand,muji-diffuser-custom,B0OLDDIFF1,published',
    ].join('\n');
    const r = await callImport(csv);
    expect(r.status).toBe(200);
    expect(r.body.imported).toBe(1);
    expect(r.body.rows[0].slug).toBe('muji-diffuser-custom');

    const db = dbh();
    const changed = db.prepare("SELECT id FROM products WHERE slug = 'muji-diffuser-custom'").get() as any;
    const old = db.prepare("SELECT id FROM products WHERE slug = 'muji-aroma-diffuser'").get() as any;
    db.close();
    expect(changed.id).toBe('p-live');
    expect(old).toBeUndefined();
  });
});

/**
 * OWNER REPORT, 2026-11-30 — "my published product went back to draft".
 *
 * He publishes in the admin; the spreadsheet still says `draft`, because
 * publishing never writes back to a sheet. The importer read that stale cell as
 * an instruction and took a live page down — the same erasure as an empty cell
 * wiping a stored ASIN, except this one hides the product from the public.
 *
 * A stored "published" now survives a sheet that says anything else, and the row
 * says so. Demoting a live product stays a deliberate admin action.
 */
describe('status: the sheet may promote, never demote a live page', () => {
  const csvWithStatus = (status: string) =>
    `name,category,brand,status\nMuji Aroma Diffuser,Incident Beauty,Incident Brand,${status}\n`;

  const statusOfPLive = () => {
    const db = dbh();
    const row = db.prepare("SELECT status FROM products WHERE id = 'p-live'").get() as any;
    db.close();
    return row?.status;
  };

  it('a stale "draft" in the sheet does not unpublish a live product — and says so', async () => {
    expect(statusOfPLive()).toBe('published');
    const r = await callImport(csvWithStatus('draft'));
    expect(r.status).toBe(200);
    expect(r.body.imported).toBe(1);
    expect(r.body.rows[0].ok).toBe(true);
    expect(statusOfPLive()).toBe('published');
    const warning = (r.body.rows[0].warnings || []).join(' ');
    expect(warning).toMatch(/kept published/i);
    expect(warning).toMatch(/Unpublish it in the admin/i);
  });

  it('the same holds for any other status the sheet still carries', async () => {
    const r = await callImport(csvWithStatus('in_review'));
    expect(r.status).toBe(200);
    expect(statusOfPLive()).toBe('published');
    expect((r.body.rows[0].warnings || []).join(' ')).toMatch(/kept published/i);
  });

  it('an already-published sheet cell is a no-op, with no warning about status', async () => {
    const r = await callImport(csvWithStatus('published'));
    expect(r.status).toBe(200);
    expect(statusOfPLive()).toBe('published');
    expect((r.body.rows[0].warnings || []).join(' ')).not.toMatch(/kept published/i);
  });
});
