/**
 * GUARD — a red run must NAME the failing test, not just say "exit code 1".
 *
 * Why this exists: the job log lives on a results-receiver host and the artifacts
 * on an Azure blob host, and both have been unreachable from the environment
 * where failures get fixed. A workflow annotation IS reachable (check-runs API),
 * so `ci.yml` echoes the failures as `::error::` lines. That echo is now the
 * primary debugging surface for CI, which means it has to be correct.
 *
 * It was not. The first version grepped `^(FAIL|  ● )` and GitHub keeps only
 * TEN annotations per step — all ten slots went to `● Console` (the generic
 * console banner Jest prints beside a suite, naming no test), so the red `main`
 * run of 2026-12-10 still told a reader nothing. The echo is pinned here by
 * running the EXACT shell from ci.yml against a synthetic Jest log, so the
 * guarantee is about behaviour, not about the presence of a grep string.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const CI = fs.readFileSync(path.join(process.cwd(), '.github', 'workflows', 'ci.yml'), 'utf8');

const FAILING_LOG = [
  'FAIL src/lib/__tests__/some-suite.test.ts',
  '  ● Console',
  '',
  '    console.log',
  '      noise that names no test',
  '',
  '  ● unit thing › a behaviour that regressed',
  '',
  '    expect(received).toBe(expected)',
  '',
  '  ● Console',
  'PASS src/lib/__tests__/fine.test.ts',
  'FAIL src/lib/__tests__/other.test.ts',
  '  ● other thing › also broken',
  '',
  'Test Suites: 2 failed, 317 passed, 319 of 330 total',
  'Tests:       2 failed, 3037 passed, 3174 total',
  '',
].join('\n');

/** The `if [ "$status" -ne 0 ]` block, dedented, runnable as a script. */
function annotationScript(): string {
  const start = CI.indexOf('          if [ "$status" -ne 0 ]; then');
  const end = CI.indexOf('      - name: Upload test output');
  expect(start).toBeGreaterThan(-1);
  const block = CI.slice(start, end);
  const dedented = block
    .split('\n')
    .map((line) => (line.startsWith(' ' .repeat(10)) ? line.slice(10) : line))
    .join('\n');
  return `set -e\ncd "$(dirname "$0")"\nstatus=1\n${dedented}\n`;
}

function run(script: string, log: string) {
  const dir = fs.mkdtempSync(path.join(process.cwd(), 'tmp-annot-'));
  try {
    fs.mkdirSync(path.join(dir, 'artifacts'));
    fs.writeFileSync(path.join(dir, 'artifacts', 'jest-full.log'), log);
    fs.writeFileSync(path.join(dir, 'run.sh'), script);
    try {
      return { out: execFileSync('bash', ['run.sh'], { cwd: dir, encoding: 'utf8' }), code: 0 };
    } catch (err: any) {
      return { out: String(err.stdout || ''), code: err.status as number };
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

describe('CI failure annotations name the failing tests', () => {
  it('emits the failing SUITES and TEST TITLES, never the console banner', () => {
    const { out, code } = run(annotationScript(), FAILING_LOG);
    expect(code).toBe(1); // the step must still fail
    expect(out).toContain('::error::FAIL src/lib/__tests__/some-suite.test.ts');
    expect(out).toContain('::error::FAIL src/lib/__tests__/other.test.ts');
    expect(out).toContain('::error::FAILED: unit thing');
    expect(out).toContain('::error::FAILED: other thing');
    expect(out).not.toContain('● Console');
    expect(out).not.toContain('::error::PASS');
  });

  it('stays within the ten-annotation cap GitHub silently truncates at', () => {
    const { out } = run(annotationScript(), FAILING_LOG);
    const errors = out.split('\n').filter((l) => l.startsWith('::error::'));
    // One slot is the "failing suites follow" header.
    expect(errors.length).toBeLessThanOrEqual(10);
    expect(errors.length).toBeGreaterThan(1);
  });

  it('keeps the counts, which is the only place the totals appear', () => {
    const { out } = run(annotationScript(), FAILING_LOG);
    expect(out).toMatch(/::warning::Tests:\s+2 failed/);
    expect(out).toMatch(/::warning::Test Suites: 2 failed/);
  });

  it('a green suite never reaches the block (no annotations on success)', () => {
    const script = annotationScript().replace('status=1', 'status=0');
    const { out, code } = run(script, 'PASS everything\nTests: 3037 passed\n');
    expect(code).toBe(0);
    expect(out).toBe('');
  });
});
