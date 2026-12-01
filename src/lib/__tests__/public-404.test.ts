/**
 * THE 404 RULE (2026-12-01) — and, more important, its limits.
 *
 * The proxy answers a 404 itself when a public detail URL names nothing, because
 * Next 16.4.6 renders an empty <body> for a page-level notFound(). A rule like
 * that is only safe if it never fires on a URL that works, so most of this suite
 * is about what it must NOT touch.
 */
import {
  classifyPublicResource,
  isCertainlyMissing,
  RESERVED_TOP_LEVEL,
} from '@/lib/public-404';
import { notFoundHtml, notFoundHeaders } from '@/lib/not-found-page';

const missing = (path: string, exists: (t: any) => boolean = () => false) =>
  isCertainlyMissing(path, exists);

describe('what the rule picks up', () => {
  test.each([
    ['/product/aesop-hand-wash', 'product', 'aesop-hand-wash'],
    ['/brand/aesop', 'brand', 'aesop'],
    ['/journal/best-kitchen-essentials-2024', 'journal', 'best-kitchen-essentials-2024'],
    ['/collections/quiet-luxury', 'collection', 'quiet-luxury'],
    ['/compare/beoplay-h95-vs-beoplay-ex', 'comparison', 'beoplay-h95-vs-beoplay-ex'],
    ['/category/fashion', 'category', 'fashion'],
    ['/category/fashion/women-s-wardrobe', 'category', 'women-s-wardrobe'],
    ['/category/fashion/women-s-wardrobe/dresses', 'category', 'dresses'],
    ['/privacy-policy', 'page', 'privacy-policy'],
    ['/some-typo-of-a-page', 'page', 'some-typo-of-a-page'],
  ])('%s → %s (%s)', (path, kind, slug) => {
    const t = classifyPublicResource(path);
    expect(t).toMatchObject({ kind, slug });
  });

  test('a category keeps its full path for the redirect table', () => {
    expect(classifyPublicResource('/category/fashion/women-s-wardrobe')?.segments).toEqual([
      'fashion',
      'women-s-wardrobe',
    ]);
  });

  test('percent-encoded segments are decoded before the question is asked', () => {
    expect(classifyPublicResource('/product/aesop%2Dhand%2Dwash')).toMatchObject({
      kind: 'product',
      slug: 'aesop-hand-wash',
    });
  });
});

describe('what the rule must never touch', () => {
  test.each([
    ['/', 'the homepage'],
    ['/products', 'a section'],
    ['/categories', 'a section'],
    ['/brands', 'a section'],
    ['/compare', 'the comparisons index'],
    ['/collections', 'the collections index'],
    ['/journal', 'the journal index'],
    ['/search', 'search'],
    ['/saved', 'saved list'],
    ['/about', 'about'],
    ['/contact', 'contact'],
    ['/admin/products', 'the panel'],
    ['/api/products', 'an API'],
    ['/product', 'a bare section'],
    ['/brand', 'a bare section'],
    ['/category', 'a bare section'],
    ['/product/abc/gone', 'the 410 tombstone surface'],
    ['/md/product/x', 'the markdown twin'],
    ['/robots.txt', 'a machine file'],
    ['/sitemap.xml', 'a machine file'],
    ['/llms.txt', 'a machine file'],
    ['/manifest.webmanifest', 'a machine file'],
    ['/favicon.ico', 'an asset'],
    ['/_next/static/chunk.js', 'an asset'],
    ['/images/products/a.webp', 'an asset'],
    ['/uploads/a.jpg', 'an upload'],
    ['/category/a/b/c/d', 'deeper than the tree'],
    ['/a/b', 'a two-segment path with no section'],
    ['/product/a/b', 'a nested product path'],
  ])('%s is left to Next (%s)', (path) => {
    expect(classifyPublicResource(path)).toBeNull();
  });

  test('every reserved word is lowercase — the matcher folds case', () => {
    for (const word of RESERVED_TOP_LEVEL) expect(word).toBe(word.toLowerCase());
    expect(classifyPublicResource('/PRODUCTS')).toBeNull();
  });

  test('reading the reserved set cannot grow a shape the router does not serve', () => {
    // If a new section is added under src/app/(public), it must be listed here
    // or a visitor could be told "not found" for a page that exists.
    const fs = require('fs') as typeof import('fs');
    const dirs = fs.readdirSync('src/app/(public)', { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .filter((n) => !n.includes('['));
    const unlisted = dirs.filter((d) => !RESERVED_TOP_LEVEL.has(d));
    expect(unlisted).toEqual([]);
  });
});

describe('certainty, not a guess', () => {
  test('a missing resource is reported', () => {
    expect(missing('/product/never-existed')).toMatchObject({ kind: 'product' });
  });

  test('an existing resource is not', () => {
    expect(missing('/product/aesop-hand-wash', () => true)).toBeNull();
  });

  test('a database failure never turns a live page into a 404', () => {
    expect(missing('/product/aesop-hand-wash', () => { throw new Error('db down'); })).toBeNull();
  });

  test('a malformed escape is left alone', () => {
    expect(classifyPublicResource('/product/%E0%A4%A')).toBeNull();
  });
});

describe('the page the visitor receives', () => {
  const html = notFoundHtml();

  test('it carries the copy and the ways out', () => {
    expect(html).toContain('Error 404');
    expect(html).toContain('This page has moved on.');
    for (const href of ['/products', '/categories', '/journal', '/search', '/']) {
      expect(html).toContain(`href="${href}"`);
    }
  });

  test('it is self-contained — no stylesheet, no script, no font request', () => {
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<link[^>]+stylesheet/i);
    expect(html.toLowerCase()).not.toContain('fonts.googleapis');
    expect(html).toContain('<style>');
  });

  test('it never echoes the requested URL back', () => {
    // There is no parameter to echo: the HTML is a constant. This test exists so
    // that stays true if somebody later adds "you asked for …" to the copy.
    expect(notFoundHtml()).toBe(notFoundHtml());
    expect(notFoundHtml()).not.toMatch(/you asked|You requested/i);
  });

  test('the response is a 404, noindex, and never cached', () => {
    const h = notFoundHeaders();
    expect(h['X-Robots-Tag']).toContain('noindex');
    expect(h['Cache-Control']).toContain('no-store');
    expect(h['Content-Type']).toContain('text/html');
  });

  test('the framework copy and this page agree on the words', () => {
    const jsx = require('fs').readFileSync('src/app/not-found.tsx', 'utf8');
    for (const line of ['This page has moved on.', 'The catalogue', 'Departments', 'The Journal']) {
      expect(jsx).toContain(line);
      expect(html).toContain(line);
    }
  });
});
