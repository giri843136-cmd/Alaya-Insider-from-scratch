/**
 * Chrome-links guard (owner-mandated evidence fix, 2026-09-19).
 *
 * Motivation: a cross-device audit reported /compare, /terms-of-service,
 * /returns-policy and /shipping-information as "linked from the site but
 * 404". Re-derivation showed the opposite: the site's chrome (Header nav +
 * Footer columns) links NONE of those paths — the legal chrome links
 * /terms, /privacy-policy, /cookie-policy and /affiliate-disclosure (all
 * 200 live), and /compare had no index route at all.
 *
 * SUPERSEDED 2026-11-20 (JOB B, owner: the admin owns the chrome): the
 * footer columns and the header rail's fixed links now come from the `menus`
 * table, so a source-only scan would pass while checking nothing. This suite
 * is RE-POINTED BY NAME to validate three things:
 *   1. every hardcoded link still rendered by Header.tsx / Footer.tsx resolves;
 *   2. the EXPORTED SEED ARRAYS (what a fresh database seeds, and what the
 *      component falls back to) resolve through the shared resolver;
 *   3. the SAME resolver the admin API uses (src/lib/chrome-links.ts) refuses
 *      an external or unresolvable href — a link saved through the API can
 *      never escape the check this suite applies.
 *
 * Dynamic segments (e.g. /category/..., /product/...) are validated by
 * prefix: the first non-empty segment must own a directory with a page.tsx
 * or a [...slug]/[...id] catch-all.
 */
import fs from 'fs';
import path from 'path';
import { checkChromeHref, routeExistsFor } from '@/lib/chrome-links';
import { MENU_SEEDS } from '@/lib/chrome-defaults';

function extractHrefs(componentFile: string): string[] {
  const text = fs.readFileSync(componentFile, 'utf8');
  // Static string hrefs only: href: '/x' (link arrays) and href="/x" (JSX).
  const hits = text.match(/href[:=]\s*['"](\/[a-z0-9/-]*)['"]/g) ?? [];
  return hits
    .map((h) => h.replace(/^href[:=]\s*['"]/, '').replace(/['"]$/, ''))
    .filter((h) => !h.startsWith('/api/'));
}

describe('chrome links never 404 (guard)', () => {
  const header = path.join('src', 'components', 'public', 'Header.tsx');
  const footer = path.join('src', 'components', 'public', 'Footer.tsx');

  it('every hardcoded Header chrome link resolves to a real route or public file', () => {
    const hrefs = [...new Set(extractHrefs(header))];
    expect(hrefs.length).toBeGreaterThan(0);
    const broken = hrefs.filter((h) => !routeExistsFor(h));
    expect(broken).toEqual([]);
  });

  it('every hardcoded Footer chrome link resolves to a real route or public file', () => {
    const hrefs = [...new Set(extractHrefs(footer))];
    expect(hrefs.length).toBeGreaterThan(0);
    const broken = hrefs.filter((h) => !routeExistsFor(h));
    expect(broken).toEqual([]);
  });

  it('every link in the EXPORTED SEED arrays resolves (the chrome a fresh DB renders)', () => {
    const seedLinks = MENU_SEEDS.flatMap((seed) => seed.items);
    expect(seedLinks.length).toBeGreaterThan(0);
    const broken = seedLinks
      .map((link) => ({ href: link.href, result: checkChromeHref(link.href) }))
      .filter((entry) => !entry.result.ok);
    expect(broken).toEqual([]);
  });

  it('the admin write rule refuses external and unresolvable hrefs (the same check the API runs)', () => {
    // External / non-internal targets are refused outright.
    expect(checkChromeHref('https://example.com').ok).toBe(false);
    expect(checkChromeHref('//evil.example').ok).toBe(false);
    expect(checkChromeHref('javascript:alert(1)').ok).toBe(false);
    expect(checkChromeHref('products').ok).toBe(false);
    // A path with no route is refused — an admin cannot ship a chrome 404.
    // (A single top-level segment is served by src/app/(public)/[slug], the
    // CMS page catch-all, so the unresolvable probe goes one level deeper.)
    expect(checkChromeHref('/products/not-a-real-route').ok).toBe(false);
    // Real internal paths pass, query strings included.
    expect(checkChromeHref('/products?sort=popular').ok).toBe(true);
    expect(checkChromeHref('/category/fashion').ok).toBe(true);
    expect(checkChromeHref('/').ok).toBe(true);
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
    const seeded = MENU_SEEDS.flatMap((seed) => seed.items.map((i) => i.href));
    for (const policy of audited.slice(1)) {
      expect(extractHrefs(header)).not.toContain(policy);
      expect(extractHrefs(footer)).not.toContain(policy);
      expect(seeded).not.toContain(policy);
    }
  });
});
