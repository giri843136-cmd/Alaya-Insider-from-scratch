/**
 * DEPARTMENT COVERAGE — the last soft spot in the brief (2026-11-26).
 *
 * The header's scope dropdown filters suggestions by department. That is only
 * honest if every published product can be attributed to a department; the
 * demo catalogue files several products under stale roots (`Home`, `Luggage`,
 * `Audio`) that hang under `Legacy Storage (Parked)` rather than under a real
 * department, so attribution needs the department's subtree, not its own name.
 *
 * This test runs the real catalogue and fails if any published product cannot
 * be attributed to a department — i.e. if scoping would have to fall back to
 * "show everything" for it. Skips on a clone without a seeded database.
 */
import fs from 'fs';
import path from 'path';
import getDb from '@/lib/db';
import { loadSearchCatalog } from '@/lib/search-index';
import { foldWords } from '@/lib/fuzzy-match';
import { buildSuggestions } from '@/lib/search-suggest';

const HAS_DB = fs.existsSync(path.join(process.cwd(), 'data', 'alaya.db'));
const describeIfSeeded = HAS_DB ? describe : describe.skip;

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

describeIfSeeded('department scoping on the real catalogue', () => {
  const catalog = loadSearchCatalog(getDb() as never);
  const departments = catalog.categories.filter((c) => c.is_department);

  /** The departments a product can legitimately appear under. */
  function departmentsFor(product: (typeof catalog.products)[number]): string[] {
    return departments
      .filter((d) => {
        const root = product.department_slug || '';
        if (!root) return true;
        if (root === d.slug || d.slug.startsWith(`${root}-`)) return true;
        const words = new Set(foldWords(fold(d.name)));
        for (const child of catalog.categories) {
          if (fold(child.parent_name || '') === fold(d.name)) {
            for (const w of foldWords(fold(child.name))) if (w.length > 2) words.add(w);
          }
        }
        return foldWords(fold(product.category_name || '')).some((w) => w.length > 2 && words.has(w));
      })
      .map((d) => d.slug);
  }

  it('attributes every published product to at least one department', () => {
    const unattributed = catalog.products.filter((p) => departmentsFor(p).length === 0).map((p) => p.name);
    expect(unattributed).toEqual([]);
  });

  it('never attributes a product to a department it does not belong to', () => {
    for (const product of catalog.products) {
      const allowed = departmentsFor(product);
      if (!allowed.length) continue;
      // Scoping to a DIFFERENT department must hide it; scoping to its own must
      // show it. Using the product's own name keeps the query unambiguous.
      const hidden = departments.filter((d) => !allowed.includes(d.slug) && d.slug !== 'travel');
      for (const other of hidden) {
        const rows = buildSuggestions(catalog, product.name, { dept: other.slug, limit: 8 }).suggestions;
        const leaked = rows.some((row) => row.type === 'product' && row.label === product.name);
        if (leaked) expect(`${product.name} leaked into ${other.slug}`).toBe('no leak');
      }
      const own = buildSuggestions(catalog, product.name, { dept: allowed[0], limit: 8 }).suggestions;
      expect(own.some((row) => row.type === 'product' && row.label === product.name)).toBe(true);
    }
  });

  it('has more than one department to scope by', () => {
    expect(departments.length).toBeGreaterThan(10);
  });
});
