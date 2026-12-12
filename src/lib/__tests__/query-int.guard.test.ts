/**
 * A BAD QUERY STRING MUST NOT LOOK LIKE AN EMPTY SITE (audit 2026-12-09).
 *
 * Three public list routes parsed `?limit=`/`?page=` with bare `parseInt`, so:
 *
 *   ?limit=abc  → NaN → `LIMIT NaN` → SQLite returns ONE row.
 *   ?limit=-5   → `LIMIT -5` → SQLite treats it as NO LIMIT.
 *   ?page=abc   → `OFFSET NaN` → also one row, at an arbitrary offset.
 *
 * A caller with a typo therefore saw an empty (or one-item) catalogue and had no
 * way to tell that from a real one. These tests drive the routers' guard, not a
 * copy of it: the clamp and the routes must agree.
 */
import { clampInt } from '../query-int';

describe('clampInt', () => {
  it('falls back for anything that is not a number', () => {
    for (const bad of ['abc', '', '   ', null, undefined, '1e999', 'NaN', '12px']) {
      expect(`${String(bad)}→${clampInt(bad as string, 20, 1, 50)}`).toBe(`${String(bad)}→20`);
    }
  });

  it('clamps instead of returning NaN, 0 or a negative', () => {
    expect(clampInt('-5', 20, 1, 50)).toBe(1);
    expect(clampInt('0', 20, 1, 50)).toBe(1);
    expect(clampInt('999', 20, 1, 50)).toBe(50);
    expect(clampInt('7', 20, 1, 50)).toBe(7);
  });

  it('is used by every public list route that writes a LIMIT', () => {
    const fs = require('node:fs') as typeof import('node:fs');
    const routes = [
      'src/app/api/articles/route.ts',
      'src/app/api/products/route.ts',
      'src/app/api/admin/products/route.ts',
    ];
    for (const r of routes) {
      const src = fs.readFileSync(r, 'utf8');
      expect(`${r}: ${src.includes('clampInt(')}`).toBe(`${r}: true`);
      // The defect was a bare parseInt feeding limit/page straight into SQL.
      expect(`${r}: ${/const (limit|page) = Math\.(min|max)\([^;]*parseInt/.test(src)}`).toBe(`${r}: false`);
    }
  });
});
