/**
 * Admin-import guard (owner decision #1, 2026-09-20).
 *
 * The trap this closes: /admin/products/import was a 200 page, linked from the
 * Products list header, whose every submit 400'd (`{ products: rows }` posted at a
 * handler requiring `{ csv }`). It survived a fix cycle precisely because nothing
 * asserted route-count or payload contract. Static shape-checking of arbitrary
 * handlers is not decidable in general, so this guard enforces the class that
 * actually failed:
 *   1. exactly ONE import route exists under src/app/admin;
 *   2. that page posts to /api/admin/products/import (namespace rule, decision #2);
 *   3. its payload key is `csv`, which the handler contract requires (400 otherwise);
 *   4. no admin page posts the dead `{ products: ... }` import shape anywhere.
 */
import fs from 'fs';
import path from 'path';

const PROJECT = path.resolve(__dirname, '../../..');

function walk(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

describe('admin-import guard', () => {
  test('exactly one admin import route exists', () => {
    const pages = walk(path.join(PROJECT, 'src/app/admin')).filter(f => f.endsWith('page.tsx'));
    const importPages = pages.filter(f => /import/i.test(f.replace(/\\/g, '/')));
    expect(importPages.map(f => f.replace(/\\/g, '/'))).toEqual([
      expect.stringContaining('src/app/admin/import/page.tsx'),
    ]);
  });

  test('the admin import page posts { csv } to /api/admin/products/import, matching the handler contract', () => {
    const page = fs
      .readFileSync(path.join(PROJECT, 'src/app/admin/import/page.tsx'), 'utf8')
      .replace(/\\/g, '/');
    // Namespace rule (owner decision #2): admin write surfaces call /api/admin/* only.
    // P2: the write goes through the writeAdmin choke point (throws on !ok),
    // so the page contains no raw adminFetch-with-method call.
    expect(page).toMatch(/writeAdmin\(\s*'\/api\/admin\/products\/import'/);
    expect(page).not.toMatch(/adminFetch\([^)]*method/);
    expect(page).toMatch(/JSON\.stringify\(\{\s*csv\s*\}\)/);

    // Handler contract: the route 400s unless body.csv is a non-empty string.
    const handler = fs
      .readFileSync(path.join(PROJECT, 'src/app/api/products/import/route.ts'), 'utf8')
      .replace(/\\/g, '/');
    expect(handler).toMatch(/body\?\.csv/);
    expect(handler).toMatch(/csv is required/);
  });

  test('no admin page posts the dead { products: ... } import payload anywhere', () => {
    const pages = walk(path.join(PROJECT, 'src/app/admin')).filter(f => f.endsWith('.tsx'));
    const offenders: string[] = [];
    for (const f of pages) {
      const src = fs.readFileSync(f, 'utf8');
      if (/JSON\.stringify\(\{\s*products\b/.test(src)) offenders.push(f.replace(/\\/g, '/'));
    }
    expect(offenders).toEqual([]);
  });
});
