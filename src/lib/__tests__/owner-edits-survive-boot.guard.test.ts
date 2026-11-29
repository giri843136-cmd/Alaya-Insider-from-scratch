/**
 * GUARD — "once I change something in the admin panel, nothing changes it back."
 *
 * Owner (2026-11-29): "make sure everything will stay permanent it should not
 * change untill i make any any changes in only admin pannel."
 *
 * The individual seeders each claim to fill-empty-only, and `admin-is-final-
 * everywhere.guard.test.ts` pins two of them at the source level (product and
 * category SEO copy). That is not the same claim. The promise the owner is
 * making is about the WHOLE BOOT: restart the process, deploy a new build, boot
 * a database that already exists — and every line he wrote is still there,
 * character for character.
 *
 * So this test does not inspect seed functions. It boots the real
 * `ensureDbReady()` — the exact call every server process makes on start — twice
 * against one database, with owner edits written in between, and compares the
 * rows afterwards. If any boot-time seeder ever regresses to an unconditional
 * UPDATE, this fails with the column that moved.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

jest.mock('uuid', () => ({ v4: () => `u-${Math.random().toString(36).slice(2)}` }));

/** Run `fn` inside a throwaway project cwd with its own database file. */
function withTempDb<T>(fn: () => T): T {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'perm-'));
  const prevCwd = process.cwd();
  const prevEnv = { ...process.env };
  process.chdir(tmp);
  process.env.NODE_ENV = 'production';
  process.env.DATABASE_PATH = path.join(tmp, 'owner.db');
  delete process.env.SEED_CATALOGUE;
  jest.resetModules();
  try {
    return fn();
  } finally {
    process.chdir(prevCwd);
    for (const k of ['NODE_ENV', 'DATABASE_PATH', 'SEED_CATALOGUE']) {
      if (k in prevEnv) process.env[k] = prevEnv[k] as string;
      else delete process.env[k];
    }
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/** `withTempDb` for tests that await inside the sandbox. */
async function withTempDbAsync<T>(fn: () => Promise<T>): Promise<T> {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'perm-'));
  const prevCwd = process.cwd();
  const prevEnv = { ...process.env };
  process.chdir(tmp);
  process.env.NODE_ENV = 'production';
  process.env.DATABASE_PATH = path.join(tmp, 'owner.db');
  delete process.env.SEED_CATALOGUE;
  jest.resetModules();
  try {
    return await fn();
  } finally {
    process.chdir(prevCwd);
    for (const k of ['NODE_ENV', 'DATABASE_PATH', 'SEED_CATALOGUE', 'AUTH_SECRET']) {
      if (k in prevEnv) process.env[k] = prevEnv[k] as string;
      else delete process.env[k];
    }
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/**
 * One server boot. `ensureDbReady()` memoises per module instance, so the module
 * registry is reset first — that is what makes this a SECOND process and not a
 * no-op repeat of the first.
 */
function boot() {
  jest.resetModules();
  // db.ts memoises the resolved database PATH in module scope; a fresh module
  // registry alone would still point at the previous test's temp directory.
  require('@/lib/db').resetDbLocationCache();
  const { ensureDbReady } = require('@/lib/init');
  ensureDbReady();
  // `default` is the getDb FUNCTION, not an instance.
  return require('@/lib/db').default();
}

/** Every owner-writable value this test cares about, read straight from rows. */
function readAll(db: any) {
  return {
    product: db.prepare(
      `SELECT name, seo_title, seo_description, short_description, why_we_recommend,
              current_price, previous_price, primary_image, image_alt, status, focus_keyword
         FROM products WHERE slug = 'muji-aroma-diffuser'`,
    ).get(),
    category: db.prepare(
      `SELECT name, description, seo_title, seo_description, show_in_nav, sort_order, parent_id,
              banner_focus, owner_edited
         FROM categories WHERE slug = 'beauty'`,
    ).get(),
    settings: db.prepare(`SELECT key, value FROM site_settings WHERE key IN ('site_name','affiliate_disclosure','site_tagline') ORDER BY key`).all(),
    page: db.prepare(`SELECT content, title FROM pages WHERE slug = 'privacy-policy'`).get(),
    section: db.prepare(`SELECT section_key, title, subtitle, content, is_visible FROM homepage_sections ORDER BY section_key`).all(),
    hero: db.prepare(`SELECT id, eyebrow, headline, description, status FROM hero_slides ORDER BY sort_order, id`).all(),
    menu: db.prepare(`SELECT location, items FROM menus ORDER BY location`).all(),
    article: db.prepare(`SELECT title, content, excerpt, seo_title FROM articles ORDER BY slug LIMIT 1`).get(),
    brand: db.prepare(`SELECT name, description, website_url FROM brands ORDER BY slug LIMIT 1`).get(),
    collection: db.prepare(`SELECT name, description FROM collections ORDER BY slug LIMIT 1`).get(),
    counts: db.prepare(`SELECT
        (SELECT COUNT(*) FROM products) AS products,
        (SELECT COUNT(*) FROM categories) AS categories,
        (SELECT COUNT(*) FROM homepage_sections) AS sections,
        (SELECT COUNT(*) FROM hero_slides) AS heroes,
        (SELECT COUNT(*) FROM site_settings) AS settings,
        (SELECT COUNT(*) FROM pages) AS pages,
        (SELECT COUNT(*) FROM articles) AS articles`).get(),
  };
}

/** What the owner does in /admin, expressed as the writes his panel performs. */
function ownerEdits(db: any) {
  db.prepare(`UPDATE products SET
      name = 'Owner name', seo_title = 'Owner title', seo_description = 'Owner description',
      short_description = 'Owner short', why_we_recommend = 'Owner reason',
      current_price = 42.5, previous_price = 55, primary_image = '/images/owner.jpg',
      image_alt = 'Owner alt', status = 'draft', focus_keyword = 'owner keyword'
    WHERE slug = 'muji-aroma-diffuser'`).run();
  // `owner_edited = 1` is what the categories PUT route writes when a save moves
  // name/slug/parent/order (proved separately below through the real handler).
  db.prepare(`UPDATE categories SET
      name = 'Owner Category', description = 'Owner category copy', seo_title = 'Owner cat title',
      seo_description = 'Owner cat description', show_in_nav = 0, sort_order = 999,
      banner_focus = 'right', owner_edited = 1
    WHERE slug = 'beauty'`).run();
  db.prepare(`UPDATE site_settings SET value = 'Owner Site Name' WHERE key = 'site_name'`).run();
  db.prepare(`UPDATE site_settings SET value = 'Owner disclosure text' WHERE key = 'affiliate_disclosure'`).run();
  db.prepare(`UPDATE pages SET content = '<p>Owner-written policy copy.</p>', title = 'Owner Policy Title' WHERE slug = 'privacy-policy'`).run();
  db.prepare(`UPDATE homepage_sections SET title = 'Owner section title', subtitle = 'Owner subtitle',
                content = 'Owner section body', is_visible = 0
              WHERE section_key = (SELECT section_key FROM homepage_sections ORDER BY sort_order LIMIT 1)`).run();
  db.prepare(`UPDATE hero_slides SET eyebrow = 'Owner eyebrow', headline = 'Owner headline',
                description = 'Owner hero body', status = 'draft'
              WHERE id = (SELECT id FROM hero_slides ORDER BY sort_order LIMIT 1)`).run();
  db.prepare(`UPDATE menus SET items = '[{"label":"Owner nav","href":"/owner"}]'
              WHERE location = (SELECT location FROM menus ORDER BY location LIMIT 1)`).run();
  db.prepare(`UPDATE articles SET title = 'Owner article title', content = 'Owner article body',
                excerpt = 'Owner excerpt', seo_title = 'Owner article seo'
              WHERE id = (SELECT id FROM articles ORDER BY slug LIMIT 1)`).run();
  db.prepare(`UPDATE brands SET name = 'Owner Brand', description = 'Owner brand copy',
                website_url = 'https://owner.example' WHERE id = (SELECT id FROM brands ORDER BY slug LIMIT 1)`).run();
  db.prepare(`UPDATE collections SET name = 'Owner Collection', description = 'Owner collection copy'
              WHERE id = (SELECT id FROM collections ORDER BY slug LIMIT 1)`).run();
  // And one delete: a panel delete must survive the boot too.
  db.prepare(`DELETE FROM homepage_sections WHERE section_key = (SELECT section_key FROM homepage_sections ORDER BY sort_order DESC LIMIT 1)`).run();
}

describe('owner edits survive every boot', () => {
  it('a second boot changes nothing the owner wrote', () => {
    withTempDb(() => {
      const first = boot();
      // A fresh install must actually have content, or this proves nothing.
      const seeded = readAll(first);
      expect(seeded.counts.products).toBeGreaterThan(0);
      expect(seeded.counts.sections).toBeGreaterThan(1);
      expect(seeded.page.content).toContain('Privacy Policy');

      ownerEdits(first);
      const before = readAll(first);

      const second = boot(); // <- the restart / redeploy
      const after = readAll(second);

      // Whole snapshot, field for field. A diff names the exact column that moved.
      expect(after).toEqual(before);
      // Spelled out for the three that used to regress historically.
      expect(after.product.seo_title).toBe('Owner title');
      expect(after.category.description).toBe('Owner category copy');
      expect(after.page.content).toBe('<p>Owner-written policy copy.</p>');
      expect(after.settings.find((s: any) => s.key === 'site_name').value).toBe('Owner Site Name');
      expect(after.counts.sections).toBe(before.counts.sections); // the delete held
    });
  });

  it('a third boot is still a no-op — the rule is idempotent, not one-shot', () => {
    withTempDb(() => {
      const first = boot();
      ownerEdits(first);
      const before = readAll(first);
      boot();
      const third = boot();
      expect(readAll(third)).toEqual(before);
    });
  });

  it('even the explicit re-seed override cannot overwrite owner content', () => {
    // SEED_CATALOGUE=1 is the operator escape hatch that asks for a load on a
    // populated database. It may ADD missing rows; it must never replace a value
    // the owner chose. INSERT OR IGNORE is what makes that true.
    withTempDb(() => {
      const first = boot();
      ownerEdits(first);
      const before = readAll(first);

      process.env.SEED_CATALOGUE = '1';
      const forced = boot();
      expect(readAll(forced)).toEqual(before);
    });
  });

  it('a database that already exists is never repopulated behind the owner', () => {
    // Owner brief §8: a wiped or empty products table inside an EXISTING
    // database is a human decision, never an invitation to re-import the build's
    // catalogue. Emptying the catalogue must stay empty across a boot.
    withTempDb(() => {
      const first = boot();
      first.prepare('DELETE FROM products').run();
      first.prepare('DELETE FROM collection_products').run();

      const second = boot();
      expect((second.prepare('SELECT COUNT(*) AS n FROM products').get() as any).n).toBe(0);
    });
  });

  it('the panel\'s own save marks the row, and the next boot honours the rename', async () => {
    // The raw-SQL tests above prove the boot respects `owner_edited`. This proves
    // the flag is actually SET by the code path the owner uses, through the real
    // PUT handler — otherwise the guarantee would hold only for a field no
    // surface ever writes.
    await withTempDbAsync(async () => {
      process.env.AUTH_SECRET = 'test-secret-value-0123456789abcdef';
      const db = boot();
      const before = db.prepare("SELECT id, name, sort_order FROM categories WHERE slug = 'beauty'").get() as any;
      expect(before).toBeTruthy();
      expect(before.name).not.toBe('Owner Rename');

      const authMod: any = require('@/lib/auth');
      const original = authMod.getAuthUser;
      authMod.getAuthUser = async () => ({ id: 'owner', role_id: 'r', permissions: { all: true } });
      try {
        const { PUT } = require('@/app/api/categories/[id]/route');
        const { NextRequest } = require('next/server');
        const res = await PUT(
          new NextRequest(`http://localhost/api/categories/${before.id}`, {
            method: 'PUT',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ name: 'Owner Rename', slug: 'beauty', sort_order: 777 }),
          }),
          { params: Promise.resolve({ id: before.id }) },
        );
        expect(res.status).toBe(200);
      } finally {
        authMod.getAuthUser = original;
      }

      const marked = db.prepare("SELECT owner_edited FROM categories WHERE slug = 'beauty'").get() as any;
      expect(marked.owner_edited).toBe(1);

      // Restart. The taxonomy pass must leave the owner's label and order alone.
      const next = boot();
      const after = next.prepare("SELECT name, sort_order, owner_edited FROM categories WHERE slug = 'beauty'").get() as any;
      expect(after.name).toBe('Owner Rename');
      expect(after.sort_order).toBe(777);
      expect(after.owner_edited).toBe(1);
    });
  });

  it('a category the owner never touched still gets the plan label (defaults still apply)', () => {
    // The mirror: locking must not freeze the taxonomy. Adoption of an unowned
    // row still renames it to the master-plan label.
    withTempDb(() => {
      const db = boot();
      db.prepare("UPDATE categories SET name = 'Legacy Label', owner_edited = 0 WHERE slug = 'beauty'").run();
      const next = boot();
      const after = next.prepare("SELECT name FROM categories WHERE slug = 'beauty'").get() as any;
      expect(after.name).not.toBe('Legacy Label');
    });
  });

  it('a brand-new install is still seeded — permanence must not mean an empty site', () => {
    // The mirror of the previous test: the guard has to distinguish "owner
    // emptied it" from "nothing was ever here". Only the second may seed.
    withTempDb(() => {
      const first = boot();
      expect((first.prepare('SELECT COUNT(*) AS n FROM products').get() as any).n).toBeGreaterThan(0);
    });
  });
});
