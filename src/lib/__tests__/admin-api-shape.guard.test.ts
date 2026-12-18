/**
 * P3 — the 500 class (owner ruling 2026-09-22).
 *
 * THE RULE: wrong-shape input is a CLIENT error. A PUT with a flat body, a
 * missing required field, or an id in the URL instead of the payload must
 * answer 400 (or 404 for an unknown id) with a JSON error object that names
 * the problem — NEVER a 500, and NEVER a plain-text/HTML body.
 *
 * Reproduced on the pre-fix tree (FINDINGS-BATCH2.md step-3 sweep):
 *   - settings PUT with a flat body            -> 500 {error:"Failed to update settings"}
 *   - categories [id] PUT without slug         -> 500 (SqliteError NOT NULL, caught catch-all)
 *   - articles [id] PUT partial body           -> 500 (NOT NULL title)
 *   - /api/hero-slides/<id> PUT                -> PLAIN-TEXT 500 (no such route: Next.js HTML)
 *   - admin/users POST with a missing email    -> 500 (undefined bind)
 *
 * THE INVARIANTS GUARDED HERE:
 *   1. Behavior: every wrong-shape write below answers 4xx with a JSON body
 *      carrying a non-empty `error` string that names the field.
 *   2. No admin-reachable API route may return a non-JSON body: scanning all
 *      API route sources for `new Response(` (the only way to emit text/HTML
 *      from a route handler) must find zero. Next.js's framework 404/405
 *      pages are closed off by giving the documented REST shapes real
 *      handlers (hero-slides/[id]).
 *   3. Middleware's cookie-less 401 on /api/admin/* stays JSON.
 *
 * Harness: real schema + real auth, in-process — the same pattern as
 * admin-product-flow.test.ts.
 */
import Database from 'better-sqlite3';
import bcryptjs from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { readFileSync } from 'fs';
import { join } from 'path';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = require('os').tmpdir() + `/alaya-p3-shape-${Date.now()}.db`;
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

