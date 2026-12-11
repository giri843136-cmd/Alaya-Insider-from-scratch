/**
 * GUARD — a typo in a query string must not become NaN in SQL.
 *
 * `?page=abc` used to produce NaN: `Math.max(1, parseInt('abc'))` is NaN, and
 * NaN reached the database as OFFSET NaN. The public ?limit fix landed on one
 * route; this helper was left behind because nothing imported it. It is fixed
 * and pinned here so the next route that reaches for it cannot inherit the bug.
 */
import { NextRequest } from 'next/server';
import { getPagination } from '@/lib/api-helpers';

function paginate(query: string) {
  return getPagination(new NextRequest(`https://example.test/api/items?${query}`));
}

describe('getPagination', () => {
  it('defaults to page 1 and 20 rows', () => {
    expect(paginate('')).toEqual({ page: 1, limit: 20, offset: 0 });
  });

  it('never returns NaN for a non-numeric page or limit', () => {
    for (const q of ['page=abc', 'limit=abc', 'page=abc&limit=xyz', 'page=1e999', 'page=', 'limit=%20']) {
      const p = paginate(q);
      expect(Number.isFinite(p.page)).toBe(true);
      expect(Number.isFinite(p.limit)).toBe(true);
      expect(Number.isFinite(p.offset)).toBe(true);
      expect(p.page).toBeGreaterThanOrEqual(1);
      expect(p.limit).toBeGreaterThanOrEqual(1);
    }
  });

  it('clamps a runaway limit and a negative page instead of trusting them', () => {
    expect(paginate('limit=100000000').limit).toBe(100);
    expect(paginate('limit=0').limit).toBe(1);
    expect(paginate('page=-5').page).toBe(1);
  });

  it('computes the offset from the clamped values', () => {
    expect(paginate('page=3&limit=25')).toEqual({ page: 3, limit: 25, offset: 50 });
  });
});
