/**
 * Regression: every product field shown in ProductEditor must survive a CSV
 * import all the way into the persisted products row.
 */
import Database from 'better-sqlite3';

const SECRET = 'full-editor-import-test-secret-0123456789';
const dbPath = require('os').tmpdir() + `/alaya-full-editor-import-${Date.now()}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = dbPath;
process.env.IMPORT_MEM_BUDGET_MIB = '4096';
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

const holder: { auth: string | null } = { auth: null };
jest.mock('next/headers', () => ({
  headers: jest.fn(async () => ({
    get: (key: string) => key.toLowerCase() === 'authorization' ? holder.auth : null,
  })),
  cookies: jest.fn(async () => ({ get: () => undefined })),
}));
jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({
  v4: () => `csv-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`,
}));

const csvCell = (value: string) => /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
const cell = (values: string[]) => values.map(csvCell).join(',');

let importRoute: any;

beforeAll(async () => {
  const { initializeDatabase, seedRoles, seedAdmin } = await import('@/lib/schema');
  initializeDatabase();
  seedRoles();
  seedAdmin();

  const db = new Database(dbPath);
  db.prepare("UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE username = 'admin'").run();
  const admin = db.prepare("SELECT id, email FROM users WHERE username = 'admin'").get() as any;
  db.prepare("INSERT INTO brands (id, name, slug) VALUES ('brand-full-csv', 'Test Brand', 'test-brand')").run();
  db.prepare("INSERT INTO categories (id, name, slug, parent_id) VALUES ('category-full-csv', 'Test Electronics', 'test-electronics', NULL)").run();
  db.prepare("INSERT INTO categories (id, name, slug, parent_id) VALUES ('subcategory-full-csv', 'Test Audio', 'test-audio', 'category-full-csv')").run();
  db.close();

  holder.auth = `Bearer ${require('jsonwebtoken').sign(
    { id: admin.id, email: admin.email, role: 'super_admin' },
    SECRET,
    { expiresIn: '1h' },
  )}`;
  importRoute = await import('@/app/api/admin/products/import/route');
});

describe('full product editor CSV import', () => {
  it('persists all supplied editor fields, including subcategory and both marketplace URLs', async () => {
    const headers = [
      'name','slug','brand','category','subcategory','sku',
      'current_price','previous_price','currency','rating','review_count',
      'is_featured','is_trending','is_editors_pick','status',
      'short_description','why_we_recommend','best_for','benefits','specifications',
      'pros','cons','buying_advice','full_description',
      'test_period','reviewer_name','reviewer_date','test_method','verdict',
      'global_active','global_affiliate_url','global_affiliate_network','global_tracking_id','global_cta_label',
      'us_affiliate_url',
      'india_active','india_affiliate_url','india_affiliate_network','india_tracking_id','india_cta_label',
      'seo_title','seo_description','canonical_url','focus_keyword',
      'primary_image','image_source','gallery_images','thumbnail','image_alt',
    ];
    const values = [
      'Full Editor CSV Product','full-editor-csv-product','Test Brand','Test Electronics','Test Audio','CSV-001',
      '79.95','99.95','INR','4.7','123',
      'yes','no','yes','ready',
      'Compact charging hub','We recommend it for reliable travel charging','Commuters and travelers',
      'Fast charging;Compact body','Material: Aluminum|Warranty: 2 years',
      'Reliable|Compact','No wall charger included','Use a suitable 30W adapter',
      '<p>Full <strong>editorial</strong> description.</p>',
      'Four weeks','Actual Reviewer','2026-11-20','Compared charging output across two devices','A compact and practical charger',
      'yes','https://partner.example/global/full-editor-csv-product','Impact','global-track-001','Shop Globally',
      'https://www.amazon.com/dp/B0USASIN01?tag=alayainsider-20',
      'yes','https://www.amazon.in/dp/B0INASIN01?tag=alayainsider-21','Amazon Associates','india-track-001','Shop in India',
      'Full Editor CSV Product review','Detailed SEO meta description',
      'https://alayainsider.com/product/full-editor-csv-product','full editor csv product',
      '/images/products/full-editor-csv-product/main.webp','owner-generated',
      '/images/products/full-editor-csv-product/side.webp|/images/products/full-editor-csv-product/detail.webp',
      '/images/products/full-editor-csv-product/thumb.webp','Front view of the product',
    ];
    const csv = cell(headers) + '\n' + cell(values) + '\n';
    const request = new Request('http://localhost/api/admin/products/import', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ csv }),
    });
    console.log('[full-editor-import] before POST', JSON.stringify({ requestUrl: request.url, bodyBytes: Buffer.byteLength(JSON.stringify({ csv }), 'utf8'), authHeaderPresent: Boolean(holder.auth) }));
    let response: Response;
    try {
      response = await importRoute.POST(request as any);
    } catch (error) {
      throw new Error(`[full-editor-import] POST threw: ${error instanceof Error ? error.stack || error.message : String(error)}`);
    }
    let result: any;
    try {
      result = await response.json();
    } catch (error) {
      throw new Error(`[full-editor-import] response JSON parse failed (status ${response.status}): ${error instanceof Error ? error.message : String(error)}`);
    }
    console.log('[full-editor-import] first response', JSON.stringify({ status: response.status, result }));
    if (response.status !== 200) throw new Error(JSON.stringify({ status: response.status, result }, null, 2));
    if (result.imported !== 1) throw new Error(JSON.stringify({ status: response.status, imported: result.imported, rows: result.rows, error: result.error }, null, 2));
    expect(result.rows[0].ok).toBe(true);

    const db = new Database(dbPath, { readonly: true });
    try {
      const product = db.prepare("SELECT * FROM products WHERE slug = 'full-editor-csv-product'").get() as any;
      console.log('[full-editor-import] persisted first row', JSON.stringify(product));
      expect(product).toBeTruthy();
      expect(product.brand_id).toBe('brand-full-csv');
      expect(product.category_id).toBe('category-full-csv');
      expect(product.subcategory_id).toBe('subcategory-full-csv');
      expect(product.sku).toBe('CSV-001');
      expect(product.current_price).toBe(79.95);
      expect(product.previous_price).toBe(99.95);
      expect(product.currency).toBe('INR');
      expect(product.rating).toBe(4.7);
      expect(product.review_count).toBe(123);
      expect(product.is_featured).toBe(1);
      expect(product.is_trending).toBe(0);
      expect(product.is_editors_pick).toBe(1);
      expect(product.status).toBe('ready');
      expect(product.short_description).toBe('Compact charging hub');
      expect(product.why_we_recommend).toContain('reliable travel charging');
      expect(product.best_for).toContain('Commuters');
      expect(JSON.parse(product.benefits)).toEqual(['Fast charging', 'Compact body']);
      expect(JSON.parse(product.specifications)).toEqual({ Material: 'Aluminum', Warranty: '2 years' });
      expect(JSON.parse(product.pros)).toEqual(['Reliable', 'Compact']);
      expect(JSON.parse(product.cons)).toEqual(['No wall charger included']);
      expect(product.buying_advice).toContain('30W adapter');
      expect(product.full_description).toContain('<strong>editorial</strong>');
      expect(product.test_period).toBe('Four weeks');
      expect(product.reviewer_name).toBe('Actual Reviewer');
      expect(product.reviewer_date).toBe('2026-11-20');
      expect(product.test_method).toContain('charging output');
      expect(product.verdict).toContain('practical charger');
      expect(product.global_active).toBe(1);
      expect(product.global_affiliate_url).toBe('https://partner.example/global/full-editor-csv-product');
      expect(product.global_affiliate_network).toBe('Impact');
      expect(product.global_tracking_id).toBe('global-track-001');
      expect(product.global_cta_label).toBe('Shop Globally');
      expect(product.us_affiliate_url).toContain('amazon.com/dp/B0USASIN01');
      expect(product.india_active).toBe(1);
      expect(product.india_affiliate_url).toContain('amazon.in/dp/B0INASIN01');
      expect(product.india_affiliate_network).toBe('Amazon Associates');
      expect(product.india_tracking_id).toBe('india-track-001');
      expect(product.india_cta_label).toBe('Shop in India');
      expect(product.seo_title).toContain('Full Editor');
      expect(product.seo_description).toContain('Detailed SEO');
      expect(product.canonical_url).toBe('https://alayainsider.com/product/full-editor-csv-product');
      expect(product.focus_keyword).toBe('full editor csv product');
      expect(product.primary_image).toBe('/images/products/full-editor-csv-product/main.webp');
      expect(product.image_source).toBe('owner-generated');
      expect(JSON.parse(product.gallery_images)).toHaveLength(2);
      expect(product.thumbnail).toContain('/thumb.webp');
      expect(product.image_alt).toBe('Front view of the product');
    } finally {
      db.close();
    }

    // A smaller modern CSV may update status while omitting other product
    // columns. Those omitted fields must remain exactly as previously saved.
    const updateCsv = [
      'name,category,asin,status,global_affiliate_url,india_affiliate_url,us_affiliate_url',
      'Full Editor CSV Product,Test Electronics,B0INASIN01,published,https://partner.example/global/full-editor-csv-product,https://www.amazon.in/dp/B0INASIN01?tag=alayainsider-21,https://www.amazon.com/dp/B0USASIN01?tag=alayainsider-20',
    ].join('\n');
    const updateRequest = new Request('http://localhost/api/admin/products/import', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ csv: updateCsv }),
    });
    const updateResponse = await importRoute.POST(updateRequest as any);
    const updateResult = await updateResponse.json();
    console.log('[full-editor-import] update response', JSON.stringify({ status: updateResponse.status, result: updateResult }));
    if (updateResponse.status !== 200) throw new Error(JSON.stringify({ status: updateResponse.status, result: updateResult }, null, 2));
    if (updateResult.updated !== 1) throw new Error(JSON.stringify({ status: updateResponse.status, updated: updateResult.updated, rows: updateResult.rows, error: updateResult.error }, null, 2));
    expect(updateResult.rows[0].slug).toBe('full-editor-csv-product');

    const after = new Database(dbPath, { readonly: true });
    try {
      const product = after.prepare("SELECT * FROM products WHERE slug = 'full-editor-csv-product'").get() as any;
      console.log('[full-editor-import] persisted updated row', JSON.stringify(product));
      expect(product.status).toBe('published');
      expect(product.published_at).toBeTruthy();
      expect(product.global_affiliate_network).toBe('Impact');
      expect(product.global_tracking_id).toBe('global-track-001');
      expect(product.india_tracking_id).toBe('india-track-001');
      expect(product.test_method).toContain('charging output');
      expect(product.sku).toBe('CSV-001');
      expect(product.current_price).toBe(79.95);
    } finally {
      after.close();
    }
  });
});