function makeRequest(url: string, method: string, body?: unknown) {
  return new Request(`http://localhost${url}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(holder.auth ? { authorization: holder.auth } : {}),
    },
    ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
  } as RequestInit);
}

async function callHandler(
  mod: Record<string, unknown>,
  name: string,
  req: Request,
  routeParams?: { params: Promise<{ id: string }> },
): Promise<Response> {
  const handler = mod[name];
  if (typeof handler !== 'function') {
    throw new Error(`${name} handler DOES NOT EXIST on this route module (would be a bare 405 in production).`);
  }
  return (handler as any)(req, routeParams);
}

describe('P3: wrong-shape writes answer 4xx JSON that names the problem', () => {
  let settingsRoute: Record<string, unknown>;
  let adminSettingsRoute: Record<string, unknown>;
  let articlesIdRoute: Record<string, unknown>;
  let adminArticlesIdRoute: Record<string, unknown>;
  let categoriesIdRoute: Record<string, unknown>;
  let adminCategoriesIdRoute: Record<string, unknown>;
  let heroIdRoute: Record<string, unknown>;
  let adminHeroIdRoute: Record<string, unknown>;
  let adminHeroRoute: Record<string, unknown>;
  let usersRoute: Record<string, unknown>;
  let adminToken = '';
  let heroSlideId = '';

  beforeAll(async () => {
    const { initializeDatabase, seedRoles, seedAdmin } = await import('@/lib/schema');
    initializeDatabase();
    seedRoles();
    seedAdmin();

    const db = new Database(tmpDbPath);
    db.prepare("UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE username = 'admin'").run();
    const adminUser = db.prepare("SELECT id, email FROM users WHERE username = 'admin'").get() as any;
    db.close();

    adminToken = jwt.sign(
      { id: adminUser.id, email: adminUser.email, role: 'super_admin' },
      SECRET,
      { expiresIn: '1h' },
    );
    holder.auth = `Bearer ${adminToken}`;

    // One hero slide to exercise the id-in-URL shape.
    adminHeroRoute = await import('@/app/api/admin/hero-slides/route');
    const created = await callHandler(
      adminHeroRoute, 'POST',
      makeRequest('/api/admin/hero-slides', 'POST', {
        headline: 'P3 Seed Slide', description: 'seed', status: 'draft',
        eyebrow: 'e', primary_cta_label: 'Go', primary_cta_url: '/x',
        secondary_cta_label: '', secondary_cta_url: '',
        desktop_image: '', tablet_image: '', mobile_image: '',
        background_color: '#fff', text_alignment: 'left', text_color: 'dark',
        layout: 'text-left', sort_order: 1, start_date: null, end_date: null,
      }),
    );
    heroSlideId = (await created.json()).id;

    // Real article + category rows so the "partial body on an EXISTING id"
    // probes hit the shape validation (not the 404-first check).
    const db2 = new Database(tmpDbPath);
    db2.prepare(
      "INSERT INTO articles (id, title, slug, content, status, created_at, updated_at) VALUES ('a1', 'P3 Seed Article', 'p3-seed-article', 'seed', 'draft', datetime('now'), datetime('now'))"
    ).run();
    db2.prepare(
      "INSERT INTO categories (id, name, slug) VALUES ('cat1', 'P3 Seed Category', 'p3-seed-category')"
    ).run();
    db2.close();

    settingsRoute = await import('@/app/api/settings/route');
    adminSettingsRoute = await import('@/app/api/admin/settings/route');
    articlesIdRoute = await import('@/app/api/articles/[id]/route');
    adminArticlesIdRoute = await import('@/app/api/admin/articles/[id]/route');
    categoriesIdRoute = await import('@/app/api/categories/[id]/route');
    adminCategoriesIdRoute = await import('@/app/api/admin/categories/[id]/route');
    heroIdRoute = await import('@/app/api/hero-slides/[id]/route');
    adminHeroIdRoute = await import('@/app/api/admin/hero-slides/[id]/route');
    usersRoute = await import('@/app/api/users/route');
  });

  async function jsonError(res: Response): Promise<{ status: number; error?: string; body: any }> {
    const text = await res.text();
    let body: any = null;
    try { body = JSON.parse(text); } catch { body = { __nonJson: text.slice(0, 80) }; }
    return { status: res.status, error: body?.error, body };
  }

  it('settings PUT with a flat (non-{settings}) body -> 400 naming the settings shape', async () => {
    const res = await callHandler(adminSettingsRoute, 'PUT', makeRequest('/api/admin/settings', 'PUT', { contact_email: 'x@y.z' }));
    const { status, error, body } = await jsonError(res);
    expect(status).toBe(400);
    expect(typeof error).toBe('string');
    expect(error!).toMatch(/settings/i);
    expect(body.__nonJson).toBeUndefined();
  });

  it('settings PUT with an empty object -> 400; malformed JSON -> 400', async () => {
    const empty = await jsonError(await callHandler(adminSettingsRoute, 'PUT', makeRequest('/api/admin/settings', 'PUT', {})));
    expect(empty.status).toBe(400);
    expect(empty.error).toMatch(/settings/i);

    const malformed = await jsonError(await callHandler(settingsRoute, 'PUT', makeRequest('/api/settings', 'PUT', '{not-json')));
    expect(malformed.status).toBe(400);
    expect(typeof malformed.error).toBe('string');
  });

  it('articles [id] PUT partial body (no title/slug) -> 400 naming them; unknown id -> 404', async () => {
    const partial = await jsonError(await callHandler(
      adminArticlesIdRoute, 'PUT',
      makeRequest('/api/admin/articles/a1', 'PUT', { subtitle: 'only a subtitle' }),
      { params: Promise.resolve({ id: 'a1' }) },
    ));
    expect(partial.status).toBe(400);
    expect(partial.error).toMatch(/title/i);
    expect(partial.error).toMatch(/slug/i);

    const missing = await jsonError(await callHandler(
      adminArticlesIdRoute, 'PUT',
      makeRequest('/api/admin/articles/does-not-exist', 'PUT', {
        title: 'T', slug: 't-' + Date.now(), status: 'draft',
      }),
      { params: Promise.resolve({ id: 'does-not-exist' }) },
    ));
    expect(missing.status).toBe(404);
    expect(missing.error).toMatch(/not found/i);
  });

  it('categories [id] PUT without slug -> 400 naming slug; unknown id -> 404', async () => {
    const noSlug = await jsonError(await callHandler(
      adminCategoriesIdRoute, 'PUT',
      makeRequest('/api/admin/categories/cat1', 'PUT', { name: 'Renamed' }),
      { params: Promise.resolve({ id: 'cat1' }) },
    ));
    expect(noSlug.status).toBe(400);
    expect(noSlug.error).toMatch(/slug/i);

    const missing = await jsonError(await callHandler(
      categoriesIdRoute, 'PUT',
      makeRequest('/api/categories/nope', 'PUT', { name: 'X', slug: 'x' }),
      { params: Promise.resolve({ id: 'nope' }) },
    ));
    expect(missing.status).toBe(404);
    expect(missing.error).toMatch(/not found/i);
  });

  it('hero-slides [id] PUT: id-in-URL is a real handler — partial merge 200, status-change 400, unknown id 404', async () => {
    const partial = await jsonError(await callHandler(
      adminHeroIdRoute, 'PUT',
      makeRequest(`/api/admin/hero-slides/${heroSlideId}`, 'PUT', { headline: 'Renamed by P3 test' }),
      { params: Promise.resolve({ id: heroSlideId }) },
    ));
    expect(partial.status).toBe(200); // partial merge WITHOUT status is legal (P1 contract)
    const db = new Database(tmpDbPath);
    const row = db.prepare('SELECT headline, description, status FROM hero_slides WHERE id = ?').get(heroSlideId) as any;
    db.close();
    expect(row.headline).toBe('Renamed by P3 test');
    expect(row.description).toBe('seed');   // absent field untouched
    expect(row.status).toBe('draft');       // status untouched

    const statusFlip = await jsonError(await callHandler(
      adminHeroIdRoute, 'PUT',
      makeRequest(`/api/admin/hero-slides/${heroSlideId}`, 'PUT', { status: 'published' }),
      { params: Promise.resolve({ id: heroSlideId }) },
    ));
    expect(statusFlip.status).toBe(400);
    expect(statusFlip.error).toMatch(/status/i);

    const missing = await jsonError(await callHandler(
      heroIdRoute, 'PUT',
      makeRequest('/api/hero-slides/nope', 'PUT', { headline: 'X' }),
      { params: Promise.resolve({ id: 'nope' }) },
    ));
    expect(missing.status).toBe(404);
    expect(missing.error).toMatch(/not found/i);
  });

  it('admin/users POST with a missing email -> 400 naming email, not a 500', async () => {
    const res = await callHandler(usersRoute, 'POST', makeRequest('/api/admin/users', 'POST', { username: 'u' + Date.now(), password: 'x' }));
    const { status, error, body } = await jsonError(res);
    expect(status).toBe(400);
    expect(error).toMatch(/email/i);
    expect(body.__nonJson).toBeUndefined();
  });
});

describe('P3 invariant: no admin-reachable API route can emit a non-JSON body', () => {
  it('no route module under src/app/api uses new Response( (the only text/HTML emitter)', () => {
    const { readdirSync } = require('fs');
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name === 'route.ts') {
          const text = readFileSync(full, 'utf8');
          if (text.includes('new Response(')) {
            hits.push(full);
          }
        }
      }
    };
    walk(join(process.cwd(), 'src', 'app', 'api'));
    expect(hits).toEqual([]);
  });

  it('proxy keeps the cookie-less /api/admin/* 401 as a JSON object', () => {
    const mw = readFileSync(join(process.cwd(), 'src', 'proxy.ts'), 'utf8');
    expect(mw).toMatch(/pathname\.startsWith\('\/api\/admin\/'\)/);
    expect(mw).toMatch(/NextResponse\.json\(\s*\{\s*error:\s*'Unauthorized'\s*\},\s*\{\s*status:\s*401/);
  });
});
