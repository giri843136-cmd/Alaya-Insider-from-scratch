/**
 * NO SOFT 404s ON DETAIL ROUTES — structural guard.
 *
 * MEASURED DEFECT (2026-11-19 audit, running production build):
 *   GET /journal/nope        → 200 (and rendered the 404 page inside a 200)
 *   GET /collections/nope    → 200
 *   GET /brand/nope          → 404
 *   GET /category/nope       → 404
 *
 * THE CAUSE is not the page code — both detail pages call `notFound()`
 * correctly. It is the `loading.tsx` sitting in the SAME folder: Next streams
 * the loading shell first, the 200 status is committed when the shell flushes,
 * and the `notFound()` that arrives afterwards can only change the BODY. A soft
 * 404 is then served to every crawler and to every customer who follows an old
 * link.
 *
 * THE FIX (shipped): the index page and its skeleton moved into a route group
 * — `journal/(index)/page.tsx` + `journal/(index)/loading.tsx` — so the
 * skeleton still covers the index while the sibling `[slug]` route has no
 * streaming parent. Same for `collections`.
 *
 * This guard exists because the failure is invisible in the code review: the
 * detail page looks right, and adding a loading skeleton to the folder silently
 * re-breaks it.
 */
import fs from 'fs';
import path from 'path';

const APP = path.join(process.cwd(), 'src', 'app', '(public)');

function exists(...parts: string[]): boolean {
  return fs.existsSync(path.join(APP, ...parts));
}

describe('detail routes must be able to answer a real 404', () => {
  it.each([
    ['journal', 'journal/[slug]'],
    ['collections', 'collections/[slug]'],
  ])('%s: no loading boundary above the [slug] route', (folder) => {
    expect(exists(folder, 'loading.tsx')).toBe(false);
    expect(exists(folder, '[slug]', 'loading.tsx')).toBe(false);
  });

  it.each(['journal', 'collections'])('%s: the index keeps its skeleton via a route group', (folder) => {
    expect(exists(folder, '(index)', 'page.tsx')).toBe(true);
    expect(exists(folder, '(index)', 'loading.tsx')).toBe(true);
    // The URL segment itself still resolves to a page (the group is invisible).
    expect(exists(folder, 'page.tsx')).toBe(false);
  });

  it.each([
    ['journal/[slug]/page.tsx'],
    ['collections/[slug]/page.tsx'],
    ['brand/[slug]/page.tsx'],
    ['category/[...slug]/page.tsx'],
  ])('%s calls notFound() for a missing record', (file) => {
    const src = fs.readFileSync(path.join(APP, file), 'utf8');
    expect(src).toContain('notFound()');
  });

  it('routes that legitimately 404 today have no streaming parent either', () => {
    expect(exists('brand', 'loading.tsx')).toBe(false);
    expect(exists('category', 'loading.tsx')).toBe(false);
  });
});
