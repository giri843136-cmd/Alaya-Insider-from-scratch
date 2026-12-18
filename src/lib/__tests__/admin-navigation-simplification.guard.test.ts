import fs from 'fs';
import path from 'path';

describe('owner-facing admin navigation', () => {
  const shell = fs.readFileSync(path.join(process.cwd(), 'src/components/admin/AdminShell.tsx'), 'utf8');

  it('groups detailed tools under the eight core business areas and keeps overview prominent', () => {
    expect(shell).toContain("const navGroups = [");
    for (const label of [
      'Products', 'Categories & Collections', 'Affiliate Links', 'Media Library',
      'Content & SEO', 'Analytics', 'Automations', 'Settings',
    ]) expect(shell).toContain(`label: '${label}'`);
    expect(shell).toContain('Overview');
    expect(shell).toContain('<details');
    expect(shell).toContain('<summary');
  });

  it('keeps each existing operational page reachable from a grouped navigation link', () => {
    for (const route of [
      '/admin/products', '/admin/import', '/admin/categories', '/admin/brands',
      '/admin/collections', '/admin/affiliate-links', '/admin/amazon',
      '/admin/marketplace-sync', '/admin/media', '/admin/art', '/admin/articles',
      '/admin/comparisons', '/admin/homepage', '/admin/hero', '/admin/chrome',
      '/admin/analytics', '/admin/revenue', '/admin/messages', '/admin/newsletter',
      '/admin/discovery', '/admin/system-health', '/admin/activity',
      '/admin/settings', '/admin/users',
    ]) expect(shell).toContain(`href: '${route}'`);
  });
});
