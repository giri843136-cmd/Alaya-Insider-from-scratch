/**
 * Step-4 guard (owner ruling, 2026-09-21): "Success may be quiet; failure may not."
 *
 * THE HISTORY THIS ENCODES: the Add-Product failure that took weeks to trace
 * had one candidate that was never disproven by a human — a toast that
 * dismisses itself in three seconds. The step-3 sweep proved it: 13 separate
 * admin surfaces defined their own 3-second auto-dismissing toast and routed
 * BOTH success and failure through it, so a failed save and a saved product
 * were indistinguishable three seconds later. Worse, several destructive
 * handlers (hero save/delete/settings, product archive, article archive)
 * showed success unconditionally — or nothing at all — on failure.
 *
 * THE FIX SHAPE: one provider (ToastProvider) mounted in AdminShell whose
 * success path auto-dismisses quietly and whose error path is persistent:
 * no timer, survives client-side navigation (state above the pages), a
 * beforeunload guard for full navigations, and a Dismiss button as the only
 * exit. Callers classify explicitly (success vs error); failure messages must
 * name the field or the row.
 *
 * WHY THIS IS A STATIC GUARD: the repo tests in a node environment (no jsdom
 * /RTL), so DOM-level persistence can't be asserted here. Every rule below
 * fails against the pre-fix tree — that is what makes it a guard rather than
 * a description. The persistence itself is structural: the error callback
 * contains no timer, and rule 2 proves no surface reintroduces one.
 */
import fs from 'fs';
import path from 'path';

const ROOT = path.join(__dirname, '..', '..', '..');
const SCAN_DIRS = [path.join(ROOT, 'src', 'app', 'admin'), path.join(ROOT, 'src', 'components', 'admin')];
const PROVIDER = path.join(ROOT, 'src', 'components', 'admin', 'ToastProvider.tsx');

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (entry.name.endsWith('.tsx')) out.push(full);
  }
  return out;
}

function read(p: string): string {
  return fs.readFileSync(p, 'utf8');
}

describe('persistent-failure guard (brand-bug step 4)', () => {
  test('ToastProvider exists and is persistent-by-construction on the error path', () => {
    const src = read(PROVIDER);
    // Errors are marked and announced; successes are not persistent.
    expect(src).toContain('data-persistent');
    expect(src).toContain("role={toast.kind === 'error' ? 'alert' : 'status'}");
    // The ONLY exit from an error is the user's Dismiss click: no timer.
    const errorFn = src.match(/const error = useCallback\(([\s\S]*?)\n  \}, \[\]\);/);
    expect(errorFn).not.toBeNull();
    expect(errorFn![1]).not.toContain('setTimeout');
    // Success stays quiet: auto-dismisses.
    const successFn = src.match(/const success = useCallback\(([\s\S]*?)\n  \}, \[\]\);/);
    expect(successFn).not.toBeNull();
    expect(successFn![1]).toContain('setTimeout');
    // Survives full navigation attempts while an error stands.
    expect(src).toContain("addEventListener('beforeunload'");
    expect(src).toContain('Dismiss');
  });

  test('no admin surface defines its own auto-dismissing toast (the 3-second coffin is banned)', () => {
    const offenders: string[] = [];
    for (const dir of SCAN_DIRS) {
      for (const f of walk(dir)) {
        if (f.endsWith('ToastProvider.tsx')) continue;
        const src = read(f);
        // Any local state cleared by a timer is exactly the failure class:
        // it applies to whatever message was last set, error or success.
        if (/setTimeout\(\(\) => set\w+\(''\)|setTimeout\(\(\) => set\w+\(null\)/.test(src)) {
          offenders.push(path.relative(ROOT, f));
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  test('every admin surface that shows messages draws them from the provider', () => {
    const offenders: string[] = [];
    for (const dir of SCAN_DIRS) {
      for (const f of walk(dir)) {
        if (f.endsWith('ToastProvider.tsx')) continue;
        const src = read(f);
        // A local showToast definition without the provider hook is a surface
        // that predates (or circumvents) the success/failure split.
        if (/const showToast = \(|const \[toast, setToast\]/.test(src) && !src.includes('useToast(')) {
          offenders.push(path.relative(ROOT, f));
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  test('the audited silent-failure handlers have real error branches (fails on pre-fix tree)', () => {
    // Hero: save/delete/settings previously showed nothing or lied on failure.
    const hero = read(path.join(ROOT, 'src', 'app', 'admin', 'hero', 'page.tsx'));
    expect((hero.match(/showToastError\(/g) || []).length).toBeGreaterThanOrEqual(3);
    // Products list: archive must check res.ok before claiming success.
    const products = read(path.join(ROOT, 'src', 'app', 'admin', 'products', 'page.tsx'));
    expect(products).toMatch(/was not archived/);
    // Articles list: the row must stay in the list when the server refused.
    const articles = read(path.join(ROOT, 'src', 'app', 'admin', 'articles', 'page.tsx'));
    expect(articles).toMatch(/still in the list below/);
    // The provider is mounted above every admin page so errors survive navigation.
    const shell = read(path.join(ROOT, 'src', 'components', 'admin', 'AdminShell.tsx'));
    expect(shell).toContain('<ToastProvider>');
  });
});
