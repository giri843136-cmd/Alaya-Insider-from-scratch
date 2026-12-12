/**
 * P1 — hero partial-PUT guard (owner ruling 2026-09-22).
 *
 * THE DEFECT (reproduced live twice against 6315a68): PUT with a partial body
 * returned `200 {"success":true}` while every omitted text column was reset by
 * its `||''` default and status fell back to 'draft' — silent data destruction
 * reported as success:
 *
 *   PUT /api/admin/hero-slides {"id":…,"headline":"Everyday Finds, Better Chosen"}
 *   -> 200 {"success":true}
 *   disk: eyebrow "" description "" primary_cta_label "" status published->draft
 *
 * THE CONTRACT (owner P1): a partial update touches ONLY supplied fields; a
 * route that cannot do that without a full row must require the full row and
 * say so; NO partial write can change status.
 *
 * RED-FIRST: both GUARD tests fail against the pre-fix tree (the pre-fix PUT
 * wipes unsupplied columns and happily flips status on a 2-field body).
 */
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = require('os').tmpdir() + `/alaya-p1-hero-${Date.now()}.db`;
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
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  } as RequestInit);
}

async function callHandler(mod: Record<string, unknown>, name: string, req: Request): Promise<Response> {
  const handler = mod[name];
  if (typeof handler !== 'function') {
    throw new Error(`${name} handler DOES NOT EXIST on this route module (would be a bare 405 in production).`);
  }
  return (handler as any)(req);
}

const SLIDE_ID = 'p1-hero-slide-id';

// Every editable column the pre-fix PUT wrote — the byte-identity surface.
const EDITABLE = [
  'eyebrow', 'headline', 'description', 'primary_cta_label', 'primary_cta_url',
  'secondary_cta_label', 'secondary_cta_url', 'desktop_image', 'tablet_image',
  'mobile_image', 'background_color', 'text_alignment', 'text_color', 'layout',
  'status', 'sort_order', 'start_date', 'end_date',
] as const;

function seedFullSlide(db: Database.Database) {
  db.prepare(
    `INSERT INTO hero_slides (id, eyebrow, headline, description, primary_cta_label, primary_cta_url,
       secondary_cta_label, secondary_cta_url, desktop_image, tablet_image, mobile_image,
       background_color, text_alignment, text_color, layout, status, sort_order, start_date, end_date)
     VALUES (?, 'CURATED THIS SEASON', 'Everyday Finds, Better Chosen',
       'Discover useful pieces for work, home and everything in between.',
       'Explore the Collection', '/products', 'The Journal', '/journal',
       '/images/hero/d.jpg', '/images/hero/t.jpg', '/images/hero/m.jpg',
       '#f8f6f3', 'left', 'dark', 'text-left', 'published', 3,
       '2026-01-01', '2026-12-31')`,
  ).run(SLIDE_ID);
}

function readRow(db: Database.Database): Record<string, unknown> {
  return db.prepare('SELECT * FROM hero_slides WHERE id = ?').get(SLIDE_ID) as any;
}

