/**
 * JOB B (owner, 2026-11-20): ONE link-resolution rule for the storefront
 * chrome, shared by the guard suite and the admin write path.
 *
 * The defect this closes: once chrome links move into the `menus` table, the
 * old `chrome-links.guard.test.ts` regex scan of Header.tsx/Footer.tsx would
 * find nothing and pass while checking nothing. Worse, an admin could save
 * `/typo` and ship a 404. So the resolution logic lives here, the guard
 * validates the exported seed arrays through it, and `PUT /api/admin/menus`
 * refuses any href it rejects — the guard and the API cannot drift.
 */
import fs from 'fs';
import path from 'path';

/** Strip query string and hash; normalise trailing slashes. */
export function chromePathOf(href: string): string {
  const withoutHash = href.split('#')[0];
  const withoutQuery = withoutHash.split('?')[0];
  return withoutQuery.replace(/\/+$/, '') || '/';
}

/**
 * Does this internal path resolve to something the App Router will serve?
 * Dynamic segments (e.g. /category/..., /product/...) are validated by
 * prefix: the first non-empty segment must own a directory with a page.tsx
 * or a catch-all. Root may live at src/app/page.tsx or in the route group.
 */
export function routeExistsFor(href: string): boolean {
  const segments = chromePathOf(href).split('/').filter(Boolean);
  if (segments.length === 0) {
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
  return finalPage || fs.existsSync(path.join('public', chromePathOf(href)));
}

export type ChromeHrefCheck = { ok: true } | { ok: false; error: string };

/**
 * The chrome is internal-only (owner scope, 2026-11-20): no absolute external
 * URLs, no protocol-relative `//evil.com`, no `javascript:`, and the path must
 * resolve to a real route. Labels are validated separately (1–60 chars, no
 * markup).
 */
export function checkChromeHref(href: unknown): ChromeHrefCheck {
  if (typeof href !== 'string' || href.trim() === '') {
    return { ok: false, error: 'href must be a non-empty string' };
  }
  const value = href.trim();
  if (!value.startsWith('/')) {
    return { ok: false, error: 'href must start with "/" (chrome links are internal only)' };
  }
  if (value.startsWith('//')) {
    return { ok: false, error: 'href must not be protocol-relative' };
  }
  if (/[\s<>"']/.test(value)) {
    return { ok: false, error: 'href must not contain whitespace, quotes or angle brackets' };
  }
  if (/^\/?javascript:/i.test(value)) {
    return { ok: false, error: 'href must not use a javascript: URL' };
  }
  if (!routeExistsFor(value)) {
    return { ok: false, error: `href "${value}" does not resolve to a route` };
  }
  return { ok: true };
}

/** Label rule: 1–60 chars, no markup. */
export function checkChromeLabel(label: unknown): ChromeHrefCheck {
  if (typeof label !== 'string') return { ok: false, error: 'label must be a string' };
  const value = label.trim();
  if (value.length < 1) return { ok: false, error: 'label must be 1–60 characters (empty)' };
  if (value.length > 60) return { ok: false, error: 'label must be 1–60 characters (too long)' };
  if (/[<>]/.test(value)) return { ok: false, error: 'label must not contain HTML' };
  return { ok: true };
}
