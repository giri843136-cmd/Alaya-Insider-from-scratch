/**
 * PURGE-GATE UNIT (owner ruling 2026-09-26, supersedes the DELETION-SEMANTICS
 * backup gate): "manual purge allowed with an informed unrecoverable
 * warning, no snapshot required."
 *
 * THE CHANGE: the manual purge path (admin UI + direct API) no longer
 * requires a fresh SNAPSHOT_DIR snapshot. The warning it replaces is the
 * irreversible action itself: the owner must send the acknowledgement flag
 * acknowledging_unrecoverable (the exact dialog text, machine-checked), and
 * the typed-name + explicit-ids refusals are UNCHANGED. The gate error is
 * 409, gate 'ack-missing', rendered as readable dialog text — not a toast.
 *
 * SCOPE: the RECYCLE-BIN EXPIRY SWEEP is not a human act — it retains the
 * snapshot gate (a refusal retries the next day). Nothing was purged on
 * prod by this unit; no production row is touched.
 */
import Database from 'better-sqlite3';
import os from 'os';

const tmpDbPath = os.tmpdir() + `/alaya-purge-ack-${Date.now()}.db`;
process.env.AUTH_SECRET = 'test-secret-value-0123456789abcdef';
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';
process.env.PURGE_MEDIA_ROOT = os.tmpdir() + `/alaya-purge-ack-media-${Date.now()}`;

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

const ACK = 'acknowledging_unrecoverable';

