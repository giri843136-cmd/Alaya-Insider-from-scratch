/**
 * THE OWNER'S WORKBOOK, READ THE WAY IT IS WRITTEN (2026-11-30).
 *
 * His second Preview after the brand fix still refused all 51 rows, for two
 * causes that had nothing to do with the products:
 *
 *   1. SUB-CATEGORY, 27 rows. His sheet writes the row leaf-first:
 *        category    = "Denim, Trousers & Skirts"          (a level-3 node)
 *        subcategory = "Fashion &amp; Apparel &gt; Women's Wardrobe"  (its branch)
 *      The importer read `subcategory` as a CHILD of `category` and refused —
 *      although the row states exactly where the product belongs, in escaping
 *      the scraper added. Now the pair is resolved by RELATIONSHIP: a branch
 *      means the product is filed under that branch with the leaf as its
 *      subcategory, and the row says so in its warnings.
 *
 *   2. NUMBERS, 24 rows. `rating`/`current_price` cells holding the same
 *      number at spreadsheet float precision ("4.5000000000000000"), which is
 *      a pure number, so nothing was rewritten and the 8/12-character caps
 *      refused it. A number is compacted to the number it is; if it cannot fit,
 *      the cell is left out with a warning. A numeric cell never refuses a row.
 *
 * Harness: real schema + real auth, in-process — same as the other import
 * guards. The taxonomy rows are the real ones from seeds/alaya-taxonomy-v1.csv.
 */
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = require('os').tmpdir() + `/alaya-owner-shape-${Date.now()}.db`;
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

const HEADER = 'name,category,subcategory,brand,asin,current_price,previous_price,rating,status';

