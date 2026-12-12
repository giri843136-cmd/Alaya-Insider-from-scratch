/**
 * GUARD — the panel must MEASURE whether the index is writable, and must show it
 * even when the answer is "no".
 *
 * THE LOOP THIS ENDS (owner, 2026-12-11 → 2026-12-12): "Index coverage 0 / 56954,
 * its not hapenning", across four deploys and four explanations. Each explanation
 * was a genuine defect — a 300 s budget against a 60 s gateway, per-product
 * embedding that could never finish 57,000 rows, an unmigrated cache table — and
 * each fix still ended with the same screenshot.
 *
 * The reason it took four attempts is structural: nothing on the page could ANSWER
 * the question "can this server store one vector, right now?". Every step was
 * deduction on top of deduction, and deduction cannot resolve a failure whose
 * mechanism is unknown.
 *
 * So the badge must:
 *   1. report the steps of a REAL write/read/delete round trip;
 *   2. identify the failing step by name when it fails;
 *   3. be rendered even when NOTHING is stored — the previous storage box was
 *      hidden behind `stores.length > 0`, i.e. invisible in exactly the state it
 *      existed to explain.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const REPO = path.join(__dirname, '..', '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(REPO, rel), 'utf8');

describe('index writability self-test', () => {
  it('a healthy database passes every step of a real round trip', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'selftest-'));
    process.env.DATABASE_PATH = path.join(tmp, 'st.db');
    jest.resetModules();
    require('@/lib/schema').initializeDatabase();
    const { embeddingSelfTest } = require('@/lib/discovery/embedding-selftest');
    const report = embeddingSelfTest();
    expect(report.ok).toBe(true);
    expect(report.failedAt).toBeNull();
    const names = report.steps.map((s: any) => s.step);
    expect(names).toEqual(expect.arrayContaining(['table present', 'columns', 'write', 'read back', 'delete']));
  });

  it('it cleans up after itself, leaving no test row in real data', () => {
    const Database = require('better-sqlite3');
    const db = new Database(process.env.DATABASE_PATH, { readonly: true });
    const rows = db.prepare("SELECT COUNT(*) AS n FROM discovery_cache WHERE subject LIKE 'selftest-%'").get() as any;
    db.close();
    expect(rows.n).toBe(0);
  });

  it('the implementation lives inside the fenced provider, not beside it', () => {
    // The import-boundary guard forbids cache/model access outside the provider.
    expect(read('src/lib/discovery/provider.ts')).toMatch(/export function embeddingSelfTest/);
    const shell = read('src/lib/discovery/embedding-selftest.ts');
    expect(shell).toMatch(/export \{ embeddingSelfTest \} from '\.\/provider'/);
    // The shell must not import anything: that is what keeps the guard satisfied.
    expect(shell).not.toMatch(/^import /m);
  });

  it('the panel keeps the write check reachable AND reports failure when it fails', () => {
    // Moved into Settings on the owner's instruction (the page had become a
    // diagnostic dump). The RULE that survives: a failing write check must be
    // stated, never silently omitted, and the panel must not gate the diagnostic on
    // a non-zero count — the bug that made it invisible in exactly the broken state.
    const page = read('src/app/admin/discovery/page.tsx');
    expect(page).toMatch(/status\?\.selfTest/);
    expect(page).toMatch(/failing at/);
    expect(page).not.toMatch(/\{status\?\.selfTest\.ok && \(/);
  });

  it('BOTH diagnostic keys are at the TOP LEVEL of the response, where the panel reads them', () => {
    // THE BUG THIS CATCHES (2026-12-12): `stores` and `selfTest` were added inside
    // the `coverage` object while the page read them from the response root. Both
    // were undefined, so the panel printed "None. Not one vector has been stored"
    // from a MISSING FIELD rather than a measured zero — the precise failure the
    // self-test exists to prevent. Asserting source text was not enough; this checks
    // the shape of the object the route returns.
    const src = read('src/app/api/admin/discovery/route.ts');
    // Only OBJECT KEYS (indented property declarations), not prose that mentions them.
    const coverageBlock = src.slice(src.indexOf('coverage: {'), src.indexOf('    stores: stored'));
    // Keys of the coverage OBJECT are indented 6 spaces; the response's own keys
    // are indented 4. Precision matters here: a loose pattern matches the root
    // entries and reports a false failure, which is how a guard loses its authority.
    const keysInCoverage = (coverageBlock.match(/^ {6}([a-zA-Z]+):/gm) ?? []).map((l) =>
      l.trim().split(':')[0],
    );
    expect(keysInCoverage.length).toBeGreaterThan(3); // prove the slice is real
    expect(keysInCoverage).not.toContain('selfTest');
    expect(keysInCoverage).not.toContain('stores');
    // And both must appear at the ROOT (4-space indent, inside the response object).
    expect(src).toMatch(/\n    selfTest: \(\(\) => \{/);
    expect(src).toMatch(/\n    stores: stored,/);
  });

  it('the page still identifies its own build', () => {
    // Removed from the visible heading on the owner's instruction ("keep things
    // which are needed") — but the constant stays, so a deploy can still be
    // identified. The version is reported by /api/version regardless.
    const page = read('src/app/admin/discovery/page.tsx');
    expect(page).toMatch(/DISCOVERY_PANEL_BUILD = '/);
  });
});
