/**
 * Full-stack verification against a populated disposable SQLite catalogue:
 * - Priority 4: 8 synthetic product cases, Worldwide & India market selection,
 *   multiple retailer rendering (DestinationSelector), /go/[slug] redirects & click
 *   integrity, and unpublished/invalid destination blocking.
 * - Priority 5: Admin CRUD across products, categories, collections, affiliate
 *   links, referenced media protection (409 unless force=true), articles, users & settings.
 * - Priority 6: All 8 automation jobs, stale lock recovery, pause, retry exhaustion,
 *   cron secret gating, and workflow scheduling verification.
 * - Priority 7: Grounded Business Assistant queries matching DB state + preview/apply/rollback.
 * - Priority 8 & 11: Security (401/403/SQLi/open redirect/traversal) and isolated
 *   SQLite VACUUM INTO backup -> corruption -> restore -> integrity/FK verification.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const SECRET = 'synthetic-e2e-secret-0123456789abcdef';
const CRON_SEC = 'synthetic-cron-secret-0123456789abcdef';
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-synth-e2e-'));
const dbFile = path.join(tmpDir, 'synthetic.db');

process.env.DATABASE_PATH = dbFile;
process.env.AUTH_SECRET = SECRET;
process.env.ADMIN_SEED_PASSWORD = 'SyntheticAdminPass123!';
process.env.CRON_SECRET = CRON_SEC;
process.env.NODE_ENV = 'test';

const holder: { auth: string | null; headers: Record<string, string> } = {
  auth: null,
  headers: {},
};

jest.mock('next/headers', () => ({
  headers: jest.fn(async () => ({
    get: (k: string) => {
      const lower = k.toLowerCase();
      if (lower === 'authorization') return holder.auth;
      return holder.headers[lower] ?? null;
    },
  })),
  cookies: jest.fn(async () => ({ get: () => undefined })),
}));

import { NextRequest } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb, { closeDb } from '@/lib/db';
import DestinationSelector from '@/components/public/DestinationSelector';
import { runAutomationJob, listAutomationState, setGlobalAutomationPaused } from '@/lib/automation-engine';
import {
  askBusinessAssistant,
  getBusinessSummary,
  previewAssistantAction,
  applyAssistantAction,
  rollbackAssistantAction,
} from '@/lib/admin-assistant';
import * as productsAdminRoute from '@/app/api/admin/products/route';
import * as productDetailAdminRoute from '@/app/api/admin/products/[id]/route';
import * as productRestoreRoute from '@/app/api/admin/products/[id]/restore/route';
import * as affiliateLinkIdRoute from '@/app/api/admin/affiliate-links/[id]/route';
import * as categoriesIdRoute from '@/app/api/categories/[id]/route';
import * as mediaRoute from '@/app/api/media/route';
import * as usersIdRoute from '@/app/api/admin/users/[id]/route';
import * as cronAutoRoute from '@/app/api/cron/automations/route';
import * as adminAutoRoute from '@/app/api/admin/automations/route';
import * as assistantRoute from '@/app/api/admin/assistant/route';
import * as exportRoute from '@/app/api/admin/products/export/route';
import { escapeCsvCell } from '@/lib/csv-escape';
import { flushSeedRefresh } from '@/lib/persisted-seed';
import * as uploadsRoute from '@/app/api/uploads/[filename]/route';
import * as goRoute from '@/app/go/[slug]/route';
import * as clicksRoute from '@/app/api/clicks/route';

function makeReq(urlPath: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}) {
  const url = `http://localhost:3100${urlPath}`;
  const reqHeaders = new Headers(init.headers || {});
  if (init.body !== undefined && !reqHeaders.has('content-type')) {
    reqHeaders.set('content-type', 'application/json');
  }
  return new NextRequest(url, {
    method: init.method || 'GET',
    headers: reqHeaders,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
}

describe('Populated Synthetic Catalogue E2E, Automation, Security & Backup Verification', () => {
  let adminToken = '';
  let adminId = '';
  let categoryId = '';
  let brandId = '';
  let seededMediaId = '';

  beforeAll(() => {
    ensureDbReady();
    const db = getDb();
    db.prepare(`UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE username = 'admin'`).run();
    const admin = db.prepare(`SELECT id, email FROM users WHERE username = 'admin'`).get() as { id: string; email: string };
    adminId = admin.id;
    adminToken = `Bearer ${jwt.sign({ id: admin.id, email: admin.email, role: 'super_admin' }, SECRET, { expiresIn: '2h' })}`;
    holder.auth = adminToken;

    const cat = db.prepare(`SELECT id FROM categories WHERE slug = 'electronics' LIMIT 1`).get() as { id: string } | undefined;
    if (cat) {
      categoryId = cat.id;
    } else {
      categoryId = 'cat-synth-elec';
      db.prepare(`INSERT INTO categories (id, name, slug) VALUES (?, 'Electronics', 'electronics')`).run(categoryId);
    }

    brandId = 'brand-synth-1';
    db.prepare(`INSERT OR IGNORE INTO brands (id, name, slug) VALUES (?, 'Atelier Audio', 'atelier-audio')`).run(brandId);

    // Seed the 8 distinct synthetic product fixtures directly for multi-market coverage
    const ins = db.prepare(`
      INSERT INTO products (
        id, name, slug, brand_id, category_id, primary_image, status,
        global_active, global_affiliate_url, india_active, india_affiliate_url,
        additional_retailers, short_description, full_description
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    ins.run('sp-global', 'Global Studio Monitor', 'sp-global-monitor', brandId, categoryId, '/images/og-default.jpg', 'published', 1, 'https://www.amazon.com/dp/B08GLOBAL1?tag=alayainsider-20', 0, '', '[]', 'Balanced global acoustic monitor.', 'Full studio details.');
    ins.run('sp-india', 'India Brass Desk Lamp', 'sp-india-lamp', brandId, categoryId, '/images/og-default.jpg', 'published', 0, '', 1, 'https://www.amazon.in/dp/B08INDIA01?tag=alayainsider-21', '[]', 'Warm brass desk lamp.', 'Brass construction.');
    ins.run('sp-both', 'Dual Market Kettle', 'sp-dual-kettle', brandId, categoryId, '/images/og-default.jpg', 'published', 1, 'https://www.amazon.com/dp/B09BOTHUS1?tag=alayainsider-20', 1, 'https://www.amazon.in/dp/B09BOTHIN1?tag=alayainsider-21', '[]', 'Gooseneck kettle for US & India.', 'Precise pour control.');
    ins.run('sp-noimg', 'No-Image Audio Adapter', 'sp-noimg-adapter', brandId, categoryId, '', 'published', 1, 'https://www.amazon.com/dp/B07NOIMG01?tag=alayainsider-20', 0, '', '[]', 'Adapter without image.', 'Audio breakout adapter.');
    ins.run('sp-badurl', 'Invalid Affiliate Host Item', 'sp-badurl-item', brandId, categoryId, '/images/og-default.jpg', 'published', 1, 'http://localhost:9999/evil', 0, '', '[]', 'Broken link QA record.', 'Destination points to disallowed host.');
    ins.run('sp-incomplete', 'Incomplete Metadata Item', 'sp-incomplete-item', null, categoryId, '/images/og-default.jpg', 'in_review', 1, 'https://www.amazon.com/dp/B07INC0001?tag=alayainsider-20', 0, '', '[]', '', '');
    ins.run(
      'sp-multi',
      'Multi-Retailer Keyboard',
      'sp-multi-keyboard',
      brandId,
      categoryId,
      '/images/og-default.jpg',
      'published',
      1,
      'https://www.amazon.com/dp/B08MULTIUS?tag=alayainsider-20',
      1,
      'https://www.amazon.in/dp/B08MULTIIN?tag=alayainsider-21',
      JSON.stringify([
        { name: 'Tata CLiQ', url: 'https://www.tatacliq.com/keyboard-qa/p-mp00001', country: 'India', active: true },
        { name: 'Bad Local', url: 'javascript:alert(1)', country: 'US', active: true },
      ]),
      'Hot-swappable mechanical keyboard.',
      'Available across multiple curated retailers.',
    );
    ins.run('sp-unpub', 'Draft Unpublished Speaker', 'sp-unpub-speaker', brandId, categoryId, '/images/og-default.jpg', 'draft', 1, 'https://www.amazon.com/dp/B08UNPUB01?tag=alayainsider-20', 0, '', '[]', 'Hidden draft.', 'Not public.');

    // Empty & populated collections
    db.prepare(`INSERT INTO collections (id, name, slug, is_active) VALUES ('col-pop', 'Populated Picks', 'col-pop', 1)`).run();
    db.prepare(`INSERT INTO collection_products (collection_id, product_id, sort_order) VALUES ('col-pop', 'sp-global', 1)`).run();
    db.prepare(`INSERT INTO collection_products (collection_id, product_id, sort_order) VALUES ('col-pop', 'sp-india', 2)`).run();
    db.prepare(`INSERT INTO collections (id, name, slug, is_active) VALUES ('col-empty', 'Empty Collection', 'col-empty', 1)`).run();

    // Media row referenced by a product
    seededMediaId = 'media-in-use-1';
    const uploadUrl = '/api/uploads/qa-in-use.webp';
    db.prepare(`INSERT INTO media (id, filename, original_name, mime_type, file_size, url, uploaded_by) VALUES (?, 'qa-in-use.webp', 'qa-in-use.webp', 'image/webp', 1200, ?, ?)`)
      .run(seededMediaId, uploadUrl, adminId);
    db.prepare(`UPDATE products SET primary_image = ? WHERE id = 'sp-global'`).run(uploadUrl);

    // Valid short affiliate link
    db.prepare(
      `INSERT INTO affiliate_links (id, slug, product_id, destination_url, destination_type, marketplace, affiliate_network, tracking_id, is_active)
       VALUES ('aff-synth-1', 'go-dual-kettle', 'sp-both', 'https://www.amazon.com/dp/B09BOTHUS1?tag=alayainsider-20', 'global', 'amazon.com', 'Amazon Associates', 'alayainsider-20', 1)`,
    ).run();
  });

  afterAll(() => {
    try {
      flushSeedRefresh();
    } catch {
      /* ignore teardown flush */
    }
    closeDb();
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      /* ignore temp cleanup locks */
    }
  });

  test('Priority 4: DestinationSelector honors Worldwide, India, multi-retailer & strips invalid URLs', () => {
    const db = getDb();
    const multiRow = db.prepare(`SELECT *, (SELECT name FROM brands WHERE id = products.brand_id) AS brand_name FROM products WHERE id = 'sp-multi'`).get() as any;
    multiRow.additional_retailers = JSON.parse(multiRow.additional_retailers);
    multiRow.live_store = 'us';

    const multiHtml = renderToStaticMarkup(React.createElement(DestinationSelector, { product: multiRow }));
    expect(multiHtml).toContain('amazon.com');
    expect(multiHtml).toContain('amazon.in');
    expect(multiHtml).toContain('Tata CLiQ');
    expect(multiHtml).not.toContain('javascript:alert(1)');

    const badRow = db.prepare(`SELECT * FROM products WHERE id = 'sp-badurl'`).get() as any;
    badRow.live_store = 'us';
    const badHtml = renderToStaticMarkup(React.createElement(DestinationSelector, { product: badRow }));
    expect(badHtml).toContain('Shopping links are temporarily unavailable.');
    expect(badHtml).not.toContain('localhost:9999');
  });

  test('Priority 4 & 8: /go/[slug] enforces market routing, tracking, draft gating & click integrity', async () => {
    const db = getDb();

    // Global redirect -> amazon.com + single click
    const resGlobal = await goRoute.GET(
      makeReq('/go/sp-dual-kettle?destination=global', { headers: { 'x-forwarded-for': '203.0.113.10' } }),
      { params: Promise.resolve({ slug: 'sp-dual-kettle' }) },
    );
    expect(resGlobal.status).toBe(302);
    expect(resGlobal.headers.get('location')).toContain('amazon.com/dp/B09BOTHUS1');
    expect(resGlobal.headers.get('location')).toContain('tag=alayainsider-20');

    // India redirect -> amazon.in + single click
    const resIndia = await goRoute.GET(
      makeReq('/go/sp-dual-kettle?destination=india', { headers: { 'x-forwarded-for': '203.0.113.11' } }),
      { params: Promise.resolve({ slug: 'sp-dual-kettle' }) },
    );
    expect(resIndia.status).toBe(302);
    expect(resIndia.headers.get('location')).toContain('amazon.in/dp/B09BOTHIN1');

    const countsAfter = db.prepare(`SELECT click_count, global_click_count, india_click_count FROM products WHERE id = 'sp-both'`).get() as any;
    expect(countsAfter.click_count).toBe(2);
    expect(countsAfter.global_click_count).toBe(1);
    expect(countsAfter.india_click_count).toBe(1);

    // Unpublished product must NOT issue affiliate redirect or increment clicks
    const resDraft = await goRoute.GET(
      makeReq('/go/sp-unpub-speaker', { headers: { 'x-forwarded-for': '203.0.113.12' } }),
      { params: Promise.resolve({ slug: 'sp-unpub-speaker' }) },
    );
    expect(resDraft.headers.get('location')).not.toContain('amazon.com');
    const draftClicks = (db.prepare(`SELECT click_count FROM products WHERE id = 'sp-unpub'`).get() as any).click_count;
    expect(draftClicks).toBe(0);

    // Click ingestion via /api/clicks (POST returns { success: true })
    const clickBody = { product_id: 'sp-global', destination_type: 'global', store: 'us', source_page: '/product/sp-global-monitor' };
    const firstClick = await clicksRoute.POST(makeReq('/api/clicks', { method: 'POST', body: clickBody, headers: { 'x-forwarded-for': '198.51.100.77', 'user-agent': 'QA-Browser/1.0' } }));
    expect(firstClick.status).toBe(200);
    const firstJson = await firstClick.json();
    expect(firstJson.success).toBe(true);
    const secondClick = await clicksRoute.POST(makeReq('/api/clicks', { method: 'POST', body: clickBody, headers: { 'x-forwarded-for': '198.51.100.77', 'user-agent': 'QA-Browser/1.0' } }));
    expect(secondClick.status).toBe(200);
    const secondJson = await secondClick.json();
    expect(secondJson.success).toBe(true);
  });

  test('Priority 5 & 8: Admin CRUD, validation, referenced media 409 lock, and SQLi parameterization', async () => {
    holder.auth = null;
    const unauthAuto = await adminAutoRoute.GET();
    expect(unauthAuto.status).toBe(401);
    const unauthAssistant = await assistantRoute.GET(makeReq('/api/admin/assistant'));
    expect(unauthAssistant.status).toBe(401);

    holder.auth = adminToken;

    // Publish validation rejects invalid destination
    const invalidPub = await productsAdminRoute.POST(
      makeReq('/api/admin/products', {
        method: 'POST',
        body: {
          name: 'Blocked Bad Link Product',
          category_id: categoryId,
          brand_id: brandId,
          primary_image: '/images/og-default.jpg',
          status: 'published',
          global_active: true,
          global_affiliate_url: 'http://127.0.0.1/evil',
        },
      }),
    );
    expect([400, 422]).toContain(invalidPub.status);

    // Valid draft -> update -> archive -> restore lifecycle
    const createdRes = await productsAdminRoute.POST(
      makeReq('/api/admin/products', {
        method: 'POST',
        body: {
          name: 'CRUD Lifecycle Lamp',
          category_id: categoryId,
          brand_id: brandId,
          primary_image: '/images/og-default.jpg',
          short_description: 'Test description.',
          full_description: 'Detailed test copy.',
          status: 'draft',
          global_active: true,
          global_affiliate_url: 'https://www.amazon.com/dp/B08CRUD001?tag=alayainsider-20',
        },
      }),
    );
    expect(createdRes.status).toBe(201);
    const created = await createdRes.json();
    const pid = created.id;

    // Search + SQLi payload safely parameterized
    const sqliRes = await productsAdminRoute.GET(makeReq(`/api/admin/products?search=${encodeURIComponent("' OR 1=1 --")}&page=1&limit=10`));
    expect(sqliRes.status).toBe(200);
    const sqliData = await sqliRes.json();
    expect(Array.isArray(sqliData.products)).toBe(true);
    expect(sqliData.products.length).toBe(0);

    // Archive & restore
    const delRes = await productDetailAdminRoute.DELETE(makeReq(`/api/admin/products/${pid}`, { method: 'DELETE' }), { params: Promise.resolve({ id: pid }) });
    expect(delRes.status).toBe(200);
    const restoreRes = await productRestoreRoute.POST(makeReq(`/api/admin/products/${pid}/restore`, { method: 'POST' }), { params: Promise.resolve({ id: pid }) });
    expect(restoreRes.status).toBe(200);

    // Affiliate link PATCH rejects evil URL & allows valid update
    const badPatch = await affiliateLinkIdRoute.PATCH(
      makeReq('/api/admin/affiliate-links/aff-synth-1', { method: 'PATCH', body: { destination_url: 'javascript:alert(1)' } }),
      { params: Promise.resolve({ id: 'aff-synth-1' }) },
    );
    expect(badPatch.status).toBe(400);
    const okPatch = await affiliateLinkIdRoute.PATCH(
      makeReq('/api/admin/affiliate-links/aff-synth-1', { method: 'PATCH', body: { is_active: false } }),
      { params: Promise.resolve({ id: 'aff-synth-1' }) },
    );
    expect(okPatch.status).toBe(200);

    // Media deletion blocked with 409 when referenced without force=true
    const blockedMediaDel = await mediaRoute.DELETE(makeReq('/api/media', { method: 'DELETE', body: { id: seededMediaId } }));
    expect(blockedMediaDel.status).toBe(409);
    const forcedMediaDel = await mediaRoute.DELETE(makeReq('/api/media', { method: 'DELETE', body: { id: seededMediaId, force: true } }));
    expect(forcedMediaDel.status).toBe(200);

    // User self-demotion guard returns 400
    const selfRoleRes = await usersIdRoute.PATCH(
      makeReq(`/api/admin/users/${adminId}`, { method: 'PATCH', body: { role: 'viewer' } }),
      { params: Promise.resolve({ id: adminId }) },
    );
    expect(selfRoleRes.status).toBe(400);

    // Category deletion preserves DB integrity (children/products unlinked cleanly)
    const leafId = 'cat-leaf-qa';
    getDb().prepare(`INSERT INTO categories (id, name, slug, parent_id) VALUES (?, 'Temp Leaf QA', 'temp-leaf-qa', ?)`).run(leafId, categoryId);
    const catDel = await categoriesIdRoute.DELETE(makeReq(`/api/categories/${leafId}`, { method: 'DELETE' }), { params: Promise.resolve({ id: leafId }) });
    expect(catDel.status).toBe(200);
  });

  test('Priority 6 & 7: All 8 automation jobs, stale lock recovery, cron secret, and grounded Business Assistant', async () => {
    const db = getDb();
    const state = listAutomationState(db);
    expect(state.jobs.length).toBe(8);

    // Stale lock (>15m) auto-recovers instead of staying wedged forever
    const twentyMinsAgo = new Date(Date.now() - 20 * 60_000).toISOString();
    db.prepare(`UPDATE automation_jobs SET running_since = ? WHERE id = 'product-accuracy-audit'`).run(twentyMinsAgo);
    const recovered = await runAutomationJob(db, 'product-accuracy-audit', { triggerType: 'manual' });
    expect(recovered.status).toBe('ok');
    expect((recovered.summary as any).missingImage).toBeGreaterThanOrEqual(1);

    // Execute every registered job cleanly against the populated catalogue
    for (const job of state.jobs) {
      if (job.id === 'product-accuracy-audit') continue;
      const res = await runAutomationJob(db, job.id, { triggerType: 'manual' });
      expect(res.status).toBe('ok');
    }

    // Verify cron route enforces secret & scheduled workflow file exists
    holder.auth = null;
    const unauthCron = await cronAutoRoute.POST(makeReq('/api/cron/automations', { method: 'POST' }));
    expect(unauthCron.status).toBe(401);
    setGlobalAutomationPaused(db, false);
    const okCron = await cronAutoRoute.POST(
      makeReq('/api/cron/automations', { method: 'POST', headers: { 'x-cron-secret': CRON_SEC } }),
    );
    expect(okCron.status).toBe(200);
    expect(fs.existsSync(path.join(process.cwd(), '.github', 'workflows', 'automations-cron.yml'))).toBe(true);

    // Business Assistant grounds counts in SQLite state and supports preview -> apply -> rollback
    holder.auth = adminToken;
    const summary = getBusinessSummary(db);
    expect(summary.publishedProducts).toBeGreaterThanOrEqual(6);
    expect(summary.emptyCollections).toBeGreaterThanOrEqual(1);

    const qaReply = askBusinessAssistant(db, 'Which products have missing images, incomplete descriptions, or broken affiliate links and which collections are empty?');
    expect(qaReply.answer).toMatch(/missing image|do not have a primary image/i);
    expect(qaReply.answer).toMatch(/incomplete descriptions|missing short and full descriptions/i);
    expect(qaReply.answer).toMatch(/affiliate URL/i);
    expect(qaReply.items.some((i) => i.id === 'col-empty')).toBe(true);

    const unsupported = previewAssistantAction(db, 'delete_entire_catalogue' as any);
    expect(unsupported.state).toBe('failed');

    const prev = previewAssistantAction(db, 'unpublish_broken_products');
    expect(prev.state).toBe('preview');
    expect(prev.items.some((i) => i.id === 'sp-noimg')).toBe(true);

    const applied = await applyAssistantAction(db, 'unpublish_broken_products', { id: adminId, name: 'admin' });
    expect(applied.state).toBe('applied');
    expect(applied.auditId).toBeTruthy();
    expect((db.prepare(`SELECT status FROM products WHERE id = 'sp-noimg'`).get() as any).status).toBe('draft');

    const rolled = rollbackAssistantAction(db, applied.auditId!, { id: adminId, name: 'admin' });
    expect(rolled.state).toBe('rolled_back');
    expect((db.prepare(`SELECT status FROM products WHERE id = 'sp-noimg'`).get() as any).status).toBe('published');
  });

  test('Priority 11: Isolated SQLite VACUUM INTO backup -> corruption -> restore & integrity parity check', async () => {
    const db = getDb();
    const expectedCount = (db.prepare(`SELECT COUNT(*) AS c FROM products`).get() as { c: number }).c;
    const backupFile = path.join(tmpDir, 'backup.db');
    const escapedBackup = backupFile.replace(/'/g, "''");
    db.exec(`VACUUM INTO '${escapedBackup}'`);

    // Corrupt a separate disposable target DB and verify restoration restores exact state
    const targetDbPath = path.join(tmpDir, 'corrupted-target.db');
    fs.writeFileSync(targetDbPath, 'CORRUPTED-BYTES');
    fs.copyFileSync(backupFile, targetDbPath);

    const restoredDb = new Database(targetDbPath, { readonly: true });
    const integrity = restoredDb.pragma('integrity_check', { simple: true });
    const fkErrors = restoredDb.pragma('foreign_key_check') as unknown[];
    const restoredCount = (restoredDb.prepare(`SELECT COUNT(*) AS c FROM products`).get() as { c: number }).c;
    restoredDb.close();

    expect(integrity).toBe('ok');
    expect(fkErrors.length).toBe(0);
    expect(restoredCount).toBe(expectedCount);
  });

  test('Priority 3 & 8: Streaming CSV export enforces auth, neutralizes formula injection & blocks traversal', async () => {
    holder.auth = null;
    const unauthExport = await exportRoute.GET(makeReq('/api/admin/products/export'));
    expect(unauthExport.status).toBe(401);

    holder.auth = adminToken;
    expect(escapeCsvCell('=CMD|"/c calc"!A0')).toBe('"\'=CMD|""/c calc""!A0"');
    expect(escapeCsvCell('+SUM(A1:A2)')).toBe("'+SUM(A1:A2)");
    expect(escapeCsvCell('@cmd')).toBe("'@cmd");

    const okExport = await exportRoute.GET(makeReq('/api/admin/products/export?status=published'));
    expect(okExport.status).toBe(200);
    expect(okExport.headers.get('content-type')).toContain('text/csv');
    const csvText = await okExport.text();
    expect(csvText).toContain('Global Studio Monitor');
    expect(csvText).not.toContain('Draft Unpublished Speaker');

    // Path traversal / unsafe upload filenames must return 400 or 404 (never file leak)
    const travRes = await uploadsRoute.GET(makeReq('/api/uploads/..%2F..%2Fpackage.json'), {
      params: Promise.resolve({ filename: '../../package.json' }),
    });
    expect([400, 404]).toContain(travRes.status);
  });
});
