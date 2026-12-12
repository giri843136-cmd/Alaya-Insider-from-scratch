/**
 * JOB B (owner, 2026-11-20): the admin owns the chrome.
 *
 * Pinned here:
 *   1. MENUS ROUND-TRIP — PUT then GET returns the normalised list (sort =
 *      array index), invisible items retained.
 *   2. REJECTIONS — external href, unknown location, empty label, missing
 *      session (401). The href rule is the same function the guard suite uses.
 *   3. Every write is recorded in the activity log.
 *   4. FALLBACK RENDER — with no `menus` rows the storefront renders the
 *      exact chrome that shipped before the admin owned it.
 *   5. show_in_nav = 0 removes a department from the header rail and the
 *      footer Discover column (rendered), and — because the panel and the
 *      search scope read the same array — from those surfaces too (pinned at
 *      the source, since both are conditional/client-rendered).
 */
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import fs from 'fs';
import os from 'os';
import path from 'path';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = os.tmpdir() + `/alaya-chrome-admin-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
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
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, back: () => {} }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
  notFound: () => { throw new Error('NOT_FOUND'); },
  redirect: (url: string) => { throw new Error('REDIRECT:' + url); },
}));
jest.mock('next/link', () => ({
  __esModule: true,
  default: (props: any) => createElement('a', { href: props.href, className: props.className }, props.children),
}));

function makeRequest(url: string, method: string, body?: unknown) {
  return new Request(`http://localhost${url}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(holder.auth ? { authorization: holder.auth } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  } as RequestInit);
}

afterAll(() => {
  try { fs.unlinkSync(tmpDbPath); } catch {}
});