describe('P1 hero PUT: partial updates touch only supplied fields; status needs the full row', () => {
  let heroRoute: Record<string, unknown>;
  let adminToken = '';

  beforeAll(async () => {
    const { initializeDatabase, seedRoles, seedAdmin } = await import('@/lib/schema');
    initializeDatabase();
    seedRoles();
    seedAdmin();

    const db = new Database(tmpDbPath);
    db.prepare("UPDATE users SET updated_at = '2026-01-01 00:00:00' WHERE username = 'admin'").run();
    const adminUser = db.prepare("SELECT id, email FROM users WHERE username = 'admin'").get() as any;
    seedFullSlide(db);
    db.close();

    adminToken = jwt.sign(
      { id: adminUser.id, email: adminUser.email, role: 'super_admin' },
      SECRET,
      { expiresIn: '1h' },
    );

    heroRoute = await import('@/app/api/hero-slides/route');
  });

  it('byte-identity: PUT {id, headline} changes ONLY headline — every other column byte-identical', async () => {
    holder.auth = `Bearer ${adminToken}`;
    const db0 = new Database(tmpDbPath);
    const before = readRow(db0);
    db0.close();

    const res = await callHandler(
      heroRoute, 'PUT',
      makeRequest('/api/hero-slides', 'PUT', { id: SLIDE_ID, headline: 'Everyday Finds, Better Chosen' }),
    );
    const data = await res.json().catch(() => ({}));
    expect(res.status).toBe(200);

    const db = new Database(tmpDbPath);
    const after = readRow(db);
    db.close();

    for (const col of EDITABLE) {
      if (col === 'headline') continue;
      if (after[col] !== before[col]) {
        throw new Error(
          `byte-identity violated: "${col}" changed without being supplied — ` +
          `before=${JSON.stringify(before[col])} after=${JSON.stringify(after[col])}`,
        );
      }
    }
    expect(after.headline).toBe('Everyday Finds, Better Chosen');
  });

  it('GUARD: partial write supplying status is refused with a named 400 and changes NOTHING', async () => {
    holder.auth = `Bearer ${adminToken}`;
    const db0 = new Database(tmpDbPath);
    const before = readRow(db0);
    db0.close();

    const res = await callHandler(
      heroRoute, 'PUT',
      makeRequest('/api/hero-slides', 'PUT', { id: SLIDE_ID, status: 'draft' }),
    );
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(typeof data.error).toBe('string');
    expect(data.error.toLowerCase()).toContain('full');

    const db = new Database(tmpDbPath);
    const after = readRow(db);
    db.close();
    expect(after.status).toBe(before.status); // 'published' — untouched
    for (const col of EDITABLE) expect(after[col]).toBe(before[col]);
  });

  it('a partial write of a non-status field applies that field and preserves the rest (explicit empty honored)', async () => {
    holder.auth = `Bearer ${adminToken}`;
    const res = await callHandler(
      heroRoute, 'PUT',
      makeRequest('/api/hero-slides', 'PUT', { id: SLIDE_ID, eyebrow: '' }),
    );
    expect(res.status).toBe(200);
    const db = new Database(tmpDbPath);
    const after = readRow(db);
    db.close();
    expect(after.eyebrow).toBe(''); // explicit empty string APPLIES (absent never does)
    expect(after.headline).toBe('Everyday Finds, Better Chosen');
    expect(after.status).toBe('published'); // status untouched by a non-status partial
  });

  it('a FULL-row write (every editable field present) may change status and persists it', async () => {
    holder.auth = `Bearer ${adminToken}`;
    const db0 = new Database(tmpDbPath);
    const before = readRow(db0);
    db0.close();

    const body: Record<string, unknown> = { id: SLIDE_ID };
    for (const col of EDITABLE) body[col] = before[col];
    body.status = 'draft'; // full payload → status change allowed
    const res = await callHandler(heroRoute, 'PUT', makeRequest('/api/hero-slides', 'PUT', body));
    expect(res.status).toBe(200);

    const db = new Database(tmpDbPath);
    const after = readRow(db);
    db.close();
    expect(after.status).toBe('draft');
  });

  it('PUT with an unknown slide id is a named 404 (pre-fix: silent success no-op)', async () => {
    holder.auth = `Bearer ${adminToken}`;
    const res = await callHandler(
      heroRoute, 'PUT',
      makeRequest('/api/hero-slides', 'PUT', { id: 'no-such-slide', headline: 'x' }),
    );
    expect(res.status).toBe(404);
    const data = await res.json();
    expect(typeof data.error).toBe('string');
  });

  it('existing contracts keep working: settings PUT and bulk reorder are untouched', async () => {
    holder.auth = `Bearer ${adminToken}`;
    const resSettings = await callHandler(
      heroRoute, 'PUT',
      makeRequest('/api/hero-slides', 'PUT', { settings: { autoplay: 'true' } }),
    );
    expect(resSettings.status).toBe(200);

    const resOrder = await callHandler(
      heroRoute, 'PUT',
      makeRequest('/api/hero-slides', 'PUT', { order: [SLIDE_ID] }),
    );
    expect(resOrder.status).toBe(200);
    const db = new Database(tmpDbPath);
    const after = readRow(db);
    db.close();
    expect(after.sort_order).toBe(0);

    const junk = await callHandler(
      heroRoute, 'PUT', makeRequest('/api/hero-slides', 'PUT', { foo: 'bar' }),
    );
    expect(junk.status).toBe(400);
  });
});
