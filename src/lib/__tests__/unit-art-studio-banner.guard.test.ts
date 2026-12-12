/**
 * ART STUDIO — banner slots (owner ruling 2026-11-21).
 *
 * The owner's ask: "i need to edit, upload, crope size resize everything in
 * admin pannel … there is no special place for uploading for banner images
 * for all departments, catagerys, sub catagerys."
 *
 * The law this suite pins:
 *   1. `categories` carries banner_image / banner_image_mobile / banner_focus
 *      at EVERY level (one additive ALTER each, idempotent across reboots).
 *   2. A PUT writes them, and a PUT that omits them KEEPS the stored value —
 *      the category editor knows nothing about banners, and a full-row save
 *      from it must never blank art the studio set.
 *   3. An explicit '' clears, because "remove this banner" has to be possible.
 *   4. The storefront reads them as a fallback chain: banner, else tile image.
 */
import Database from 'better-sqlite3';
import os from 'os';
import fs from 'fs';
import path from 'path';

const tmpDbPath = os.tmpdir() + `/alaya-art-studio-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
process.env.AUTH_SECRET = 'test-secret-value-0123456789abcdef';
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({
  v4: () => `as-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
}));
jest.mock('next/headers', () => ({ headers: async () => ({ get: () => undefined }) }));

afterAll(() => { try { fs.unlinkSync(tmpDbPath); } catch {} });

const readSrc = (rel: string): string => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