describe('PURGE-GATE: informed unrecoverable warning replaces the snapshot precondition', () => {
  let adminToken = '';
  let seedFixtures: () => void;

  beforeAll(async () => {
    const { initializeDatabase, seedRoles, seedAdmin, seedHomepageSections } = await import('@/lib/schema');
    initializeDatabase();
    seedRoles();
    seedAdmin();
    seedHomepageSections();
    const { getDb } = await import('@/lib/db');
    const db = getDb(); // module singleton — stays OPEN for the route handlers
    db.prepare("INSERT INTO brands (id, name, slug, description) VALUES ('b-ack','Ack Brand','ack-brand','b')").run();
    db.prepare("INSERT INTO categories (id, name, slug, parent_id, sort_order) VALUES ('c-ack','Ack Cat','ack-cat',NULL,1)").run();
    db.prepare(`INSERT INTO products (id, name, slug, brand_id, category_id, status, current_price, short_description, created_at)
      VALUES ('p-ack','Ack Product','ack-product','b-ack','c-ack','published',10,'row', datetime('now'))`).run();
    db.prepare(`INSERT INTO articles (id, title, slug, status, category_id, content, excerpt, reading_time, published_at)
      VALUES ('a-ack','Ack Reference Article','ack-reference-article','published', NULL,
      '<p>See [product:ack-product] and [product:ack-product-two].</p>','excerpt',3, datetime('now'))`).run();
    db.prepare(`INSERT INTO products (id, name, slug, brand_id, category_id, status, current_price, short_description, created_at)
      VALUES ('p-ack3','Ack Product Three','ack-product-three','b-ack','c-ack','published',10,'row', datetime('now'))`).run();
    db.prepare(`INSERT INTO products (id, name, slug, brand_id, category_id, status, current_price, short_description, created_at)
      VALUES ('p-ack2','Ack Product Two','ack-product-two','b-ack','c-ack','published',10,'row', datetime('now'))`).run();
    const { getAuthUser } = await import('@/lib/auth');
    const jwt = require('jsonwebtoken');
    // The sign-out-everywhere check invalidates tokens issued at or before
    // the user's updated_at — a token minted in the SAME SECOND as the seed
    // is boundary-ambiguous. Backdate the seed user deterministically:
    new Database(tmpDbPath).prepare("UPDATE users SET updated_at = datetime('now', '-1 hour')").run();
    const users = new Database(tmpDbPath).prepare('SELECT id FROM users LIMIT 1').all() as any[];
    adminToken = jwt.sign({ id: users[0].id }, process.env.AUTH_SECRET!, { expiresIn: '1h' });
    void getAuthUser;
    seedFixtures = () => {};
  });

  const call = async (body: any) => {
    const { POST } = await import('@/app/api/admin/products/purge/route');
    holder.auth = `Bearer ${adminToken}`;
    const req = new Request('http://localhost/api/admin/products/purge', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    } as RequestInit);
    const res = await (POST as any)(req);
    return { status: res.status, json: await res.json() };
  };

  it('RED: a purge WITHOUT the ack flag is refused 409 gate ack-missing — even with no snapshot anywhere', async () => {
    const { status, json } = await call({ ids: ['p-ack'] });
    expect(status).toBe(409);
    expect(json.gate).toBe('ack-missing');
    expect(json.error).toMatch(/unrecoverable/);
    expect(json.error).toMatch(/acknowledging_unrecoverable/);
  });

  it('RED: the OLD 503 snapshot gate is retired for the manual path — no snapshot exists, ack present, purge succeeds', async () => {
    const { status, json } = await call({ ids: ['p-ack3'], acknowledging_unrecoverable: true });
    expect(status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.purged).toEqual(['p-ack3']);
    expect(json.tombstones['p-ack3'].slug).toBe('ack-product-three');
    // Click history aggregated into the tombstone, row gone:
    const db = new Database(tmpDbPath, { readonly: true });
    expect((db.prepare("SELECT COUNT(*) n FROM products WHERE id='p-ack3'").get() as any).n).toBe(0);
    db.close();
  });

  it('RED: the admin dialog carries the informed-unrecoverable text and the page sources no SNAPSHOT_DIR copy', () => {
    const fs = require('fs');
    const src = fs.readFileSync(require('path').resolve(__dirname, '../../../src/app/admin/products/page.tsx'), 'utf8');
    const missing: string[] = [];
    if (!src.includes('unrecoverable')) missing.push('unrecoverable warning text');
    if (!src.includes('acknowledging_unrecoverable')) missing.push('the ack flag on the POST body');
    if (/SNAPSHOT_DIR/.test(src)) missing.push('STALE SNAPSHOT_DIR copy (the gate is retired — the dialog must not tell the owner to set it)');
    expect(
      missing.length === 0 ? '' :
      `PURGE DIALOG NOT UPDATED: ${missing.join(', ')} — the informed-unrecoverable warning must be the dialog text and the POST must carry the ack flag.`,
    ).toBe('');
  });

  it('REFUSAL STATES INTACT: all-form, wrong-id, and article-conflict refusals still fire before any deletion', async () => {
    // all-form refused at the door:
    const all = await call({ ids: ['*'], acknowledging_unrecoverable: true });
    expect(all.status).toBe(400);
    // unknown id refused whole:
    const unknown = await call({ ids: ['p-never-existed'], acknowledging_unrecoverable: true });
    expect(unknown.status).toBe(404);
    // article conflict refused until the owner decides per article:
    const conflict = await call({ ids: ['p-ack2'], acknowledging_unrecoverable: true });
    expect(conflict.status).toBe(409);
    expect(Array.isArray(conflict.json.articles)).toBe(true);
    // and with the decision supplied, it proceeds (no snapshot anywhere):
    const decided = await call({ ids: ['p-ack2'], acknowledging_unrecoverable: true, articleChoice: { 'ack-reference-article': 'unpublish' } });
    expect(decided.status).toBe(200);
    const db = new Database(tmpDbPath, { readonly: true });
    expect((db.prepare("SELECT status FROM articles WHERE slug='ack-reference-article'").get() as any).status).toBe('draft');
    expect((db.prepare("SELECT COUNT(*) n FROM products WHERE id='p-ack2'").get() as any).n).toBe(0);
    db.close();
  });

  it('EXPIRY SWEEP: the automated recycle-bin purge RETAINS its snapshot gate — a refusal retries, nothing purges', async () => {
    // No snapshot exists in this environment; the sweep must purge NOTHING
    // (it is not a human act and cannot carry the owner's acknowledgement).
    const { maybePurgeExpiredRecycleBin } = await import('@/lib/product-purge');
    const { getDb } = await import('@/lib/db');
    const db = getDb();
    db.prepare(`INSERT INTO products (id, name, slug, brand_id, category_id, status, current_price, short_description, created_at, deleted_at)
      VALUES ('p-old','Old Bin Row','old-bin-row','b-ack','c-ack','published',10,'row', datetime('now', '-200 days'), datetime('now', '-95 days'))`).run();
    const r = await maybePurgeExpiredRecycleBin(db as any, { env: process.env, appRoot: process.cwd() });
    expect((db.prepare("SELECT COUNT(*) n FROM products WHERE id='p-old'").get() as any).n).toBe(1); // retained
    void r;
  });
});
