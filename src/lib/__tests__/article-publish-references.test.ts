/**
 * P9 (owner ruling 2026-09-23): journal monetisation — publish-time enforcement.
 *
 * THE RULING: enforcement lives at PUBLISH, not render time. An article that
 * cannot resolve every [product:slug] marker it contains, or that references
 * no catalogue product at all, must be REFUSED by the save handler with a
 * message naming the unresolvable slug — so the author fixes the mistake where
 * it was made instead of reading a red build days later. The render-time
 * assertion stays as a second net (see archive-server-render.guard.test.ts).
 *
 * Reference kinds (any one satisfies the "at least one reference" rule):
 *   - [product:slug] markers in content (new primary mechanism)
 *   - related_products entries (existing schema column, now read)
 *   - pre-existing /product/ links inside content HTML
 * All references must resolve to a LIVE PUBLISHED product row.
 *
 * GRANDFATHERED: the three articles published before P9 (best-kitchen-
 * essentials-2024, aesop-skincare-review, smart-home-products-2024) are not
 * retrofitted — the ledger records them as the named exception. The rule
 * below applies to every NEW publish and every re-save.
 */
import Database from 'better-sqlite3';
import os from 'os';
import jwt from 'jsonwebtoken';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = os.tmpdir() + `/alaya-p9-publish-${Date.now()}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({
  v4: () => `u-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
}));

// Auth flows through the same holder pattern as the P3 harness: getAuthUser
// reads the authorization header via the mocked next/headers.
const holder: { auth: string | null } = { auth: null };
jest.mock('next/headers', () => ({
  headers: jest.fn(async () => ({
    get: (k: string) => (k.toLowerCase() === 'authorization' ? holder.auth : null),
  })),
  cookies: jest.fn(async () => ({ get: () => undefined })),
}));

let adminToken = '';
let articlesRoute: any, articlesIdRoute: any, adminArticlesRoute: any, adminArticlesIdRoute: any;

const put = (route: any, id: string, body: any) =>
  route.PUT(
    { json: async () => body, url: 'http://test/x' } as any,
    { params: Promise.resolve({ id }) } as any,
  );

const post = (route: any, body: any) =>
  route.POST(
    { json: async () => body, url: 'http://test/x' } as any,
  );

const statusOf = async (r: any) => ({ status: r.status, body: await r.json() });

beforeAll(async () => {
  const { initializeDatabase, seedRoles, seedAdmin } = await import('@/lib/schema');
  initializeDatabase();
  seedRoles();
  seedAdmin();

  // Session watermark BEFORE signing (iat must be newer than updated_at):
  const db = new Database(tmpDbPath);
  db.prepare("UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE username = 'admin'").run();
  const adminUser = db.prepare("SELECT id, email FROM users WHERE username = 'admin'").get() as any;

  db.prepare("INSERT INTO brands (id, name, slug) VALUES ('b-1','Guard Brand','guard-brand')").run();
  db.prepare(`INSERT INTO products (id, name, slug, brand_id, status, current_price, created_at)
    VALUES ('p-live','Guard Live Product','guard-live-product','b-1','published',100, datetime('now'))`).run();
  db.prepare(`INSERT INTO products (id, name, slug, brand_id, status, current_price, created_at)
    VALUES ('p-dead','Guard Dead Product','guard-dead-product','b-1','published',100, datetime('now'))`).run();
  db.prepare("UPDATE products SET deleted_at = datetime('now') WHERE id = 'p-dead'").run();
  db.prepare(`INSERT INTO products (id, name, slug, brand_id, status, current_price, created_at)
    VALUES ('p-draft','Guard Draft Product','guard-draft-product','b-1','draft',100, datetime('now'))`).run();
  // A pre-P9 published article with ZERO product references (the grandfathered shape):
  db.prepare(`INSERT INTO articles (id, title, slug, content, status, published_at, related_products)
    VALUES ('a-old','Old Guide','old-guide','<p>old body, no references</p>','published', datetime('now'),'[]')`).run();
  db.close();

  adminToken = jwt.sign(
    { id: adminUser.id, email: adminUser.email, role: 'super_admin' },
    SECRET,
    { expiresIn: '1h' },
  );
  holder.auth = `Bearer ${adminToken}`;

  articlesRoute = await import('@/app/api/articles/route');
  articlesIdRoute = await import('@/app/api/articles/[id]/route');
  adminArticlesRoute = await import('@/app/api/admin/articles/route');
  adminArticlesIdRoute = await import('@/app/api/admin/articles/[id]/route');
});

