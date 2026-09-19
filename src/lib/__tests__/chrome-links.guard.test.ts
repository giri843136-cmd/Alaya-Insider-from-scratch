/**
 * Chrome-links guard (owner-mandated evidence fix, 2026-09-19).
 *
 * Motivation: a cross-device audit reported /compare, /terms-of-service,
 * /returns-policy and /shipping-information as "linked from the site but
 * 404". Re-derivation showed the opposite: the site's chrome (Header nav +
 * Footer columns) links NONE of those paths — the legal chrome links
 * /terms, /privacy-policy, /cookie-policy and /affiliate-disclosure (all
 * 200 live), and /compare had no index route at all. This test makes the
 * chrome's promises auditable forever:
 *
 *   1. Every href rendered by Header/Footer chrome must resolve to a real
 *      route (src/app/**\/page.tsx) or a public/ file — a chrome link to a
 *      missing route now FAILS THE SUITE instead of shipping a 404.
 *   2. The four audited paths are ENUMERATED below with their expected
 *      handling, so nobody can silently reintroduce them as chrome links.
 *
 * Dynamic segments (e.g. /category/..., /product/...) are validated by
 * prefix: the first non-empty segment must own a directory with a page.tsx
 * or a [...slug]/[...id] catch-all.
 */
import fs from 'fs';
import path from 'path';

function extractHrefs(componentFile: string): string[] {
  const text = fs.readFileSync(componentFile, 'utf8');
  // Static string hrefs only: href: '/x' (link arrays) and href="/x" (JSX).
  const hits = text.match(/href[:=]\s*['"](\/[a-z0-9/-]*)['"]/g) ?? [];
  return hits
    .map((h) => h.replace(/^href[:=]\s*['"]/, '').replace(/['"]$/, ''))
    .filter((h) => !h.startsWith('/api/'));
}

function routeExistsFor(href: string): boolean {
  const segments = href.split('/').filter(Boolean);
  if (segments.length === 0) {
    // Root page may live at src/app/page.tsx or inside a route group.
    return (
      fs.existsSync(path.join('src', 'app', 'page.tsx')) ||
      fs.existsSync(path.join('src', 'app', '(public)', 'page.tsx'))
    );
  }
  const appDir = path.join('src', 'app', '(public)');
  let dir = appDir;
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const options = [
      path.join(dir, seg),
      path.join(dir, '[slug]'),
      path.join(dir, '[id]'),
      path.join(dir, '[...slug]'),
      path.join(dir, '[...id]'),
    ];
    const next = options.find((o) => fs.existsSync(o));
    if (!next) return false;
    dir = next;
    const isLast = i === segments.length - 1;
    const hasPage =
      fs.existsSync(path.join(dir, 'page.tsx')) ||
      (isLast && fs.existsSync(path.join(dir.replace(/\[.*\]$/, '[slug]'), 'page.tsx')));
    const catchAll = /\[\.\.\./.test(dir);
    if (isLast && !hasPage && !catchAll) {
      // A dynamic dir without its own page can still be the parent of a child route.
      const hasChildren = fs
        .readdirSync(dir)
        .some((e) => fs.existsSync(path.join(dir, e, 'page.tsx')));
      if (!hasChildren) return false;
    }
  }
  const finalPage =
    fs.existsSync(path.join(dir, 'page.tsx')) ||
    fs.existsSync(path.join(dir, '[slug]', 'page.tsx')) ||
    /\[\.\.\./.test(dir);
  return finalPage || fs.existsSync(path.join('public', href));
}

describe('chrome links never 404 (guard)', () => {
  const header = path.join('src', 'components', 'public', 'Header.tsx');
  const footer = path.join('src', 'components', 'public', 'Footer.tsx');

  it('every Header chrome link resolves to a real route or public file', () => {
    const hrefs = [...new Set(extractHrefs(header))];
    expect(hrefs.length).toBeGreaterThan(0);
    const broken = hrefs.filter((h) => !routeExistsFor(h));
    expect(broken).toEqual([]);
  });

  it('every Footer chrome link resolves to a real route or public file', () => {
    const hrefs = [...new Set(extractHrefs(footer))];
    expect(hrefs.length).toBeGreaterThan(0);
    const broken = hrefs.filter((h) => !routeExistsFor(h));
    expect(broken).toEqual([]);
  });

  it('the /compare index route exists (built this day from published comparison rows)', () => {
    expect(fs.existsSync(path.join('src', 'app', '(public)', 'compare', 'page.tsx'))).toBe(true);
  });

  it('ENUMERATION of the four audited paths (records reality; blocks silent reintroduction)', () => {
    // Live-measured 2026-09-19: all four returned 404 because NOTHING on the
    // site links them. The legal chrome links /terms, /privacy-policy,
    // /cookie-policy, /affiliate-disclosure — all 200. Owner decision pending:
    // supply copy for the three policy slugs, or treat them as never-needed.
    const audited = [
      '/compare', // NOW EXISTS as an index route (this commit).
      '/terms-of-service', // not linked by any chrome; 404 until owner decides
      '/returns-policy', // not linked by any chrome; 404 until owner decides
      '/shipping-information', // not linked by any chrome; 404 until owner decides
    ];
    // The compare index must exist; the three policy slugs must remain
    // UNLINKED from chrome (they may 404 deliberately until the owner
    // supplies copy — that is the recorded decision, not an oversight).
    expect(fs.existsSync(path.join('src', 'app', '(public)', 'compare', 'page.tsx'))).toBe(true);
    for (const policy of audited.slice(1)) {
      expect(extractHrefs(header)).not.toContain(policy);
      expect(extractHrefs(footer)).not.toContain(policy);
    }
  });
});
