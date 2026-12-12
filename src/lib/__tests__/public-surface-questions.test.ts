/**
 * THE QUESTIONS THE AUDIT ASKED, PINNED SO THEY STAY ANSWERED.
 *
 * 2026-12-01 — owner: "do a deep auditing … make sure my website passes all
 * questions." The audit itself is scripts/logical-audit.mjs (84 questions
 * against a running build). These are the four things it found, each of which
 * would have silently come back if only the script remembered them:
 *
 *   1. the PUBLIC categories API was serving the parked anchor;
 *   2. the departments page called level 1 "Categories";
 *   3. search results were indexable;
 *   4. a shopper-built comparison board was indexable.
 */
import fs from 'fs';
import path from 'path';
import { withoutParkedSubtree } from '@/lib/parked-subtree';
import { PARKED_ANCHOR } from '@/lib/taxonomy-v1';

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

describe('the parked anchor never reaches a public list', () => {
  const tree = [
    { id: 'd1', slug: 'electronics', parent_id: null },
    { id: 'd2', slug: 'beauty', parent_id: null },
    { id: 'p', slug: PARKED_ANCHOR, parent_id: null },
    { id: 'l1', slug: 'legacy-audio', parent_id: 'p' },
    { id: 'l2', slug: 'legacy-luggage', parent_id: 'p' },
    { id: 'l3', slug: 'legacy-audio-inner', parent_id: 'l1' },
    { id: 'c1', slug: 'skincare', parent_id: 'd2' },
  ];

  test('the anchor and its whole subtree disappear, at any depth', () => {
    expect(withoutParkedSubtree(tree).map((n) => n.slug)).toEqual(['electronics', 'beauty', 'skincare']);
  });

  test('nothing real is removed on the way', () => {
    const kept = withoutParkedSubtree(tree);
    expect(kept).toHaveLength(3);
    expect(kept.some((n) => n.slug.startsWith('legacy'))).toBe(false);
  });

  test('a database with no anchor is returned untouched', () => {
    const clean = tree.filter((n) => n.slug !== PARKED_ANCHOR && !n.parent_id?.startsWith('l'));
    expect(withoutParkedSubtree(clean)).toBe(clean);
  });

  test('an empty list is not an error', () => {
    expect(withoutParkedSubtree([])).toEqual([]);
  });

  test('the API uses the same predicate, and only for the public projection', () => {
    const route = read('src/app/api/categories/route.ts');
    expect(route).toContain("from '@/lib/parked-subtree'");
    expect(route).toContain('const visible = wantsAdmin ? categories : withoutParkedSubtree(categories);');
    // the admin tree still gets the truth (it is where the anchor is managed)
    expect(route).toContain('buildProjectedTree(visible, fields)');
  });
});

describe('level 1 is called a Department wherever a shopper can read it', () => {
  const page = read('src/app/(public)/categories/page.tsx');

  test('the page title and heading say Departments', () => {
    expect(page).toContain("title: 'Departments — Alaya Insider'");
    expect(page).toContain('<h1 className="shop-h1">Departments</h1>');
    expect(page).toContain("<Breadcrumbs items={[{ label: 'Departments' }]} />");
  });

  test('the URL did not move — it is linked, indexed and in the sitemap', () => {
    expect(page).toContain("canonicalMeta('/categories')");
    expect(read('src/lib/sitemap-entries.ts')).toContain('${baseUrl}/categories');
  });

  test('the page still excludes the parked anchor at the SQL level', () => {
    expect(page).toContain('c.slug != ?');
    expect(page).toContain('PARKED_ANCHOR');
  });
});

describe('unpublished things cannot be read by their slug', () => {
  // The audit probe inserts a draft and asks; these hold the same line at the
  // source, so a revert is caught before it can be deployed.
  test('a draft article is not a page', () => {
    const page = read('src/app/(public)/journal/[slug]/page.tsx');
    expect(page).toMatch(/a\.status = 'published'/);
    expect(page).toContain('a.deleted_at IS NULL');
  });

  test('a draft comparison is not a page', () => {
    const page = read('src/app/(public)/compare/[slug]/page.tsx');
    expect(page).toMatch(/comparisons WHERE slug = \? AND status = 'published'/);
  });

  test('the categories index uses the same publication rule', () => {
    const page = read('src/app/(public)/journal/(index)/page.tsx');
    expect(page).toMatch(/a\.status = 'published'/);
  });
});

describe('query-echo pages do not ask to be indexed', () => {
  test('search results are noindex, follow', () => {
    const page = read('src/app/(public)/search/page.tsx');
    expect(page).toContain('robots: { index: false, follow: true }');
  });

  test('a saved list is noindex', () => {
    expect(read('src/app/(public)/saved/page.tsx')).toContain('robots: { index: false, follow: true }');
  });

  test('the published comparisons index stays indexable', () => {
    const page = read('src/app/(public)/compare/page.tsx');
    const meta = page.slice(page.indexOf('export async function generateMetadata'), page.indexOf('export default function'));
    // The index is indexable only because the robots tag is conditional on a
    // board being present — a bare, unconditional `index: false` would hide the
    // published comparisons too.
    expect(meta).toContain('...(board ? { robots: { index: false, follow: true } } : {})');
    expect(meta).not.toContain('robots: { index: false, follow: true },\n    ...canonicalMeta');
  });

  test('a board built from ?slugs= is noindex because it is one of a combinatorial set', () => {
    const page = read('src/app/(public)/compare/page.tsx');
    expect(page).toContain('const board =');
    expect(page).toContain("sp.slugs");
  });
});