describe('ART STUDIO — banner slots', () => {
  let db: Database.Database;
  const fixtureId = 'as-fix';
  const admin = { id: 'as-admin', role_id: 'r', permissions: { all: true } };
  const NextRequestCtor = () => (require('next/server')).NextRequest;

  const withAuth = async <T,>(fn: () => Promise<T>): Promise<T> => {
    const authMod = await import('@/lib/auth');
    const original = (authMod as any).getAuthUser;
    (authMod as any).getAuthUser = async () => admin;
    try {
      return await fn();
    } finally {
      (authMod as any).getAuthUser = original;
    }
  };

  const stored = (id: string): any => db.prepare('SELECT * FROM categories WHERE id = ?').get(id);

  const put = async (over: any = {}) => {
    const { PUT } = await import('@/app/api/categories/[id]/route');
    const req = new (NextRequestCtor())(`http://localhost/api/categories/${fixtureId}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'AS Banner Cat', slug: 'as-banner-cat', ...over }),
    });
    return withAuth(() => PUT(req, { params: Promise.resolve({ id: fixtureId }) }));
  };

  beforeAll(async () => {
    const schema = await import('@/lib/schema');
    schema.initializeDatabase();
    // Run the migrations a second time: every ALTER here must be idempotent,
    // and the owner's deploy path boots the same code over a populated DB.
    schema.initializeDatabase();
    db = new Database(tmpDbPath);
    db.prepare(
      "INSERT INTO categories (id, name, slug, description, image, parent_id, sort_order) VALUES (?, 'AS Banner Cat', 'as-banner-cat', 'fixture', '/images/categories/electronics.jpg', NULL, 99)",
    ).run(fixtureId);
  });

  test('the three banner columns exist and default to NULL', () => {
    const cols = db.prepare('PRAGMA table_info(categories)').all() as any[];
    const names = cols.map((c) => c.name);
    for (const col of ['banner_image', 'banner_image_mobile', 'banner_focus']) {
      expect(names).toContain(col);
    }
    const row = stored(fixtureId);
    expect(row.banner_image).toBeNull();
    expect(row.banner_image_mobile).toBeNull();
    expect(row.banner_focus).toBeNull();
  });

  test('PUT persists banner art and its focal point', async () => {
    // The studio sends the whole row, so the tile slot rides along untouched.
    const res = await put({
      image: '/images/categories/electronics.jpg',
      banner_image: '/images/categories/electronics/banner.webp',
      banner_image_mobile: '/images/categories/electronics/banner-phone.webp',
      banner_focus: '20% 40%',
    });
    expect(res.status).toBe(200);

    const row = stored(fixtureId);
    expect(row.banner_image).toBe('/images/categories/electronics/banner.webp');
    expect(row.banner_image_mobile).toBe('/images/categories/electronics/banner-phone.webp');
    expect(row.banner_focus).toBe('20% 40%');
    // The tile image is a different slot and must not be touched.
    expect(row.image).toBe('/images/categories/electronics.jpg');
  });

  test('a PUT that omits the banner keys keeps them (the category editor case)', async () => {
    const res = await put({ name: 'AS Banner Cat', slug: 'as-banner-cat' });
    expect(res.status).toBe(200);

    const row = stored(fixtureId);
    expect(row.banner_image).toBe('/images/categories/electronics/banner.webp');
    expect(row.banner_image_mobile).toBe('/images/categories/electronics/banner-phone.webp');
    expect(row.banner_focus).toBe('20% 40%');
  });

  test("an explicit '' clears a banner (removal is possible)", async () => {
    const res = await put({ banner_image: '', banner_image_mobile: '', banner_focus: '' });
    expect(res.status).toBe(200);

    const row = stored(fixtureId);
    expect(row.banner_image).toBeNull();
    expect(row.banner_image_mobile).toBeNull();
    expect(row.banner_focus).toBeNull();
  });

  test('the band paints the banner slot only — never the tile', () => {
    const page = readSrc('src/app/(public)/category/[...slug]/page.tsx');
    // OWNER RULING 2026-11-23 (supersedes the 2026-11-21 fallback chain):
    // "banner images should render only in the banner section, not in card or
    // thumbnail; card or thumbnail images should run only in card/thumbnail,
    // not on banner." The band paints the banner slot and NOTHING else — no
    // `|| category.image`, which put a 4:3 card file in a 3:1 frame.
    expect(page).toMatch(/const bannerImage = category\.banner_image \|\| '';/);
    expect(page).not.toMatch(/banner_image \|\| category\.image/);
    // With no banner art the header keeps its type-only shape — the
    // sanctioned empty state, never a stretched thumbnail.
    expect(page).toMatch(/\{bannerImage \? \(/);
    // A focal point only reaches CSS through the validator, never raw.
    expect(page).toMatch(/objectPosition: focusToCss\(category\.banner_focus\)/);
  });

  test('a slot that inherits art shows it instead of "Empty"', () => {
    const page = readSrc('src/app/admin/art/page.tsx');
    // The owner read an empty Banner slot as "my uploads are not showing".
    // The slot now previews what the storefront actually paints.
    expect(page).toMatch(/fallbackUrl=\{draft\.image \|\| ''\}/);
    // 2026-11-23: the tile is a REFERENCE beside an empty banner slot — never
    // the art the band paints.
    expect(page).toMatch(/reference only, never painted on the banner/);
  });

  test('uploads persist immediately, not only on Save art', () => {
    const page = readSrc('src/app/admin/art/page.tsx');
    // Every cropper hands its URL to saveField, which PUTs the row at once.
    expect(page).toMatch(/onUploaded=\{\(url\) => \{ void saveField\('banner_image', url\); \}\}/);
    expect(page).toMatch(/onUploaded=\{\(url\) => \{ void saveField\('image', url\); \}\}/);
    expect(page).toMatch(/const saveField = async/);
  });

  test('the boot pass routes every uploaded file to its own slot — never both', () => {
    const tax = readSrc('src/lib/category-taxonomy.ts');
    // OWNER RULING 2026-11-23. The suffix decides the slot; nothing crosses.
    //   -department-banner / -banner → banner_image
    //   -banner-phone                → banner_image_mobile
    //   -category-card / -subcategory-thumb → image
    expect(tax).toMatch(/\['-department-banner\.webp', 'banner'\]/);
    expect(tax).toMatch(/\['-banner-phone\.webp', 'banner-phone'\]/);
    expect(tax).toMatch(/\['-banner\.webp', 'banner'\]/);
    expect(tax).toMatch(/\['-category-card\.webp', 'card'\]/);
    expect(tax).toMatch(/\['-subcategory-thumb\.webp', 'card'\]/);
    // The three cross-slot shapes are gone by name, not merely unused:
    expect(tax).not.toMatch(/UPDATE categories SET banner_image = image/);
    // The upload lives in one folder per department, so the scan recurses.
    expect(tax).toMatch(/const walkArt = \(dir: string, rel: string\)/);
    // A live file the pass did not put there is owner-managed: HELD. A file
    // that is gone is a dead ref: replaced, or blanked when nothing replaces it.
    expect(tax).toMatch(/slots HELD \(live owner art, not overwritten\)/);
    expect(tax).toMatch(/dead \/images\/categories refs blanked/);
  });

  test('the admin lists every level, so every level can carry art', () => {
    const page = readSrc('src/app/admin/art/page.tsx');
    expect(page).toMatch(/DEPTH_LABEL/);
    expect(page).toMatch(/banner_image_mobile/);
    expect(page).toMatch(/banner_focus/);
    // Both slot families are present: banner (3:1) and tile (4:3).
    expect(page).toMatch(/aspect=\{3\}/);
    expect(page).toMatch(/aspect=\{4 \/ 3\}/);
  });
});
