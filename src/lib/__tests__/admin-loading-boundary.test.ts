/**
 * TASK — Unit 2.5 (owner-approved, 2026-09-24): one loading.tsx for the
 * /admin segment so client-side navigations paint a skeleton instantly
 * instead of blocking on the RSC round trip.
 *
 * OWNER CORRECTION, HELD: admin routes are dynamic and auth-gated, so
 * `auto` prefetch stays PARTIAL even with this boundary — it carries the
 * skeleton, not the page payload. The win is PERCEIVED paint (no blank
 * frame during the RSC request), not transferred bytes. The network saving
 * on repeat navigation belongs to units 2 and 3, not here.
 *
 * TWO real assertions (not file-existence):
 *   1. RENDER: the loading boundary actually renders the skeleton for the
 *      segment (JSX tree contains the skeleton elements).
 *   2. STRUCTURE: a loading boundary fetches NO data — grep-level guard
 *      over every admin loading file (adminFetch/fetch/writeAdmin banned;
 *      the boundary must stay a pure paint, or prefetch would trigger
 *      server work on every hover).
 */
import fs from 'fs';
import path from 'path';

describe('Unit 2.5: the /admin loading boundary renders a skeleton — and fetches nothing', () => {
  const boundaryPath = path.join(__dirname, '..', '..', '..', 'src', 'app', 'admin', 'loading.tsx');

  test('RENDER: the loading boundary renders the skeleton (element-level assertion)', async () => {
    // ts-jest + React without jsdom: use react-dom/server on the boundary module.
    const React = require('react');
    const { renderToStaticMarkup } = require('react-dom/server');
    const Boundary = require('@/app/admin/loading').default;
    const html = renderToStaticMarkup(React.createElement(Boundary));
    // The paint must contain skeleton elements (same class the dashboard
    // uses — the shimmer lives in the .skeleton CSS class, globals.css) —
    // and be a status region, not an empty fragment or a login form.
    expect(html).toContain('skeleton');
    expect(html).toContain('role="status"');
    // It must not render an error or a login form (it is a paint boundary).
    expect(html).not.toContain('Sign In');
    expect(html).not.toContain('error');
  });

  test('STRUCTURE: no admin loading boundary fetches data (grep guard over every loading file)', () => {
    const adminDir = path.join(__dirname, '..', '..', '..', 'src', 'app', 'admin');
    const found: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) walk(full);
        else if (e.name === 'loading.tsx') found.push(full);
      }
    };
    walk(adminDir);
    expect(found.length).toBeGreaterThanOrEqual(1); // the boundary exists
    for (const file of found) {
      const src = fs.readFileSync(file, 'utf8');
      // Strip comments first: the guard bans CODE, not documentation about
      // what the boundary deliberately avoids.
      const code = src
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
      for (const banned of ['adminFetch', 'writeAdmin', 'fetch(', 'useEffect']) {
        expect(code).not.toContain(banned); // pure paint: zero data fetching
      }
    }
  });
});
