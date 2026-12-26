/**
 * SEARCH: the "socks" owner report — exact pass honest, fuzzy fallback honest.
 *
 * Owner report (2026-12-25): searching "socks" on the live catalogue shows
 * vests, sleep-suits and sleeveless swimsuits — nobody types "socks" and wants
 * a bikini. The live page (owner-pasted) showed:
 *   SocksXpress cap · Dollar Bigboss vests (×3) · MINIKLUB sleep suit · Miakee swimsuits (×3)
 *
 * These tests reproduce that exact fixture (the cap is a misleading brand-only match;
 * the rest are unrelated garments) at catalogue scale — the cap sits past the
 * 500-row arbitrary slice — and pin both surfaces:
 *   - the exact product-type pass refuses every row, including the cap;
 *   - the typo-tolerant pass (exact-0, e.g. a misspelling) finds the needle
 *     and still refuses the unrelated rows.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { NextRequest } from 'next/server';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-socks-'));
const tmpDbPath = path.join(tmpDir, 'alaya.db');
process.env.DATABASE_PATH = tmpDbPath;
process.env.NODE_ENV = 'test';
process.env.AUTH_SECRET = 'test-secret-value-0123456789abcdef';
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({ v4: () => `u-${Math.random().toString(36).slice(2)}` }));

import getDb from '@/lib/db';
import { initializeDatabase } from '@/lib/schema';
import { getProductsPageData } from '@/lib/products-page-data';

const OWNER_ROWS: [string, string][] = [
  ['p-cap', 'SocksXpress Black Marvel Panther Embroidered Trucker Cap'],
  ['p-vest-1', 'Dollar Bigboss Assorted Cotton Regular Fit Vest (Pack Of 5)'],
  ['p-vest-2', 'Dollar Bigboss Assorted Cotton Regular Fit Vest (Pack Of 2)'],
  ['p-vest-3', 'Dollar Bigboss Assorted Cotton Regular Fit Vest (Pack Of 10)'],
  ['p-sleep', 'MINIKLUB Multicolor Printed Long Sleeves Sleep Suit (Pack Of 2)'],
  ['p-mia-1', 'Miakee Blue Sleeveless Swimsuit'],
  ['p-mia-2', 'Miakee Pink Printed Sleeveless Swimsuit Set'],
  ['p-mia-3', 'Miakee Brown Sleeveless Swimsuit'],
];
const FILLER_ROWS = 1_200;

describe('socks-class search — exact pass and fuzzy fallback honesty', () => {
  beforeAll(() => {
    initializeDatabase();
    const db = getDb();
    const insert = db.prepare(
      `INSERT INTO products (id, name, slug, status, published_at)
       VALUES (?, ?, ?, 'published', datetime('now'))`,
    );
    db.transaction(() => {
      for (let i = 0; i < FILLER_ROWS; i += 1) {
        insert.run(`fill-${i}`, `Filler Product ${i} widget`, `filler-product-${i}`);
      }
      // The owner's fixture goes LAST, so the cap sits past the 500-row arbitrary
      // slice a naive LIMIT-500 fuzzy pool would otherwise see.
      for (const [id, name] of OWNER_ROWS) {
        insert.run(id, name, id);
      }
    })();
  });

  afterAll(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    delete process.env.DATABASE_PATH;
  });

  const names = (rows: any[]) => rows.map((p: any) => p.name);

  it('the /api/search exact pass refuses caps, vests and swimsuits', async () => {
    const { GET } = require('@/app/api/search/route');
    const request = new NextRequest('http://localhost/api/search?q=socks');
    const response = await GET(request);
    const payload = (await response.json()) as { products: any[]; fuzzy: boolean };
    const productNames = names(payload.products);
    expect(productNames).not.toContain('SocksXpress Black Marvel Panther Embroidered Trucker Cap');
    for (const [, name] of OWNER_ROWS.slice(1)) {
      expect(productNames).not.toContain(name);
    }
    // An exact product hit must never be labelled a close match.
    expect(payload.fuzzy).toBe(false);
  }, 120_000);

  it('the /products grid exact pass agrees', async () => {
    const data = await getProductsPageData({ search: 'socks' });
    const gridNames = names(data.products);
    expect(gridNames).not.toContain('SocksXpress Black Marvel Panther Embroidered Trucker Cap');
    for (const [, name] of OWNER_ROWS.slice(1)) expect(gridNames).not.toContain(name);
    expect(data.fuzzy).toBe(false);
  });

  it('the typo-tolerant pass finds the needle past the arbitrary slice and still refuses unrelated rows', async () => {
    // "sockspress" exact-matches nothing (the cap is SocksXpress), so this goes
    // through the candidate pool inside the grid — with the needle past the
    // 500-row slice the old pool could never see.
    const data = await getProductsPageData({ search: 'sockspress' });
    const gridNames = names(data.products);
    expect(gridNames).toContain('SocksXpress Black Marvel Panther Embroidered Trucker Cap');
    for (const [, name] of OWNER_ROWS.slice(1)) expect(gridNames).not.toContain(name);
    expect(data.fuzzy).toBe(true);
  }, 120_000);

  it('shows the whole honest socks shelf by default — not the first eight', async () => {
    // Owner report: "showing only 8 products". Fifteen socks-class rows, all
    // exact matches, and the default limit must return the whole shelf.
    const db = getDb();
    const insert = db.prepare(
      `INSERT INTO products (id, name, slug, status, published_at)
       VALUES (?, ?, ?, 'published', datetime('now'))`,
    );
    for (let i = 1; i <= 15; i += 1) {
      insert.run(`p-sock-${i}`, `SocksXpress Colourful Ankle Socks Pack ${i}`, `sockspress-ankle-${i}`);
    }

    const { GET } = require('@/app/api/search/route');
    const request = new NextRequest('http://localhost/api/search?q=socks');
    const response = await GET(request);
    const payload = (await response.json()) as { products: any[] };
    // Only the 15 socks rows are honest matches; the cap is not a sock.
    expect(payload.products.length).toBe(15);
    for (const name of payload.products.map((p: any) => p.name)) {
      expect(name).toContain('Ankle Socks');
    }

    const typo = await GET(new NextRequest('http://localhost/api/search?q=sokcs'));
    const typoPayload = (await typo.json()) as { products: any[]; fuzzy: boolean };
    expect(typoPayload.products.length).toBeGreaterThan(0);
    expect(typoPayload.products.every((p: any) => p.name.includes('Ankle Socks'))).toBe(true);
    expect(typoPayload.fuzzy).toBe(true);

    const capped = await GET(new NextRequest('http://localhost/api/search?q=socks&limit=5'));
    const cappedPayload = (await capped.json()) as { products: any[] };
    expect(cappedPayload.products).toHaveLength(5);
  }, 120_000);

  it('the /api/search fuzzy pass agrees (exact-0, needle past the arbitrary slice)', async () => {
    const { GET } = require('@/app/api/search/route');
    const request = new NextRequest('http://localhost/api/search?q=sockspress');
    const response = await GET(request);
    const payload = (await response.json()) as { products: any[]; fuzzy: boolean };
    const productNames = names(payload.products);
    expect(productNames).toContain('SocksXpress Black Marvel Panther Embroidered Trucker Cap');
    for (const [, name] of OWNER_ROWS.slice(1)) expect(productNames).not.toContain(name);
    expect(payload.fuzzy).toBe(true);
  }, 120_000);
});
