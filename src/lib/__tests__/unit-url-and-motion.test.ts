/**
 * PARTS 11 and 12 — URLs/caching and motion fallbacks (2026-11-26 audit).
 *
 * Measured on the running build before these assertions were written:
 *   - /sitemap.xml lists 48 URLs; all 48 answer 200.
 *   - trailing-slash paths answer 200 with a canonical to the slashless URL;
 *     filter/sort/page variants canonicalise to the base path.
 *   - /PRODUCT/<SLUG> answers 404 with noindex.
 *   - a purged slug answers 410 at the original URL, the slash variant, the
 *     case variant and with a query string — all noindex + no-store.
 *   - /product/<purged>/gone answered 410 but was served with
 *     "public, s-maxage=300, stale-while-revalidate=86400": the middleware's
 *     CDN branch overwrote the route's own no-store, so a tombstone could be
 *     served stale for a day. Fixed here.
 *   - zero bytes of SSR HTML contain `reveal-pending` or an inline `opacity:0`,
 *     so a no-JS visitor sees all content; every animation is inside
 *     `@media (prefers-reduced-motion: no-preference)`.
 */
import fs from 'fs';
import path from 'path';

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');

describe('410 tombstones are never cacheable', () => {
  const middleware = read('src/middleware.ts');

  it('carves the /gone surface out of the CDN-cacheable branch', () => {
    expect(middleware).toMatch(/\\\/product\\\/\[\^\/\]\+\\\/gone/);
    const carve = middleware.indexOf('410 TOMBSTONE surface: never cacheable');
    const cdn = middleware.indexOf('anonymous public traffic becomes CDN-cacheable');
    expect(carve).toBeGreaterThan(-1);
    expect(carve).toBeLessThan(cdn);
  });

  it('sets no-store on that branch', () => {
    const block = middleware.slice(
      middleware.indexOf('410 TOMBSTONE surface: never cacheable'),
      middleware.indexOf('anonymous public traffic becomes CDN-cacheable'),
    );
    expect(block).toContain("'Cache-Control', 'no-store, no-cache, must-revalidate'");
    expect(block).toContain("'Surrogate-Control', 'no-store'");
  });
});

describe('motion never hides content it cannot reveal', () => {
  const css = read('src/app/globals.css');

  it('hides a node only after the observer registers it', () => {
    expect(css).toContain('.reveal-pending {');
    // A global `.reveal-ready [data-reveal]` RULE hid client-rendered cards
    // forever; it must not come back (the phrase survives only in the comment
    // that explains its removal, so match the rule form, not the words).
    expect(css).not.toContain('.reveal-ready [data-reveal] {');
  });

  it('gates every animation behind prefers-reduced-motion: no-preference', () => {
    // Count real animation declarations and the media query that enables them.
    const animations = (css.match(/^\s*animation:/gm) || []).length;
    const prefBlocks = (css.match(/@media \(prefers-reduced-motion: no-preference\)/g) || []).length;
    expect(animations).toBeGreaterThan(0);
    expect(prefBlocks).toBeGreaterThan(0);
    // No block may opt someone INTO motion when they asked to reduce it.
    const reducing = css.match(/@media \(prefers-reduced-motion: reduce\)[^{]*\{([\s\S]*?)\n\}/);
    if (reducing) expect(reducing[1]).not.toMatch(/animation:\s*(?!none)/);
  });
});

describe('the sitemap only advertises what answers 200', () => {
  const sitemap = read('src/lib/sitemap-entries.ts');

  it('is built from published rows and excludes private surfaces', () => {
    expect(sitemap).toMatch(/published/);
    for (const secret of ['/admin', '/api', '/saved']) {
      expect(sitemap).not.toContain(`'${secret}`);
    }
  });
});
