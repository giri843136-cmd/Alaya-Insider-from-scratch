/**
 * Admin write-namespace guard (owner decision #2, 2026-09-20).
 *
 * Rule: every admin write surface calls /api/admin/* endpoints only. This closes
 * the class where /admin/import (an authenticated admin page) posted to a public
 * route — /api/products/import — instead of the admin-scoped handler. The public
 * route remains auth-gated, but it is not admin-namespaced and not middleware-
 * matched, so the two surfaces diverge in behavior.
 *
 * Existing exceptions are listed below with a one-line reason each, and the tests
 * assert BOTH directions: the write-call inventory contains nothing outside
 * /api/admin/* ∪ allowlists (new exceptions must be added here explicitly, never
 * silently), and every allowlist entry still matches a real call (stale entries
 * are pruned, so the list tracks reality).
 */
import fs from 'fs';
import path from 'path';

const PROJECT = path.resolve(__dirname, '../../..');
const ROOTS = ['src/app/admin', 'src/components/admin'];

/**
 * Session bootstrap/lifecycle called from admin chrome (login form, logout,
 * password + 2FA management). These are auth endpoints, not admin-data writes;
 * the rule deliberately does not require /api/auth to move.
 */
const AUTH_PREFIX = '/api/auth/';

/**
 * Legacy editor writes awaiting namespace migration. Each is a *candidate*, not
 * a blessing — adding to this list requires a ledger note (TASK-QUEUE.md).
 */
const ALLOWLIST: Record<string, string> = {
  '/api/upload': 'UploadsPanel media picker; no admin-namespaced route exists yet',
  '/api/media': 'MediaPicker components; no admin-namespaced route exists yet',
  '/api/creators/': 'creator-management console (settings/test/onelink/logs/cache)',
  '/api/hero-slides': 'hero slides editor',
  '/api/articles': 'articles editor',
  '/api/settings': 'settings editor',
  '/api/homepage': 'homepage editor',
  '/api/categories': 'categories editor',
  '/api/brands': 'brands editor',
  '/api/users': 'users management',
  '/api/cron/amazon-prices': 'admin price-refresh trigger (CRON_SECRET-gated route)',
};

describe('admin write-namespace guard', () => {
  const calls: { file: string; line: number; endpoint: string; method: string }[] = [];

  const walk = (dir: string): string[] => {
    const out: string[] = [];
    if (!fs.existsSync(dir)) return out;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) out.push(...walk(p));
      else out.push(p);
    }
    return out;
  };

  const scan = (file: string) => {
    const src = fs.readFileSync(file, 'utf8');
    // Match adminFetch('...') / fetch('...') / adminFetch(`...${x}`) etc.
    // Heuristic: method is found within 500 chars of the call opening; a write
    // whose method sits further away would be missed — acceptable for a guard,
    // and the method-side grep in review covers the residue.
    const re = /(?:adminFetch|fetch)\(\s*([`'"])([^`'"]*?)\1/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(src))) {
      const window = src.slice(m.index, m.index + 500);
      const mm = window.match(/method:\s*['"](\w+)['"]/);
      const method = mm ? mm[1].toUpperCase() : 'GET';
      if (method !== 'GET') {
        calls.push({
          file: file.replace(/\\/g, '/'),
          line: src.slice(0, m.index).split('\n').length,
          endpoint: m[2],
          method,
        });
      }
    }
  };

  beforeAll(() => {
    for (const root of ROOTS) {
      for (const f of walk(path.join(PROJECT, root))) {
        if (/\.(tsx|ts)$/.test(f)) scan(f);
      }
    }
  });

  const allowlisted = (endpoint: string) =>
    Object.keys(ALLOWLIST).some(k =>
      k.endsWith('/') ? endpoint.startsWith(k) : endpoint === k || endpoint.startsWith(k + '?') || endpoint.startsWith(k + '/'),
    );

  test('every WRITE call from admin surfaces targets /api/admin/*, /api/auth/*, or an explicit allowlist entry', () => {
    const offenders = calls.filter(
      c => !c.endpoint.startsWith('/api/admin') && !c.endpoint.startsWith(AUTH_PREFIX) && !allowlisted(c.endpoint),
    );
    expect(offenders.map(o => `${o.method} ${o.endpoint} @ ${o.file}:${o.line}`)).toEqual([]);
  });

  test('every allowlist entry still has a matching write call (no stale entries)', () => {
    const eps = calls.map(c => c.endpoint);
    const stale = Object.keys(ALLOWLIST).filter(k => !eps.some(e => allowlistMatches(k, e)));
    expect(stale).toEqual([]);
  });

  function allowlistMatches(k: string, e: string): boolean {
    return k.endsWith('/') ? e.startsWith(k) : e === k || e.startsWith(k + '?') || e.startsWith(k + '/');
  }
});
