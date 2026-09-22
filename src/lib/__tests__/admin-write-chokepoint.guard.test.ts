/**
 * P2 — 2xx-must-mean-it-happened guard (owner ruling 2026-09-22).
 *
 * THE DEFECT CLASS: an admin surface calls fetch, reads the body for success
 * text, and never inspects res.ok — a failed write presents as success
 * (products page handleBulkDelete showed "N archived" unconditionally).
 *
 * THE GUARD (structural, not prose): every admin WRITE must go through the
 * single choke point writeAdmin(), which fetches, parses the body, and THROWS
 * on !res.ok — a caller cannot show success text from a failed write because
 * execution never reaches the success branch. The structural rule below fails
 * on the pre-fix tree: products/page.tsx handleBulkDelete issued raw DELETE
 * fetches; several other surfaces issued raw POST/PUT/DELETE.
 *
 * Also enforced here (owner amendment): logout is a SECURITY item — after the
 * logout call the client must VERIFY the session is dead by re-requesting a
 * gated route, not by the fetch resolving. Guarded structurally: AdminShell's
 * logout must reference the gated re-request (/api/admin/build).
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';

const ROOT = process.cwd();

function walk(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    const s = statSync(p);
    if (s.isDirectory()) walk(p, out);
    else if (/\.(tsx?|ts)$/.test(e)) out.push(p);
  }
  return out;
}

const WRITE_METHOD_LITERALS = /method:\s*['"](POST|PUT|DELETE|PATCH)['"]/;

/**
 * Remove every balanced `fnName( ... )` span from the source so the scanner
 * only sees code OUTSIDE the sanctioned choke point. Handles multi-line calls
 * and nested parens.
 */
function stripCallSpans(src: string, fnName: string): string {
  const out = [];
  let i = 0;
  while (i < src.length) {
    const idx = src.indexOf(fnName + '(', i);
    if (idx === -1) {
      out.push(src.slice(i));
      break;
    }
    out.push(src.slice(i, idx));
    // balanced-paren scan from the '(' after fnName
    let depth = 0;
    let j = idx + fnName.length;
    for (; j < src.length; j++) {
      if (src[j] === '(') depth++;
      else if (src[j] === ')') {
        depth--;
        if (depth === 0) {
          j++;
          break;
        }
      }
    }
    out.push(' '); // placeholder so surrounding syntax stays scannable
    i = j;
  }
  return out.join('');
}

describe('P2: every admin write goes through the writeAdmin choke point', () => {
  const surfaceFiles = [
    ...walk(join(ROOT, 'src', 'app', 'admin')),
    ...walk(join(ROOT, 'src', 'components', 'admin')),
  ];

  it('admin surface sources contain NO raw write-method fetches (writes use writeAdmin)', () => {
    const offenders: string[] = [];
    for (const f of surfaceFiles) {
      const src = readFileSync(f, 'utf8');
      // Everything inside writeAdmin(...) is sanctioned; scan the rest.
      const outside = stripCallSpans(src, 'writeAdmin');
      // 1. Any remaining write-method literal (fetch/adminFetch/writeAdmin-var tricks).
      outside.split(/\r?\n/).forEach((l, i) => {
        if (WRITE_METHOD_LITERALS.test(l)) offenders.push(`${f}:${i + 1} (write literal outside writeAdmin): ${l.trim().slice(0, 100)}`);
      });
      // 2. Any raw adminFetch/fetch call whose span carries a method — covers
      //    variable-method sites like `const method = editing.id ? 'PUT' : 'POST'`.
      for (const fn of ['adminFetch', 'fetch']) {
        const stripped = src;
        let idx = 0;
        for (;;) {
          const at = stripped.indexOf(fn + '(', idx);
          if (at === -1) break;
          let depth = 0;
          let j = at + fn.length;
          for (; j < stripped.length; j++) {
            if (stripped[j] === '(') depth++;
            else if (stripped[j] === ')') {
              depth--;
              if (depth === 0) break;
            }
          }
          const span = stripped.slice(at, j + 1);
          if (/\bmethod\b/.test(span)) {
            const lineNo = stripped.slice(0, at).split(/\r?\n/).length;
            offenders.push(`${f}:${lineNo} (raw ${fn}() carrying a method — must be writeAdmin): ${span.replace(/\s+/g, ' ').slice(0, 110)}`);
          }
          idx = j + 1;
        }
      }
    }
    // Diagnostic on failure: name every site so the fix is enumerable.
    expect(offenders).toEqual([]);
  });

  it('writeAdmin exists on the helper and AdminShell verifies logout via a gated re-request', async () => {
    const helper = readFileSync(join(ROOT, 'src', 'lib', 'admin-auth-context.tsx'), 'utf8');
    expect(helper).toContain('export async function writeAdmin');

    const shell = readFileSync(join(ROOT, 'src', 'components', 'admin', 'AdminShell.tsx'), 'utf8');
    // Logout must go through logoutAndInvalidateSession (the helper performs
    // the gated re-request with the OLD token — session death is VERIFIED,
    // not inferred from the fetch resolving).
    expect(shell).toContain('logoutAndInvalidateSession');

    // The helper itself must perform the gated re-request probe.
    expect(helper).toContain('/api/admin/build');
    expect(helper).toContain('verified = probe.status === 401 || probe.status === 403');
  });
});

describe('P2: writeAdmin behavior — throws on !ok with the server message, returns data on ok', () => {
  afterEach(() => jest.resetAllMocks());

  it('returns parsed data on 2xx', async () => {
    const fetchMock = jest.fn(async () =>
      new Response(JSON.stringify({ success: true, id: 'x1' }), { status: 200 }));
    (global as any).fetch = fetchMock;
    const { writeAdmin } = await import('@/lib/admin-auth-context');
    const data = await writeAdmin('/api/x', { method: 'POST', body: JSON.stringify({ a: 1 }) });
    expect(data).toEqual({ success: true, id: 'x1' });
    // The Authorization header path goes through adminFetch/getAuthToken.
    const called = fetchMock.mock.calls[0];
    expect(called[0]).toBe('/api/x');
  });

  it('THROWS (never returns) on a 4xx/5xx, carrying the server error message and status', async () => {
    const fetchMock = jest.fn(async () =>
      new Response(JSON.stringify({ error: 'Brand name is required' }), { status: 400 }));
    (global as any).fetch = fetchMock;
    const { writeAdmin, AdminWriteError } = await import('@/lib/admin-auth-context');
    await expect(writeAdmin('/api/x', { method: 'POST', body: '{}' })).rejects.toMatchObject({
      status: 400,
      message: 'Brand name is required',
    });
    expect(AdminWriteError).toBeDefined();
  });

  it('throws a usable message even when the failure body is not JSON (plain-text 500 class)', async () => {
    const fetchMock = jest.fn(async () =>
      new Response('Internal Server Error', { status: 500, headers: { 'content-type': 'text/plain' } }));
    (global as any).fetch = fetchMock;
    const { writeAdmin } = await import('@/lib/admin-auth-context');
    await expect(writeAdmin('/api/x', { method: 'PUT' })).rejects.toMatchObject({ status: 500 });
  });
});
