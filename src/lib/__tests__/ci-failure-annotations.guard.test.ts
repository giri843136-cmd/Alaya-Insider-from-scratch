/**
 * GUARD — a red run must NAME the failing test, not just say "exit code 1".
 *
 * Uses portable `scripts/ci-failure-annotations.mjs` invoked by `.github/workflows/ci.yml`
 * so the same logic runs and is tested on both Windows and Linux without GNU bash/sed.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CI_YML = fs.readFileSync(path.join(process.cwd(), '.github', 'workflows', 'ci.yml'), 'utf8');
const SCRIPT = path.join(process.cwd(), 'scripts', 'ci-failure-annotations.mjs');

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

function run(status: number, log: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tmp-annot-'));
  try {
    const logPath = path.join(dir, 'jest-full.log');
    fs.writeFileSync(logPath, log);
    const res = spawnSync(process.execPath, [SCRIPT, logPath, String(status)], { encoding: 'utf8' });
    return { out: res.stdout || '', code: res.status };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

describe('CI failure annotations name the failing tests', () => {
  it('wires scripts/ci-failure-annotations.mjs cleanly in ci.yml', () => {
    expect(CI_YML).toContain('node scripts/ci-failure-annotations.mjs artifacts/jest-full.log "$status"');
    expect(fs.existsSync(SCRIPT)).toBe(true);
  });

  it('emits the failing SUITES and TEST TITLES, never the console banner', () => {
    const { out, code } = run(1, FAILING_LOG);
    expect(code).toBe(1);
    expect(out).toContain('::error::FAIL src/lib/__tests__/some-suite.test.ts');
    expect(out).toContain('::error::FAIL src/lib/__tests__/other.test.ts');
    expect(out).toContain('::error::FAILED: unit thing');
    expect(out).toContain('::error::FAILED: other thing');
    expect(out).not.toContain('● Console');
    expect(out).not.toContain('::error::PASS');
  });

  it('stays within the ten-annotation cap GitHub silently truncates at', () => {
    const { out } = run(1, FAILING_LOG);
    const errors = out.split(/\r?\n/).filter((l) => l.startsWith('::error::'));
    expect(errors.length).toBeLessThanOrEqual(10);
    expect(errors.length).toBeGreaterThan(1);
  });

  it('keeps the counts, which is the only place the totals appear', () => {
    const { out } = run(1, FAILING_LOG);
    expect(out).toMatch(/::warning::Tests:\s+2 failed/);
    expect(out).toMatch(/::warning::Test Suites: 2 failed/);
  });

  it('a green suite never reaches the block (no annotations on success)', () => {
    const { out, code } = run(0, 'PASS everything\nTests: 3037 passed\n');
    expect(code).toBe(0);
    expect(out).toBe('');
  });
});