const dbh = () => new Database(tmpDbPath, { readonly: true });
const articleRow = (id: string) =>
  (dbh().prepare('SELECT content, status, related_products FROM articles WHERE id = ?').get(id) as any);

describe('PUBLISH-TIME: unresolvable markers are refused by name', () => {
  it('PUT publishing with an unknown-slug marker returns 422 naming the slug, and the row is untouched', async () => {
    const res = await statusOf(await put(articlesIdRoute, 'a-old', {
      title: 'Old Guide', slug: 'old-guide', status: 'published',
      content: '<p>Look at [product:ghost-slug] for details.</p>',
      related_products: [],
    }));
    expect(res.status).toBe(422);
    expect(res.body.error).toContain('ghost-slug');
    const row = articleRow('a-old');
    expect(row.content).toBe('<p>old body, no references</p>'); // refused write left data intact
  });

  it('PUT publishing a marker pointing at a DRAFT or SOFT-DELETED product is refused by name', async () => {
    for (const slug of ['guard-draft-product', 'guard-dead-product']) {
      const res = await statusOf(await put(articlesIdRoute, 'a-old', {
        title: 'Old Guide', slug: 'old-guide', status: 'published',
        content: `<p>See [product:${slug}].</p>`, related_products: [],
      }));
      expect(res.status).toBe(422);
      expect(res.body.error).toContain(slug);
    }
  });

  it('POST (create) publishing with an unresolvable marker is refused by name', async () => {
    const res = await statusOf(await post(articlesRoute, {
      title: 'New Guide', slug: 'new-guide', status: 'published',
      content: '<p>Body about [product:no-such-thing].</p>', related_products: [],
    }));
    expect(res.status).toBe(422);
    expect(res.body.error).toContain('no-such-thing');
  });

  it('the admin twin refuses with the SAME contract (one implementation, both gates)', async () => {
    const res = await statusOf(await put(adminArticlesIdRoute, 'a-old', {
      title: 'Old Guide', slug: 'old-guide', status: 'published',
      content: '<p>[product:ghost-via-twin]</p>', related_products: [],
    }));
    expect(res.status).toBe(422);
    expect(res.body.error).toContain('ghost-via-twin');
  });
});

describe('PUBLISH-TIME: zero product references are refused', () => {
  it('PUT publishing with no markers, no related_products, no /product/ links is refused', async () => {
    const res = await statusOf(await put(articlesIdRoute, 'a-old', {
      title: 'Old Guide', slug: 'old-guide', status: 'published',
      content: '<p>A beautiful story with nothing to buy.</p>', related_products: [],
    }));
    expect(res.status).toBe(422);
    expect(res.body.error).toMatch(/no catalogue product/i);
    expect(articleRow('a-old').status).toBe('published'); // pre-existing row untouched
  });

  it('a related_products entry that does not resolve to a live product is refused by name', async () => {
    const res = await statusOf(await put(articlesIdRoute, 'a-old', {
      title: 'Old Guide', slug: 'old-guide', status: 'published',
      content: '<p>Body.</p>', related_products: ['ghost-related-slug'],
    }));
    expect(res.status).toBe(422);
    expect(res.body.error).toContain('ghost-related-slug');
  });

  it('pre-existing /product/ links in content count as references when they resolve', async () => {
    const res = await statusOf(await put(articlesIdRoute, 'a-old', {
      title: 'Old Guide', slug: 'old-guide', status: 'published',
      content: '<p>Read our <a href="/product/guard-live-product">review</a>.</p>',
      related_products: [],
    }));
    expect(res.status).toBe(200);
  });
});

describe('DRAFT passthrough and happy path', () => {
  it('saving a DRAFT with broken markers passes freely — enforcement is at publish', async () => {
    const res = await statusOf(await put(articlesIdRoute, 'a-old', {
      title: 'Old Guide', slug: 'old-guide', status: 'draft',
      content: '<p>Draft with [product:not-resolved-yet].</p>', related_products: [],
    }));
    expect(res.status).toBe(200);
    expect(articleRow('a-old').status).toBe('draft');
  });

  it('publishing with a resolvable marker + related products succeeds', async () => {
    const res = await statusOf(await put(articlesIdRoute, 'a-old', {
      title: 'Old Guide', slug: 'old-guide', status: 'published',
      content: '<p>Our pick: [product:guard-live-product].</p>',
      related_products: ['guard-live-product'],
    }));
    expect(res.status).toBe(200);
    const row = articleRow('a-old');
    expect(row.status).toBe('published');
    expect(row.content).toContain('[product:guard-live-product]');
  });
});
