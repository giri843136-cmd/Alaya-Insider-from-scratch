import fs from 'node:fs';
import path from 'node:path';

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

function methodSource(source: string, method: string): string {
  const start = source.indexOf(`export async function ${method}(`);
  if (start < 0) return '';
  const remainder = source.slice(start);
  const nextMethod = remainder.slice(1).search(/\nexport async function (GET|POST|PUT|PATCH|DELETE)\(/);
  return nextMethod < 0 ? remainder : remainder.slice(0, nextMethod + 1);
}

describe('API role boundaries are enforced in route handlers', () => {
  it.each([
    ['src/app/api/settings/route.ts', 'GET', 'user.permissions.settings'],
    ['src/app/api/settings/route.ts', 'PUT', 'user.permissions.settings'],
    ['src/app/api/homepage/route.ts', 'PUT', 'user.permissions.content'],
    ['src/app/api/hero-slides/route.ts', 'POST', 'user.permissions.content'],
    ['src/app/api/hero-slides/route.ts', 'PUT', 'user.permissions.content'],
    ['src/app/api/hero-slides/route.ts', 'DELETE', 'user.permissions.content'],
    ['src/app/api/categories/route.ts', 'POST', 'user.permissions.products'],
    ['src/app/api/brands/route.ts', 'POST', 'user.permissions.products'],
    ['src/app/api/collections/route.ts', 'POST', 'user.permissions.collections'],
    ['src/app/api/articles/route.ts', 'POST', 'user.permissions.articles'],
    ['src/app/api/comparisons/route.ts', 'POST', 'user.permissions.collections'],
    ['src/app/api/affiliate-links/route.ts', 'GET', 'user.permissions.products'],
    ['src/app/api/affiliate-links/route.ts', 'POST', 'user.permissions.products'],
    ['src/app/api/upload/route.ts', 'POST', 'user.permissions.articles'],
    ['src/app/api/admin/products/route.ts', 'POST', 'user.permissions.products'],
    ['src/app/api/admin/products/route.ts', 'GET', 'user.permissions.products_content'],
    ['src/app/api/admin/products/[id]/route.ts', 'GET', 'user.permissions.products_content'],
    ['src/app/api/admin/products/[id]/route.ts', 'PUT', 'user.permissions.products_content'],
    ['src/app/api/admin/products/[id]/route.ts', 'DELETE', 'user.permissions.products'],
    ['src/app/api/products/apply-amazon-fixes/route.ts', 'POST', 'user.permissions.products'],
    ['src/app/api/admin/import-budget/route.ts', 'GET', 'user.permissions.products'],
    ['src/app/api/admin/import-budget/route.ts', 'POST', 'user.permissions.products'],
    ['src/app/api/admin/import-budget/route.ts', 'DELETE', 'user.permissions.products'],
    ['src/app/api/activity/route.ts', 'GET', 'user.permissions.analytics'],
    ['src/app/api/admin/menus/route.ts', 'GET', 'user.permissions.settings'],
    ['src/app/api/admin/menus/route.ts', 'PUT', 'user.permissions.settings'],
    ['src/app/api/admin/chrome/departments/route.ts', 'GET', 'user.permissions.settings'],
    ['src/app/api/admin/chrome/departments/route.ts', 'PUT', 'user.permissions.settings'],
    ['src/app/api/pages/[slug]/route.ts', 'PUT', 'user.permissions.articles'],
    ['src/app/api/creators/cache/route.ts', 'POST', 'user.permissions.products'],
    ['src/app/api/creators/logs/route.ts', 'GET', 'user.permissions.settings'],
    ['src/app/api/admin/brands/route.ts', 'GET', 'user.permissions.products'],
    ['src/app/api/brands/[id]/route.ts', 'GET', 'user.permissions.products'],
    ['src/app/api/brands/[id]/route.ts', 'PUT', 'user.permissions.products'],
    ['src/app/api/brands/[id]/route.ts', 'DELETE', 'user.permissions.products'],
    ['src/app/api/categories/[id]/route.ts', 'GET', 'user.permissions.products'],
    ['src/app/api/categories/[id]/route.ts', 'PUT', 'user.permissions.products'],
    ['src/app/api/categories/[id]/route.ts', 'DELETE', 'user.permissions.products'],
    ['src/app/api/collections/[id]/route.ts', 'PUT', 'user.permissions.collections'],
    ['src/app/api/collections/[id]/route.ts', 'DELETE', 'user.permissions.collections'],
    ['src/app/api/articles/[id]/route.ts', 'GET', 'user.permissions.articles'],
    ['src/app/api/articles/[id]/route.ts', 'PUT', 'user.permissions.articles'],
    ['src/app/api/articles/[id]/route.ts', 'DELETE', 'user.permissions.articles'],
    ['src/app/api/comparisons/[id]/route.ts', 'GET', 'user.permissions.collections'],
    ['src/app/api/comparisons/[id]/route.ts', 'PUT', 'user.permissions.collections'],
    ['src/app/api/comparisons/[id]/route.ts', 'DELETE', 'user.permissions.collections'],
    ['src/app/api/hero-slides/[id]/route.ts', 'GET', 'user.permissions.content'],
    ['src/app/api/hero-slides/[id]/route.ts', 'PUT', 'user.permissions.content'],
    ['src/app/api/hero-slides/[id]/route.ts', 'DELETE', 'user.permissions.content'],
    ['src/app/api/admin/products/[id]/restore/route.ts', 'POST', 'user.permissions.products'],
    ['src/app/api/admin/products/bulk-restore/route.ts', 'POST', 'user.permissions.products'],
  ])('%s %s checks its relevant role permission', (file, method, permission) => {
    const block = methodSource(read(file), method);
    expect(block).toContain(permission);
    expect(block).toContain('user.permissions.all');
  });



  it('limits catalogue seed snapshots to product readers and full-admin writers', () => {
    const source = read('src/app/api/admin/catalogue/snapshot/route.ts');
    const getBlock = methodSource(source, 'GET');
    const postBlock = methodSource(source, 'POST');
    expect(getBlock).toContain('user.permissions.all || user.permissions.products');
    expect(postBlock).toContain('user.permissions.all');
    expect(postBlock).not.toContain('user.permissions.products)');
  });

  it('validates legal page edits and limits writes to known public legal slugs', () => {
    const source = read('src/app/api/pages/[slug]/route.ts');
    expect(source).toContain('EDITABLE_PAGE_SLUGS');
    expect(source).toContain('if (!EDITABLE_PAGE_SLUGS.has(slug))');
    expect(source).toContain('content.length > 1_000_000');
    expect(source).toContain('title.length > 200');
    expect(source).toContain('seoTitle.length > 300 || seoDescription.length > 500');
  });

  it('returns private product detail only to catalogue/content roles', () => {
    const source = read('src/app/api/products/[id]/route.ts');
    expect(source).toContain('const canReadAdminProduct = !!user && (');
    expect(source).toContain('user.permissions.all || user.permissions.products || user.permissions.products_content');
    expect(source).toContain('if (canReadAdminProduct)');
  });

  it('prevents non-super-admin roles from provisioning a super-admin account', () => {
    const source = read('src/app/api/users/route.ts');
    expect(source).toContain("if (roleName === 'super_admin' && authUser.role_name !== 'super_admin')");
    expect(source).toContain('Only an existing super admin can create another super admin.');
    expect(source.indexOf("if (roleName === 'super_admin'")).toBeLessThan(source.indexOf("INSERT INTO users"));
  });

  it('requires full-admin for permanent purge and snapshot operations', () => {
    for (const [file, method] of [
      ['src/app/api/admin/products/purge/route.ts', 'POST'],
      ['src/app/api/admin/products/purge/route.ts', 'GET'],
      ['src/app/api/admin/snapshots/route.ts', 'GET'],
      ['src/app/api/admin/snapshots/route.ts', 'POST'],
    ]) {
      const block = methodSource(read(file), method);
      expect(block).toContain('!user.permissions.all');
    }
  });

  it('restricts Amazon settings and OneLink to settings-capable administrators', () => {
    for (const [file, method] of [
      ['src/app/api/creators/onelink/route.ts', 'GET'],
      ['src/app/api/creators/onelink/route.ts', 'PUT'],
      ['src/app/api/creators/settings/route.ts', 'GET'],
      ['src/app/api/creators/settings/route.ts', 'PUT'],
      ['src/app/api/creators/test/route.ts', 'POST'],
    ]) {
      expect(methodSource(read(file), method)).toContain('user.permissions.settings');
    }
  });

  it('limits cron-triggered work to a cron secret or the matching administrator permission', () => {
    const prices = read('src/app/api/cron/amazon-prices/route.ts');
    const geolite = read('src/app/api/cron/geolite2/route.ts');
    // Unified helper (src/lib/cron-auth.ts) — permission is passed per route.
    expect(prices).toContain("isCronAuthorized(req, 'products')");
    expect(geolite).toContain('isCronAuthorized(req)');
    const helper = read('src/lib/cron-auth.ts');
    expect(helper).toContain('user.permissions.all || user.permissions[permission]');
    expect(helper).toContain('verifyCronSecret(req.headers)');
  });


  it('does not return private product fields to unrelated authenticated roles', () => {
    const source = read('src/app/api/products/[id]/route.ts');
    expect(source).toContain('const canReadAdminProduct = !!user && (');
    expect(source).toContain('user.permissions.all || user.permissions.products || user.permissions.products_content');
    expect(source).toContain('if (canReadAdminProduct)');
  });

  it('content-only product editors cannot change commercial or structural fields', () => {
    const source = read('src/app/api/admin/products/[id]/route.ts');
    expect(source).toContain('const canManageProduct = user.permissions.all || user.permissions.products;');
    expect(source).toContain('if (!canManageProduct && user.permissions.products_content)');
    expect(source).toContain('if (!contentFields.has(key)) data[key] = existing[key];');
    expect(source).toContain('data.status = existing.status;');
    for (const field of ['current_price', 'affiliate_url', 'category_id', 'brand_id', 'status']) {
      expect(source).toContain(`${field}:`);
    }
  });
});
