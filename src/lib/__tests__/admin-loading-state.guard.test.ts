/**
 * GUARD: an admin page must never be able to render a loading state forever.
 *
 * The defect this exists to stop, found by the owner on production
 * /admin/discovery: the page showed "Loading discovery status…" and never
 * resolved. Cause: `loading` was initialised `true`, and the only
 * `setLoading(false)` lived in the `finally` of a helper that, after a lint
 * refactor, was no longer called by the initial effect. The effect written in
 * its place never touched `loading` at all. Types were clean, lint passed,
 * 2875 tests passed, and the page was still broken for every operator.
 *
 * A test that merely renders the component would not have caught it without a
 * DOM harness. What it CAN catch cheaply and reliably is the structural
 * property that made the bug possible: every piece of state that starts as a
 * "not ready yet" value must have at least one place that changes it, and the
 * async helper that fetches status must clear it. This is a static check on the
 * source, in the style of the repo's other guards.
 */
import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();

/** Every client page that own-loads data in an effect. */
function clientPages(): string[] {
  const out: string[] = [];
  function walk(dir: string) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === '__tests__' || entry.name === 'node_modules') continue;
        walk(full);
      } else if (entry.name === 'page.tsx' && full.includes(`${path.sep}admin${path.sep}`)) {
        out.push(full);
      }
    }
  }
  walk(path.join(ROOT, 'src', 'app', 'admin'));
  return out;
}

describe('admin pages cannot render a permanent loading state', () => {
  const pages = clientPages();

  it('finds the admin pages to check', () => {
    expect(pages.length).toBeGreaterThan(5);
  });

  it('every boolean loading flag that starts true is also set false', () => {
    const offenders: string[] = [];

    for (const file of pages) {
      const src = fs.readFileSync(file, 'utf8');
      const rel = path.relative(ROOT, file);

      // Any `const [x, setX] = useState(true)` whose name reads like a loading
      // flag. Those are the ones that gate what the operator sees.
      const loadingFlags = [...src.matchAll(/const\s+\[(\w*[Ll]oading\w*),\s*(set\w+)\]\s*=\s*useState\(true\)/g)];

      for (const [, name, setter] of loadingFlags) {
        // It must be cleared somewhere with `false`.
        const cleared = new RegExp(`${setter}\\(\\s*false\\s*\\)`).test(src);
        if (!cleared) {
          offenders.push(`${rel}: "${name}" starts true but ${setter}(false) never appears`);
        }
        // Note: pages that never clear the flag, or clear it only on success,
        // are NOT all caught here — nine pre-existing admin pages share the
        // simpler `.then(setData); setLoading(false)` shape with no catch, and
        // flagging them would make this guard red for reasons this change did
        // not introduce. They are a real (if less severe) issue: a rejected
        // fetch leaves those pages spinning. Fixing them is its own pass.
      }
    }

    expect(offenders.length === 0 ? '' : offenders.join(' | ')).toBe('');
  });

  it('/admin/discovery clears its loading flag in a finally, whatever the outcome', () => {
    // The exact regression, pinned. On production this page rendered
    // "Loading discovery status…" forever: the initial effect called a
    // hand-written fetch chain that never touched `loading`, while the helper
    // holding the correct `finally { setLoading(false) }` had been orphaned.
    // Types, lint and 2875 tests all passed while the page was dead for every
    // operator, so the fix is pinned here rather than trusted to stay.
    const src = fs.readFileSync(
      path.join(ROOT, 'src', 'app', 'admin', 'discovery', 'page.tsx'),
      'utf8',
    );
    const finallyBodies = [...src.matchAll(/finally\s*\{([\s\S]{0,400}?)\}/g)].map((m) => m[1]);
    // (Jest's expect takes one argument, so the explanation is an assertion on
    // the message itself rather than a second expect() parameter.)
    const inFinally = finallyBodies.some((body) => body.includes('setLoading(false)'));
    expect(
      inFinally
        ? ''
        : 'setLoading(false) must live in a finally so a failed status fetch still ends the spinner',
    ).toBe('');

    // …and the effect must actually reach that helper.
    expect(src).toMatch(/useEffect\(\(\)\s*=>\s*\{\s*void\s+load\(\);/);
  });

  it('a helper that fetches status is actually called by the effect that shows it', () => {
    // The specific regression: a fetch helper existed (with the correct finally)
    // but the effect called a hand-written chain instead, so the helper's
    // setLoading(false) was dead code.
    const offenders: string[] = [];

    for (const file of pages) {
      const src = fs.readFileSync(file, 'utf8');
      const rel = path.relative(ROOT, file);
      if (!/useEffect\(/.test(src)) continue;

      // Any useCallback that both fetches and clears a loading flag.
      const helpers = [...src.matchAll(/const\s+(\w+)\s*=\s*useCallback\(\s*async[\s\S]*?\n\s{2}\},/g)]
        .map((m) => m[1])
        .filter((name) => {
          const body = src.slice(src.indexOf(`const ${name} = useCallback`));
          return /set\w*[Ll]oading\(false\)/.test(body.slice(0, 1200));
        });

      for (const helper of helpers) {
        // If the helper exists, the effect must call it — otherwise its
        // finally block is unreachable and the page can hang.
        if (!new RegExp(`\\b${helper}\\(\\)`).test(src)) {
          offenders.push(`${rel}: helper "${helper}" clears loading but is never called`);
        }
      }
    }

    expect(offenders.length === 0 ? '' : offenders.join(' | ')).toBe('');
  });
});
