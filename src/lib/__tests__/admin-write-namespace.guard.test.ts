/**
 * Admin namespace guard (owner decision #2, 2026-09-20; WIDENED 2026-09-21
 * per owner brand-bug step 2).
 *
 * Rule: every admin write surface calls /api/admin/* endpoints only. This closes
 * the class where /admin/import (an authenticated admin page) posted to a public
 * route — /api/products/import — instead of the admin-scoped handler. The public
 * route remains auth-gated, but it is not admin-namespaced and not middleware-
 * matched, so the two surfaces diverge in behavior.
 *
 * WHY THE ORIGINAL GUARD MISSED THE BRAND BUG (owner question, answered): it
 * scanned NON-GET calls only — reads were invisible by construction, so the
 * editor fetching id-less options from the public /api/brands never tripped it.
 * The 2026-09-21 widening scans EVERY call: reads must also target /api/admin/*
 * (or an explicit, reasoned exception). This is the guard that would have caught
 * the "Selected brand does not exist" defect the day the lookup was written.
 *
 * Exceptions are listed below with a one-line reason each, and the tests
 * assert BOTH directions: the call inventory contains nothing outside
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
 * password + 2FA management). These are auth endpoints, not admin-data calls;
 * the rule deliberately does not require /api/auth to move.
 */
const AUTH_PREFIX = '/api/auth/';

/**
 * Legacy WRITE calls awaiting namespace migration. Each is a *candidate*, not
 * a blessing — adding to this list requires a ledger note (TASK-QUEUE.md).
 * 2026-09-21: every entry except /api/users was migrated to /api/admin/* twins
 * (owner brand-bug step 2) and pruned from this list.
 */
const WRITE_ALLOWLIST: Record<string, string> = {
  '/api/users': 'users management — DECISION 3 (admin-twin poll) never recorded; awaiting owner ruling',
};

/**
 * READ calls that may still target a public endpoint. Empty except the same
 * DECISION 3 holdout — everything else was migrated 2026-09-21. A new public
 * read from an admin surface fails this guard until a reason is added here.
 */
const READ_ALLOWLIST: Record<string, string> = {
  '/api/users': 'users management — DECISION 3 (admin-twin poll) never recorded; awaiting owner ruling',
};

describe('admin write-namespace guard', () => {
  const calls: { file: string; line: number; endpoint: string; method: string }[] = [];
  const allCalls: { file: string; line: number; endpoint: string; method: string }[] = [];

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
      } else {
        allCalls.push({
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
    Object.keys(WRITE_ALLOWLIST).some(k =>
      k.endsWith('/') ? endpoint.startsWith(k) : endpoint === k || endpoint.startsWith(k + '?') || endpoint.startsWith(k + '/'),
    );

  const readAllowlisted = (endpoint: string) =>
    Object.keys(READ_ALLOWLIST).some(k =>
      k.endsWith('/') ? endpoint.startsWith(k) : endpoint === k || endpoint.startsWith(k + '?') || endpoint.startsWith(k + '/'),
    );

  test('every WRITE call from admin surfaces targets /api/admin/*, /api/auth/*, or an explicit allowlist entry', () => {
    const offenders = calls.filter(
      c => !c.endpoint.startsWith('/api/admin') && !c.endpoint.startsWith(AUTH_PREFIX) && !allowlisted(c.endpoint),
    );
    expect(offenders.map(o => `${o.method} ${o.endpoint} @ ${o.file}:${o.line}`)).toEqual([]);
  });

  test('every READ call from admin surfaces targets /api/admin/*, /api/auth/*, or an explicit read-allowlist entry (2026-09-21 widening)', () => {
    const offenders = allCalls.filter(
      c => !c.endpoint.startsWith('/api/admin') && !c.endpoint.startsWith(AUTH_PREFIX) && !readAllowlisted(c.endpoint),
    );
    expect(offenders.map(o => `${o.method} ${o.endpoint} @ ${o.file}:${o.line}`)).toEqual([]);
  });

  test('every allowlist entry still has a matching call, write and read alike (no stale entries)', () => {
    const writeEps = calls.map(c => c.endpoint);
    const readEps = allCalls.map(c => c.endpoint);
    const staleWrites = Object.keys(WRITE_ALLOWLIST).filter(k => !writeEps.some(e => allowlistMatches(k, e)));
    const staleReads = Object.keys(READ_ALLOWLIST).filter(k => !readEps.some(e => allowlistMatches(k, e)));
    expect({ staleWrites, staleReads }).toEqual({ staleWrites: [], staleReads: [] });
  });

  function allowlistMatches(k: string, e: string): boolean {
    return k.endsWith('/') ? e.startsWith(k) : e === k || e.startsWith(k + '?') || e.startsWith(k + '/');
  }
});
