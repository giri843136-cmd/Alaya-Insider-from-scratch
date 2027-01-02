import fs from 'fs';
import os from 'os';
import path from 'path';

const dbPath = path.join(os.tmpdir(), `alaya-sitemap-best-${Date.now()}.db`);
process.env.DATABASE_PATH = dbPath;
jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));

import getDb from '@/lib/db';
import { initializeDatabase } from '@/lib/schema';
import { GET } from '@/app/sitemap-best.xml/route';

afterAll(() => { getDb().close(); fs.rmSync(dbPath, { force: true }); });

it('lists brand-store products and guides, and leaves the rest to the main sitemap', async () => {
  initializeDatabase();
  const add = getDb().prepare('INSERT INTO products (id, name, slug, status, india_affiliate_url) VALUES (?, ?, ?, ?, ?)');
  add.run('a', 'Brand', 'brand-item', 'published', 'https://track.vcommission.com/click?campaign_id=12979&pub_id=1');
  add.run('b', 'Draft', 'draft-item', 'draft', 'https://linksredirect.com/?cid=1');
  add.run('c', 'Market', 'market-item', 'published', 'https://track.vcommission.com/click?campaign_id=10240&pub_id=1');
  const xml = await GET().text();
  expect(xml).toContain('/product/brand-item<');
  expect(xml).toContain('/buying-guides/');
  expect(xml).not.toContain('draft-item');
  expect(xml).not.toContain('market-item');
});
