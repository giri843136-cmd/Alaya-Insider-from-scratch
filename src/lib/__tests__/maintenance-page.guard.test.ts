/**
 * Maintenance-page guard for the public/ directory (served root).
 *
 * public/503.html was authored as a LiteSpeed error-page source but lived in
 * the served docroot, so production served it as a normal 200 on the
 * anonymous surface — maintenance chrome permanently reachable, and
 * unverifiable: static files bypass Next entirely, so middleware (and the
 * x-app-rev canary) can never see or date them. Removed in the same commit
 * as this test; the host's error page belongs OUTSIDE the docroot
 * (/usr/local/lsws/error/ per DEPLOYMENT.md).
 *
 * Scope: root-level loose .html pages only — that is the "maintenance chrome
 * at the served root" class. Nested media/content under subdirectories is
 * the uploads surface, guarded elsewhere.
 *
 * This test fails the suite if such a page reappears, except entries
 * explicitly allow-listed below (each with a one-line reason, enforced).
 */
import fs from 'fs';
import path from 'path';

const ALLOWED_LOOSE_PAGES: Record<string, string> = {
  // Google Search Console site verification. Google fetches
  // /google<hex>.html and requires that EXACT filename with that EXACT body —
  // a route handler or a metatag cannot stand in for it, because the file is
  // the thing being verified. It is one line of text, contains no markup, and
  // must match its approved verification filename exactly.
  'googled17ac0686d8b0247.html': 'Additional Search Console verification file committed in 9286f46',
  'google93dc077b38847e3d.html': 'Google Search Console site-verification file; required verbatim at this URL',
};

describe('public/ maintenance-page guard', () => {
  const publicDir = path.join(process.cwd(), 'public');

  it('public/ exists (sanity: guard is wired to the right directory)', () => {
    expect(fs.existsSync(publicDir)).toBe(true);
  });

  it('contains no loose static .html pages at the served root', () => {
    const offenders = fs
      .readdirSync(publicDir, { withFileTypes: true })
      .filter((e) => e.isFile() && /\.html?$/i.test(e.name))
      .map((e) => e.name)
      .filter((name) => !(name in ALLOWED_LOOSE_PAGES));
    expect(offenders).toEqual([]);
  });

  it('every allow-listed entry exists on disk and carries a reason', () => {
    for (const [name, reason] of Object.entries(ALLOWED_LOOSE_PAGES)) {
      expect(reason.trim()).not.toBe('');
      expect(fs.existsSync(path.join(publicDir, name))).toBe(true);
      expect(fs.readFileSync(path.join(publicDir, name), 'utf8').trim()).toBe('google-site-verification: ' + name);
    }
  });
});
