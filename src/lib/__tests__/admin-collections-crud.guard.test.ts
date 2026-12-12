/**
 * COLLECTIONS CAN BE MADE IN THE PANEL (owner, 2026-11-30).
 *
 * "i cant able to add collections, in admin pannel." The screen had a table and
 * nothing else: the endpoints existed at /api/collections, but there was no
 * admin-namespaced [id] route to reach them and no form to call them, so the
 * only way to create a collection was a database client.
 *
 * These assertions pin the four things that failure was made of:
 *   1. an admin-namespaced [id] twin exists for GET/PUT/DELETE,
 *   2. the admin list shows switched-off collections (a panel that hides what it
 *      hid cannot switch it back on), behind the same session gate,
 *   3. the screen carries a create form, a product picker and a delete,
 *   4. a duplicate slug answers 409 with a sentence, not a 500.
 */
import fs from 'fs';
import path from 'path';

const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');
const code = (rel: string) =>
  read(rel)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');

describe('admin collections — the plumbing', () => {
  test('an admin-namespaced [id] twin exists and exports all three verbs', () => {
    const twin = read('src/app/api/admin/collections/[id]/route.ts');
    for (const verb of ['GET', 'PUT', 'DELETE']) {
      expect(twin).toMatch(new RegExp(`export \\{ ${verb} \\}`));
    }
    // re-exported from the canonical implementation, never a second copy
    expect(twin).toContain("from '../../../collections/[id]/route'");
  });

  test('the admin list is gated and does NOT hide switched-off collections', () => {
    const list = code('src/app/api/admin/collections/route.ts');
    expect(list).toContain('getAuthUser');
    expect(list).toContain('Unauthorized');
    expect(list).not.toContain('is_active = 1');
    // …while the public list keeps its live-only rule
    expect(code('src/app/api/collections/route.ts')).toContain('WHERE c.is_active = 1');
  });

  test('the admin list carries members, so Edit can reopen a collection', () => {
    const list = code('src/app/api/admin/collections/route.ts');
    expect(list).toContain('collection_products');
    expect(list).toContain('products: memberStmt.all(c.id)');
  });

  test('a duplicate slug is a 409 with a sentence, not a 500', () => {
    for (const file of ['src/app/api/collections/route.ts', 'src/app/api/collections/[id]/route.ts']) {
      const source = code(file);
      expect(source).toContain("includes('UNIQUE')");
      expect(source).toContain('status: 409');
      expect(source).toContain('already used by another collection');
    }
  });

  test('create honours the live switch instead of always publishing', () => {
    expect(code('src/app/api/collections/route.ts')).toContain("data.is_active === false ? 0 : 1");
  });
});

describe('admin collections — the screen', () => {
  const page = code('src/app/admin/collections/page.tsx');

  test('it writes only through the admin namespace', () => {
    expect(page).toContain('/api/admin/collections');
    expect(page).not.toMatch(/['"`]\/api\/collections/);
  });

  test('it can create, edit, reorder, remove products and delete', () => {
    expect(page).toContain('New collection');
    expect(page).toContain('method: draft.id ? \'PUT\' : \'POST\'');
    expect(page).toContain('product_ids: members.map((m) => m.product_id)');
    expect(page).toContain('move(i, -1)');
    expect(page).toContain('method: \'DELETE\'');
  });

  test('the product picker reads the admin catalogue, not the public API', () => {
    expect(page).toContain('/api/admin/products?search=');
    expect(page).toContain('addMember');
  });

  test('a collection with no name is refused before it is sent', () => {
    expect(page).toContain('A collection needs a name.');
  });
});
