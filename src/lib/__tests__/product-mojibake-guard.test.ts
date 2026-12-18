/**
 * ALY-015 hardening guard — rejects literal Unicode replacement characters
 * (U+FFFD / mojibake) across all server-side product write paths:
 *   1. Admin product CREATE (POST /api/admin/products)
 *   2. Admin product UPDATE (PUT /api/admin/products/[id]) & publish gate
 *   3. UTF-8 CSV parsing & apply loop (parseImportCsv + insertProduct)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import { NextRequest } from 'next/server';

const SECRET = 'mojibake-guard-secret-0123456789abcdef';
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-mojibake-'));
const dbFile = path.join(tmpDir, 'mojibake.db');

process.env.DATABASE_PATH = dbFile;
process.env.AUTH_SECRET = SECRET;
process.env.ADMIN_SEED_PASSWORD = 'MojibakeGuardPass123!';
process.env.NODE_ENV = 'test';

const holder: { auth: string | null } = { auth: null };

jest.mock('next/headers', () => ({
  headers: jest.fn(async () => ({
    get: (k: string) => (k.toLowerCase() === 'authorization' ? holder.auth : null),
  })),
  cookies: jest.fn(async () => ({ get: () => undefined })),
}));

import { ensureDbReady } from '@/lib/init';
import getDb, { closeDb } from '@/lib/db';
import { POST as createProduct } from '@/app/api/admin/products/route';
import { PUT as updateProduct } from '@/app/api/admin/products/[id]/route';
import { parseImportCsv } from '@/lib/product-import';
import { applyRowLoop, buildIdentityMaps, insertProduct } from '@/lib/import-apply';

const reqJson = (url: string, method: string, body: unknown) =>
  new NextRequest(url, {
    method,
    headers: { 'content-type': 'application/json', authorization: holder.auth || '' },
    body: JSON.stringify(body),
  });

describe('ALY-015 U+FFFD replacement-character rejection', () => {
  let categoryId = '';
  let categoryName = '';
  let brandId = '';
  let adminId = '';
  let validProductId = '';

  beforeAll(() => {
    ensureDbReady();
    const db = getDb();
    db.prepare("UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE username = 'admin'").run();
    const admin = db.prepare("SELECT id, email FROM users WHERE username = 'admin'").get() as {
      id: string;
      email: string;
    };
    adminId = admin.id;
    holder.auth = `Bearer ${jwt.sign(
      { id: admin.id, email: admin.email, role: 'super_admin' },
      SECRET,
      { expiresIn: '1h' },
    )}`;

    const cat = db
      .prepare('SELECT id, name FROM categories WHERE parent_id IS NOT NULL ORDER BY name LIMIT 1')
      .get() as { id: string; name: string };
    categoryId = cat.id;
    categoryName = cat.name;

    const existingBrand = db.prepare('SELECT id FROM brands LIMIT 1').get() as { id: string } | undefined;
    if (existingBrand) {
      brandId = existingBrand.id;
    } else {
      brandId = 'brand-mojibake-test';
      db.prepare('INSERT INTO brands (id, name, slug) VALUES (?, ?, ?)').run(
        brandId,
        'Studio Guard Brand',
        'studio-guard-brand',
      );
    }
  });

  afterAll(() => {
    closeDb();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('rejects U+FFFD on admin product create (POST /api/admin/products)', async () => {
    const db = getDb();
    const countBefore = (db.prepare('SELECT COUNT(*) AS c FROM products').get() as { c: number }).c;

    const res = await createProduct(
      reqJson('http://localhost:3000/api/admin/products', 'POST', {
        name: 'Nordic Caf\uFFFD Kettle',
        category_id: categoryId,
        brand_id: brandId,
        short_description: 'Clean ceramic handle\uFFFDwith lid',
        specifications: { 'Finish\uFFFD': 'Brushed\uFFFDSteel' },
      }),
    );

    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.field_errors?.name).toMatch(/U\+FFFD/i);
    expect(json.field_errors?.short_description).toMatch(/U\+FFFD/i);
    expect(json.field_errors?.specifications).toMatch(/U\+FFFD/i);

    const countAfter = (db.prepare('SELECT COUNT(*) AS c FROM products').get() as { c: number }).c;
    expect(countAfter).toBe(countBefore);
  });

  it('creates clean product, then rejects U+FFFD on partial update (PUT) and preserves row', async () => {
    const createRes = await createProduct(
      reqJson('http://localhost:3000/api/admin/products', 'POST', {
        name: 'Clean Ceramic Kettle',
        slug: 'clean-ceramic-kettle',
        category_id: categoryId,
        brand_id: brandId,
        short_description: 'Clean solid ceramic pour-over kettle',
        why_we_recommend: 'Balanced spout geometry and sturdy matte handle',
        seo_title: 'Clean Ceramic Kettle Review',
        seo_description: 'Clean solid ceramic pour-over kettle details',
        primary_image: '/images/kettle-clean.webp',
        global_active: 1,
        global_affiliate_url: 'https://www.amazon.com/dp/B09K3M4N99',
        status: 'draft',
      }),
    );
    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    validProductId = created.product?.id ?? created.id;
    expect(validProductId).toBeTruthy();

    const putRes = await updateProduct(
      reqJson(`http://localhost:3000/api/admin/products/${validProductId}`, 'PUT', {
        short_description: 'Updated with broken \uFFFD byte',
        seo_title: 'Broken \uFFFD SEO Title',
      }),
      { params: Promise.resolve({ id: validProductId }) },
    );

    expect(putRes.status).toBe(400);
    const putJson = await putRes.json();
    expect(putJson.field_errors?.short_description).toMatch(/U\+FFFD/i);
    expect(putJson.field_errors?.seo_title).toMatch(/U\+FFFD/i);

    const dbRow = getDb()
      .prepare('SELECT short_description, seo_title FROM products WHERE id = ?')
      .get(validProductId) as { short_description: string; seo_title: string };
    expect(dbRow.short_description).toBe('Clean solid ceramic pour-over kettle');
    expect(dbRow.seo_title).toBe('Clean Ceramic Kettle Review');
  });

  it('blocks publish when an existing legacy row contains U+FFFD in its title or copy', async () => {
    const db = getDb();
    const legacyId = 'legacy-mojibake-row';
    db.prepare(
      `INSERT INTO products (
        id, name, slug, brand_id, category_id, short_description, why_we_recommend,
        seo_title, seo_description, primary_image, global_active, global_affiliate_url, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 'draft')`,
    ).run(
      legacyId,
      'Legacy Caf\uFFFD Lamp',
      'legacy-cafe-lamp',
      brandId,
      categoryId,
      'Legacy clean description',
      'Solid metal arm',
      'Legacy Lamp',
      'Legacy meta',
      '/images/legacy-lamp.webp',
      'https://www.amazon.com/dp/B09K3M4N88',
    );

    const pubRes = await updateProduct(
      reqJson(`http://localhost:3000/api/admin/products/${legacyId}`, 'PUT', {
        status: 'published',
      }),
      { params: Promise.resolve({ id: legacyId }) },
    );
    expect(pubRes.status).toBe(422);
    const pubJson = await pubRes.json();
    expect(JSON.stringify(pubJson.blockers || pubJson.errors)).toMatch(/U\+FFFD/i);
  });

  it('rejects U+FFFD rows on UTF-8 CSV import while importing clean sibling rows', () => {
    const db = getDb();
    const csv = [
      'name,category,brand,short_description,global_affiliate_url',
      `"Bad Title \uFFFD Mug","${categoryName}","Studio Guard Brand","Clean mug copy","https://www.amazon.com/dp/B09K3M4N01"`,
      `"Clean Title Ceramic Mug","${categoryName}","Studio Guard Brand","Corrupted \uFFFD body copy","https://www.amazon.com/dp/B09K3M4N02"`,
      `"Valid Stoneware Bowl","${categoryName}","Studio Guard Brand","Clean durable stoneware bowl","https://www.amazon.com/dp/B09K3M4N03"`,
    ].join('\n');

    const parsed = parseImportCsv(csv);
    expect(parsed.rows).toHaveLength(3);
    expect(parsed.rows[0].errors.join(' ')).toMatch(/U\+FFFD/i);
    expect(parsed.rows[1].errors.join(' ')).toMatch(/U\+FFFD/i);
    expect(parsed.rows[2].errors).toEqual([]);

    const identity = buildIdentityMaps(db);
    const outcomes: any[] = [];
    applyRowLoop(db, parsed.rows, adminId, identity, outcomes);

    expect(outcomes[0].ok).toBe(false);
    expect(outcomes[1].ok).toBe(false);
    expect(outcomes[2].ok).toBe(true);

    // Also guard direct insertProduct calls that bypass parseImportCsv
    const directRow = {
      ...parsed.rows[2],
      name: 'Direct Programmatic \uFFFD Bowl',
      us_asin: null,
      india_asin: null,
      global_affiliate_url: 'https://www.amazon.com/dp/B09K3M4N04',
      errors: [],
    };
    const directOutcome = insertProduct(db, directRow, adminId, buildIdentityMaps(db));
    expect(directOutcome.ok).toBe(false);
    expect(directOutcome.error).toMatch(/U\+FFFD/i);
  });
});
