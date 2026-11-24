/**
 * MARKDOWN FOR AI AGENTS (owner brief 2026-11-24, Task E).
 *
 * An assistant that sends `Accept: text/markdown` gets the markdown twin of a
 * public page; a browser sends `text/html` and gets exactly what it got before.
 * The markdown is `noindex` so it can never compete with the HTML canonical.
 *
 * What this suite pins:
 *   1. The negotiable-path list — public pages only, never /admin, /api, /go.
 *   2. The middleware branch: rewrite + `Vary: Accept` + `X-Robots-Tag: noindex`.
 *   3. The route handler: `text/markdown; charset=utf-8`, `Vary`, `noindex`,
 *      and a real 404 for a path with no markdown representation.
 *   4. `htmlToText` — the description/article body survives as readable text.
 */
import fs from 'fs';
import path from 'path';

jest.mock('@/lib/db', () => ({
  __esModule: true,
  default: () => ({ prepare: () => ({ all: () => [], get: () => undefined }) }),
}));

import { isMarkdownNegotiable } from '../markdown-negotiation';
import { htmlToText } from '../agent-markdown';

const read = (rel: string): string => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

describe('markdown negotiation — which paths', () => {
  test.each([
    '/',
    '/categories',
    '/about',
    '/contact',
    '/privacy-policy',
    '/affiliate-disclosure',
    '/journal',
    '/journal/best-kitchen-essentials-2024',
    '/product/muji-aroma-diffuser',
    '/category/electronics',
    '/category/electronics/personal-tech-mobile',
    '/category/fashion/handbags-leather-goods/crossbody-bags-backpacks',
  ])('%s negotiates', (p) => {
    expect(isMarkdownNegotiable(p)).toBe(true);
  });

  test.each([
    '/admin',
    '/admin/art',
    '/api/products',
    '/api/admin/categories',
    '/go/amazon-deal',
    '/saved',
    '/search',
    '/category/electronics/personal-tech-mobile/extra/too-deep',
    '/product/a/b',
    '/nope',
  ])('%s never negotiates', (p) => {
    expect(isMarkdownNegotiable(p)).toBe(false);
  });

  test('a trailing slash is the same resource', () => {
    expect(isMarkdownNegotiable('/category/electronics/')).toBe(true);
    expect(isMarkdownNegotiable('/about/')).toBe(true);
  });
});

describe('markdown negotiation — the middleware branch', () => {
  const mw = read('src/middleware.ts');

  test('rewrites to the md route only when the client asks for markdown', () => {
    expect(mw).toContain('text\\/markdown');
    expect(mw).toMatch(/isMarkdownNegotiable\(pathname\)/);
    expect(mw).toContain('/md${pathname');
  });

  test('the rewritten response is noindex and varies by Accept', () => {
    expect(mw).toMatch(/res\.headers\.set\('Vary', 'Accept'\)/);
    expect(mw).toMatch(/res\.headers\.set\('X-Robots-Tag', 'noindex, follow'\)/);
  });

  test('the middleware never carries its own copy of the agent index', () => {
    // 2026-11-24: a parallel branch answered /llms.txt from middleware with a
    // hardcoded list of department links, on the theory that the route handler
    // 404'd in dev. It did not (measured: 200 text/plain in `next dev` and in
    // `next start`), and the copy would have drifted from the database on the
    // first rename. The route handler owns this URL; the middleware does not
    // mention it at all.
    expect(read('src/middleware.ts')).not.toMatch(/llms/i);
    expect(fs.existsSync(path.join(process.cwd(), 'src/app/llms.txt/route.ts'))).toBe(true);
  });

  test('the middleware decision does not import the database', () => {
    const negotiator = read('src/lib/markdown-negotiation.ts');
    expect(negotiator).not.toMatch(/from '\.\/db'/);
    expect(negotiator).not.toMatch(/better-sqlite3/);
  });
});

describe('markdown route — headers and 404', () => {
  const route = read('src/app/md/[[...path]]/route.ts');

  test('serves text/markdown, varies by Accept, stays noindex', () => {
    expect(route).toMatch(/text\/markdown; charset=utf-8/);
    expect(route).toMatch(/Vary: 'Accept'/);
    expect(route).toMatch(/'X-Robots-Tag': 'noindex, follow'/);
  });

  test('a path with no representation is a real 404, not a blank 200', () => {
    expect(route).toMatch(/status: 404/);
    expect(route).toMatch(/status: 200/);
  });

  test('every document carries its canonical HTML URL', () => {
    const renderer = read('src/lib/agent-markdown.ts');
    expect(renderer).toMatch(/Canonical: \$\{canonical\}/);
    // and never invents a price
    expect(renderer).toMatch(/Not stated here on purpose/);
  });
});

describe('htmlToText', () => {
  test('strips tags, keeps the words and the paragraph breaks', () => {
    const out = htmlToText('<h2>Title</h2><p>One &amp; two</p><p>Three</p>');
    expect(out).toContain('Title');
    expect(out).toContain('One & two');
    expect(out).toContain('Three');
    expect(out).not.toContain('<');
    expect(out.split('\n').filter(Boolean).length).toBeGreaterThanOrEqual(3);
  });

  test('null and empty are empty strings', () => {
    expect(htmlToText(null)).toBe('');
    expect(htmlToText('')).toBe('');
  });
});