describe('JOB B: menus API', () => {
  let menusRoute: Record<string, any>;
  let adminToken = '';

  beforeAll(async () => {
    const schema = await import('@/lib/schema');
    schema.initializeDatabase();
    schema.seedRoles();
    schema.seedAdmin();

    const db = new Database(tmpDbPath);
    db.prepare("UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE username = 'admin'").run();
    const adminUser = db.prepare("SELECT id, email FROM users WHERE username = 'admin'").get() as any;
    db.close();
    adminToken = jwt.sign({ id: adminUser.id, email: adminUser.email, role: 'super_admin' }, SECRET, { expiresIn: '1h' });

    menusRoute = await import('@/app/api/admin/menus/route');
  });

  it('401 without a session, for both GET and PUT', async () => {
    holder.auth = null;
    expect((await menusRoute.GET(makeRequest('/api/admin/menus', 'GET'))).status).toBe(401);
    expect((await menusRoute.PUT(makeRequest('/api/admin/menus', 'PUT', { location: 'header_rail', items: [] }))).status).toBe(401);
  });

  it('a DB with no row serves the shipped defaults (the screen is never empty)', async () => {
    holder.auth = `Bearer ${adminToken}`;
    const res = await menusRoute.GET(makeRequest('/api/admin/menus', 'GET'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.menus.header_rail.items.map((i: any) => i.label)).toEqual(['Guides', 'Collections']);
    expect(body.menus.footer_shop.title).toBe('Shop');
    expect(body.menus.footer_discover.meta.limit).toBe(8);
  });

  it('PUT → GET round-trip: normalised sort, invisible item retained, activity logged', async () => {
    holder.auth = `Bearer ${adminToken}`;
    const put = await menusRoute.PUT(
      makeRequest('/api/admin/menus', 'PUT', {
        location: 'header_rail',
        items: [
          { label: 'Guides', href: '/journal', visible: true },
          { label: 'Compare', href: '/compare', visible: false },
        ],
      }),
    );
    expect(put.status).toBe(200);

    const get = await menusRoute.GET(makeRequest('/api/admin/menus?location=header_rail', 'GET'));
    const body = await get.json();
    expect(body.menu.items).toHaveLength(2);
    expect(body.menu.items.map((i: any) => i.sort)).toEqual([0, 1]);
    expect(body.menu.items[1]).toMatchObject({ label: 'Compare', href: '/compare', visible: false });

    const db = new Database(tmpDbPath);
    const log = db.prepare("SELECT details FROM activity_logs WHERE entity_type = 'menu' AND entity_id = 'header_rail' ORDER BY rowid DESC LIMIT 1").get() as any;
    db.close();
    expect(log).toBeTruthy();
    expect(log.details).toContain('Compare');
  });

  it('rejects an external href', async () => {
    holder.auth = `Bearer ${adminToken}`;
    const res = await menusRoute.PUT(
      makeRequest('/api/admin/menus', 'PUT', {
        location: 'header_rail',
        items: [{ label: 'Evil', href: 'https://example.com', visible: true }],
      }),
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/internal|start with/i);
  });

  it('rejects an href with no route', async () => {
    holder.auth = `Bearer ${adminToken}`;
    const res = await menusRoute.PUT(
      makeRequest('/api/admin/menus', 'PUT', {
        location: 'header_rail',
        items: [{ label: 'Typo', href: '/products/not-a-real-route', visible: true }],
      }),
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/does not resolve/i);
  });

  it('rejects an unknown location and an empty label', async () => {
    holder.auth = `Bearer ${adminToken}`;
    const badLocation = await menusRoute.PUT(
      makeRequest('/api/admin/menus', 'PUT', { location: 'sidebar', items: [] }),
    );
    expect(badLocation.status).toBe(400);
    expect((await badLocation.json()).error).toMatch(/unknown location/i);

    const badLabel = await menusRoute.PUT(
      makeRequest('/api/admin/menus', 'PUT', {
        location: 'header_rail',
        items: [{ label: '   ', href: '/products', visible: true }],
      }),
    );
    expect(badLabel.status).toBe(400);
    expect((await badLabel.json()).error).toMatch(/label/i);
  });
});

describe('JOB B: the storefront reads the chrome, with fallbacks', () => {
  let db: Database.Database;

  beforeAll(async () => {
    // The API suite above wrote one header_rail row; clear menus so this
    // suite exercises the fallback path on a fresh-shaped database.
    db = new Database(tmpDbPath);
    db.prepare('DELETE FROM menus').run();
    // sort_order -1 puts the probe department first, inside the footer's
    // bounded Discover slice (lead links + first 8 departments).
    db.prepare("INSERT INTO categories (id, name, slug, parent_id, sort_order, show_in_nav) VALUES ('cc-a', 'ZZ Chrome Dept', 'zz-chrome-dept', NULL, -1, 1)").run();
    db.close();
  });

  const renderLayout = async () => {
    const PublicLayout = (await import('@/app/(public)/layout')).default as any;
    return renderToStaticMarkup(await PublicLayout({ children: null }));
  };

  it('renders the exact shipped chrome when the menus table is empty', async () => {
    const html = await renderLayout();
    const footer = html.slice(html.indexOf('<footer'));
    // Footer columns from the fallback seeds.
    for (const label of ['All Products', 'Saved Items', 'Affiliate Disclosure', 'Privacy', 'Cookies']) {
      expect(footer).toContain(label);
    }
    // The Discover column's fixed lead link, the bounded department slice and
    // the "All departments" link to the full list.
    expect(footer).toContain('All departments');
    // The header rail's fixed links.
    const header = html.slice(0, html.indexOf('<main'));
    expect(header).toContain('href="/journal"');
    expect(header).toContain('href="/collections"');
  });

  it('show_in_nav = 0 removes the department from the header rail and the footer Discover column', async () => {
    const before = await renderLayout();
    expect(before.slice(0, before.indexOf('<main'))).toContain('/category/zz-chrome-dept');
    expect(before.slice(before.indexOf('<footer'))).toContain('/category/zz-chrome-dept');

    const conn = new Database(tmpDbPath);
    conn.prepare("UPDATE categories SET show_in_nav = 0 WHERE slug = 'zz-chrome-dept'").run();
    conn.close();

    const after = await renderLayout();
    expect(after.slice(0, after.indexOf('<main'))).not.toContain('/category/zz-chrome-dept');
    expect(after.slice(after.indexOf('<footer'))).not.toContain('/category/zz-chrome-dept');
  });

  it('the department panel and the search scope read the SAME array (no second list)', () => {
    const header = fs.readFileSync(path.join(process.cwd(), 'src/components/public/Header.tsx'), 'utf8');
    // Both maps (rail + panel) iterate navDepartments; neither filters on is_live.
    const maps = header.match(/\{navDepartments\.map\(/g) || [];
    expect(maps.length).toBeGreaterThanOrEqual(2);
    expect(header).not.toContain('navDepartments.filter');

    // OWNER RULING (2026-11-26): one search box, and it is the header bar, so the
    // search scope now lives in the header's select — still the same array, still
    // no second list. /search consumes the `dept` the header sends.
    expect(header).toContain('name="dept"');
    expect(header).toContain('navDepartments.map((c) => (');
    const searchClient = fs.readFileSync(path.join(process.cwd(), 'src/app/(public)/search/SearchClient.tsx'), 'utf8');
    expect(searchClient).not.toMatch(/<select/);
    expect(searchClient).toContain("searchParams.get('dept')");
  });
});
