/**
 * GUARD — the deploy fingerprint must never turn a good build into a failed deploy.
 *
 * Owner incident, 2026-11-27: Hostinger builds from a restored source snapshot
 * (`hbuilds/source`) that contains no `.git`. Next.js compiled successfully, then:
 *
 *   [build-marker] FATAL: cannot determine HEAD (Command failed: git rev-parse HEAD).
 *   ERROR: Failed to build the application
 *
 * A finished build was discarded because the build machine had no commit
 * metadata — and, because Hostinger applies environment-variable changes through
 * a successful publish, that also blocked the Supabase backup configuration.
 *
 * The owner's rule (never stamp a sha that could be false) is kept: identity is
 * resolved from git, then from an explicit BUILD_SHA-style variable, and if
 * neither exists the marker records `sha: null` with a reason — the truth —
 * instead of failing the deploy.
 */
import { execFileSync, spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const SCRIPT = path.join(process.cwd(), 'scripts', 'write-build-marker.mjs');

function runWriter(cwd: string, env: Record<string, string> = {}) {
  const cleanEnv = { ...process.env };
  for (const k of ['BUILD_SHA', 'GITHUB_SHA', 'COMMIT_SHA', 'SOURCE_COMMIT', 'VERCEL_GIT_COMMIT_SHA']) {
    delete cleanEnv[k];
  }
  fs.mkdirSync(path.join(cwd, '.next'), { recursive: true });
  // spawnSync, not execFileSync: the "identity unknown" warning goes to stderr and
  // execFileSync only returns stdout on success.
  const result = spawnSync(process.execPath, [SCRIPT], {
    cwd,
    env: { ...cleanEnv, ...env },
    encoding: 'utf8',
  });
  return { code: result.status ?? 1, stdout: `${result.stdout || ''}${result.stderr || ''}`, marker: read(cwd) };
}

function read(cwd: string) {
  try {
    return JSON.parse(fs.readFileSync(path.join(cwd, '.next', 'build-marker.json'), 'utf8'));
  } catch {
    return null;
  }
}

describe('write-build-marker', () => {
  let dirs: string[] = [];
  const tmp = () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-marker-'));
    dirs.push(d);
    return d;
  };

  afterAll(() => {
    for (const d of dirs) {
      try {
        fs.rmSync(d, { recursive: true, force: true });
      } catch {
        /* not there */
      }
    }
  });

  it('inside the repo it stamps the real commit via Git or a verified baked identity', () => {
    const result = runWriter(process.cwd());
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();

    expect(result.code).toBe(0);
    expect(result.marker.sha).toBe(head);
    expect(['git', 'baked-identity']).toContain(result.marker.buildSource);
    if (result.marker.buildSource === 'baked-identity') {
      expect(result.marker.treeVerified).toBe(true);
      expect(result.marker.filesChecked).toBeGreaterThan(0);
      expect(result.marker.treeDigest).toMatch(/^[a-f0-9]{64}$/);
    }
  });

  it("the owner's rule is intact: with no identity and no opt-in the build FAILS", () => {
    const dir = tmp();                       // a plain directory: not a repository
    const result = runWriter(dir);

    expect(result.code).not.toBe(0);         // GUARANTEE 4a, unchanged
    expect(result.marker).toBeNull();
  });

  it('with ALLOW_UNDATED_BUILD=1 it records the truth instead of failing the publish', () => {
    const dir = tmp();
    const result = runWriter(dir, { ALLOW_UNDATED_BUILD: '1' });

    expect(result.code).toBe(0);             // the escape hatch, explicit only
    expect(result.marker.sha).toBeNull();
    expect(result.marker.buildSource).toBe('no-git');
    expect(String(result.marker.reason)).toMatch(/git/i);
    expect(result.marker.builtAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(result.stdout).toMatch(/build identity unknown/i);
  });

  it('accepts an explicit BUILD_SHA when git is unavailable', () => {
    const dir = tmp();
    const sha = 'a'.repeat(40);
    const result = runWriter(dir, { BUILD_SHA: sha });

    expect(result.code).toBe(0);
    expect(result.marker.sha).toBe(sha);
    expect(result.marker.buildSource).toBe('env');
  });

  it('ignores a BUILD_SHA that is not a full commit sha', () => {
    const dir = tmp();
    const result = runWriter(dir, { BUILD_SHA: 'not-a-sha' });

    expect(result.marker).toBeNull();        // never stamps something false — it fails instead
    expect(result.code).not.toBe(0);
  });

  it('a detached HEAD does not abort the deploy either', () => {
    const dir = tmp();
    execFileSync('git', ['init', '-q'], { cwd: dir });
    execFileSync('git', ['config', 'user.email', 'g@example.test'], { cwd: dir });
    execFileSync('git', ['config', 'user.name', 'guard'], { cwd: dir });
    fs.writeFileSync(path.join(dir, 'f.txt'), 'x');
    execFileSync('git', ['add', '.'], { cwd: dir });
    execFileSync('git', ['commit', '-qm', 'one'], { cwd: dir });
    const sha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8' }).trim();
    execFileSync('git', ['checkout', '-q', sha], { cwd: dir });   // detached

    // A detached HEAD must never produce a *false* sha. Either it resolves the real
    // commit, or — with no opt-in — it refuses, exactly as before.
    const strict = runWriter(dir);
    if (strict.marker) expect(strict.marker.sha).toBe(sha);
    else expect(strict.code).not.toBe(0);

    const opted = runWriter(dir, { ALLOW_UNDATED_BUILD: '1' });
    if (opted.marker) expect([sha, null]).toContain(opted.marker.sha);
    expect(opted.code).toBe(0);
  });
});