function q(v: string): string {
  return /[",]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

function csvRow(over: Record<string, string>): string {
  const r = {
    name: '', category: "Denim, Trousers & Skirts",
    subcategory: "Fashion &amp; Apparel &gt; Women's Wardrobe",
    brand: 'Seed Brand', asin: 'B0SHAPE001', current_price: '1299',
    previous_price: '1999', rating: '4.5', status: 'draft',
    ...over,
  };
  return [r.name, r.category, r.subcategory, r.brand, r.asin, r.current_price, r.previous_price, r.rating, r.status]
    .map(q)
    .join(',');
}

async function runImport(csv: string, preview = false): Promise<{ status: number; body: any }> {
  const mod = await import('@/app/api/admin/products/import/route');
  const req = new Request(`http://localhost/api/admin/products/import${preview ? '?preview=1' : ''}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(holder.auth ? { authorization: holder.auth } : {}) },
    body: JSON.stringify({ csv }),
  } as RequestInit);
  const res = await (mod as any).POST(req);
  return { status: res.status, body: await res.json() };
}

function db() {
  return new Database(tmpDbPath);
}

function product(name: string) {
  const d = db();
  const p = d
    .prepare(
      `SELECT p.id, p.subcategory_id, p.rating, p.current_price, p.previous_price,
              c.name AS category, s.name AS subcategory
         FROM products p
         LEFT JOIN categories c ON c.id = p.category_id
         LEFT JOIN categories s ON s.id = p.subcategory_id
        WHERE p.name = ?`,
    )
    .get(name) as any;
  d.close();
  return p;
}

beforeAll(async () => {
  const { initializeDatabase, seedRoles, seedAdmin } = await import('@/lib/schema');
  initializeDatabase();
  seedRoles();
  seedAdmin();

  const d = db();
  d.prepare("UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE username = 'admin'").run();
  d.prepare("INSERT INTO brands (id, name, slug) VALUES ('b-seed', 'Seed Brand', 'seed-brand')").run();
  // The real nodes the owner's file names (seeds/alaya-taxonomy-v1.csv). The
  // schema seeds the taxonomy too, so a node may already exist — keep it.
  const ensure = (name: string, slug: string, parentId: string | null) => {
    const row = d.prepare('SELECT id FROM categories WHERE name = ?').get(name) as any;
    if (row) return row.id as string;
    const id = `c-${slug}`;
    d.prepare('INSERT OR IGNORE INTO categories (id, name, slug, parent_id) VALUES (?, ?, ?, ?)').run(id, name, slug, parentId);
    return id;
  };
  const fashion = ensure('Fashion & Apparel', 'fashion-apparel', null);
  const women = ensure("Women's Wardrobe", 'women-s-wardrobe', fashion);
  ensure("Men's Wardrobe", 'men-s-wardrobe', fashion);
  ensure('Denim, Trousers & Skirts', 'denim-trousers-skirts', women);
  ensure('Tops, Shirts & Blouses', 'tops-shirts-blouses', women);
  ensure("Women's Shoes & Sandals", 'women-s-shoes-sandals', fashion);
  const admin = d.prepare("SELECT id, email FROM users WHERE username = 'admin'").get() as any;
  d.close();

  holder.auth = `Bearer ${jwt.sign(
    { id: admin.id, email: admin.email, role: 'super_admin' }, SECRET, { expiresIn: '1h' },
  )}`;
});

jest.setTimeout(30000);

describe('the owner\'s sheet, read the way it is written', () => {
  it('a leaf-first row with an escaped branch imports: filed under the branch, leaf as subcategory', async () => {
    const { body } = await runImport(
      `${HEADER}\n${csvRow({ name: 'Gildan Heavy Cotton Tee', asin: 'B0LEAF0001' })}`,
    );
    expect(body.failed).toBe(0);
    expect(body.imported).toBe(1);

    const p = product('Gildan Heavy Cotton Tee');
    expect(p).toBeTruthy();
    expect(p.category).toBe("Women's Wardrobe");       // the branch…
    expect(p.subcategory).toBe('Denim, Trousers & Skirts'); // …and the leaf it named
    const row = body.rows[0];
    expect(row.warnings.join(' ')).toMatch(
      /subcategory "Fashion & Apparel > Women's Wardrobe" names the branch this product sits in — filed under "Women's Wardrobe" with "Denim, Trousers & Skirts" as its subcategory/,
    );
  });

  it('the ordinary export still works: category + a direct child subcategory is used as written', async () => {
    const { body } = await runImport(
      `${HEADER}\n${csvRow({
        name: 'Ordinary Shape Tee', asin: 'B0LEAF0002',
        category: "Women's Wardrobe", subcategory: 'Tops, Shirts & Blouses',
      })}`,
    );
    expect(body.failed).toBe(0);
    const p = product('Ordinary Shape Tee');
    expect(p.category).toBe("Women's Wardrobe");
    expect(p.subcategory).toBe('Tops, Shirts & Blouses');
  });

  it('a subcategory that is not on the site is LEFT OUT with a warning — the product still imports', async () => {
    const { body } = await runImport(
      `${HEADER}\n${csvRow({
        name: 'Shoes Branch Tee', asin: 'B0LEAF0003',
        category: "Women's Shoes & Sandals", subcategory: 'Shoes',
      })}`,
    );
    expect(body.failed).toBe(0);
    const p = product('Shoes Branch Tee');
    expect(p.category).toBe("Women's Shoes & Sandals");
    expect(p.subcategory_id).toBeNull();
    expect(body.rows[0].warnings.join(' ')).toMatch(/subcategory "Shoes" is not a category on this site — it was left out/);
  });

  it('a scrambled name is read as the name it is: `Liu &amp; Qu` stores as `Liu & Qu`', async () => {
    const { body } = await runImport(
      `${HEADER}\n${csvRow({ name: 'Liu &amp; Qu Maternity Dress', asin: 'B0LEAF0004' })}`,
    );
    expect(body.failed).toBe(0);
    expect(product('Liu & Qu Maternity Dress')).toBeTruthy();
  });

  it('an unknown CATEGORY is still refused — a product has to live somewhere real', async () => {
    const { body } = await runImport(
      `${HEADER}\n${csvRow({ name: 'Nowhere Tee', asin: 'B0LEAF0005', category: 'Imaginary Aisle' })}`,
    );
    expect(body.imported).toBe(0);
    expect(body.rows[0].error).toMatch(/^Unknown category "Imaginary Aisle"/);
  });
});

describe('spreadsheet numbers, whatever precision the sheet stored them at', () => {
  it('a float kept at full precision is compacted to its number, not refused', async () => {
    const { body } = await runImport(
      `${HEADER}\n${csvRow({
        name: 'Float Precision Tee', asin: 'B0NUM00001',
        current_price: '1299.000000000000', previous_price: '1999.000000000', rating: '4.5000000000000000',
      })}`,
    );
    expect(body.failed).toBe(0);
    expect(body.imported).toBe(1);
    const p = product('Float Precision Tee');
    expect(p.current_price).toBe(1299);
    expect(p.previous_price).toBe(1999);
    expect(Number(p.rating)).toBe(4.5);
    expect(body.rows[0].warnings.join(' ')).toMatch(/rating read as 4\.5/);
  });

  it('a number too long for the column is left out with a warning — never a refusal', async () => {
    const { body } = await runImport(
      `${HEADER}\n${csvRow({
        name: 'Huge Number Tee', asin: 'B0NUM00002',
        current_price: '123456789012345678',
      })}`,
    );
    expect(body.failed).toBe(0);
    expect(body.imported).toBe(1);
    expect(body.rows[0].warnings.join(' ')).toMatch(
      /current_price "123456789012345678" is a number too long for the column \(limit 12\) — it was left out so the product could still import/,
    );
    expect(product('Huge Number Tee').current_price === null || product('Huge Number Tee').current_price === 0).toBe(true);
  });

  it('the owner\'s whole 51-row shape — leaf-first categories + precise numbers + new brands — imports with zero refusals', async () => {
    const rows = [
      HEADER,
      csvRow({ name: 'Shape One', asin: 'B0WHOLE001', brand: 'Clarks', rating: '4.5000000000000000' }),
      csvRow({ name: 'Shape Two', asin: 'B0WHOLE002', brand: 'Crocs', current_price: '1299.000000000000', category: "Tops, Shirts & Blouses" }),
      csvRow({ name: 'Shape Three', asin: 'B0WHOLE003', brand: 'Skechers', subcategory: 'Shoes', category: "Women's Shoes & Sandals" }),
      csvRow({ name: 'Shape Four', asin: 'B0WHOLE004', brand: 'Gildan', subcategory: '', category: "Women's Wardrobe" }),
    ].join('\n');
    const { body } = await runImport(rows, true);
    expect(body.rows.filter((r: any) => !r.ok)).toEqual([]);
    expect(body.counts['would-insert']).toBe(4);
    expect(body.brandsCreated).toEqual(['Clarks', 'Crocs', 'Gildan', 'Skechers']);
  });
});
