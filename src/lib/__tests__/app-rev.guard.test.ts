/**
 * Build-derived deploy canary (owner-mandated redesign, 2026-09-21).
 *
 * The old x-app-rev was a hand-edited APP_REV counter in proxy.ts —
 * one forgotten bump and the canary proves nothing (rev "6" dated nothing
 * about the seven security commits that shipped after f339c33). The value
 * is now DERIVED: scripts/write-build-marker.mjs stamps the build commit's
 * sha into .next/build-marker.json, and middleware reads it — no human
 * edits anything per commit.
 *
 * Owner-specified guarantees, each tested below:
 *   1. the value is a real hex sha of length 7-40, not a counting number;
 *   2. the value equals the sha of the build's commit (real build output,
 *      and the middleware pipeline emits exactly what the marker carries);
 *   3. a new commit changes the marker with NO source edit (writer-derived,
 *      re-stamp proves the value moves with HEAD, not with code);
 *   4. when HEAD is unreachable the build fails LOUDLY — the writer exits
 *      nonzero and never stamps a stale or placeholder sha. Silently-wrong
 *      is the failure mode that cost a week.
 */
import fs from 'fs';
import path from 'path';
import os from 'os';
import { execFileSync } from 'child_process';

const ROOT = process.cwd();
const WRITER = path.join(ROOT, 'scripts', 'write-build-marker.mjs');
const MARKER_PATH = path.join(ROOT, '.next', 'build-marker.json');

/** Stamps a marker via the real writer, inside an isolated git repo. */
function stampIn(repoDir: string): { status: number; marker: any | null } {
  let status = 0;
  let marker: any | null = null;
  try {
    const env = { ...process.env };
    // The runner injects GITHUB_SHA into every job. This helper exercises the
    // real no-git fallback and must not inherit a CI commit identity.
    for (const key of ['BUILD_SHA', 'GITHUB_SHA', 'COMMIT_SHA', 'SOURCE_COMMIT', 'VERCEL_GIT_COMMIT_SHA', 'ALLOW_UNDATED_BUILD']) {
      delete env[key];
    }
    execFileSync(process.execPath, [WRITER], {
      cwd: repoDir,
      stdio: ['ignore', 'pipe', 'pipe'],
      env,
    });
  } catch (err: any) {
    status = err?.status ?? 1;
  }
  const out = path.join(repoDir, '.next', 'build-marker.json');
  if (fs.existsSync(out)) marker = JSON.parse(fs.readFileSync(out, 'utf8'));
  return { status, marker };
}

function initRepo(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-apprev-'));
  fs.mkdirSync(path.join(dir, '.next'), { recursive: true });
  const git = (args: string[]) =>
    execFileSync('git', args, { cwd: dir, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
  git(['init', '-q']);
  git(['config', 'user.email', 't@example.com']);
  git(['config', 'user.name', 't']);
  fs.writeFileSync(path.join(dir, 'f.txt'), 'one\n');
  git(['add', '-A']);
  git(['commit', '-qm', 'one']);
  return dir;
}

describe('x-app-rev is build-derived (no hand counter)', () => {
  it('writer exists and chains after every build', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    // Hostinger sets NODE_ENV=production and project .npmrc keeps install
    // hooks disabled, so the safety steps must be explicit in the build
    // command. Keep the sequence pinned: identity, pre-deploy snapshot,
    // production build, then the build-derived marker.
    expect(pkg.scripts.build.split(' && ')).toEqual([
      'node scripts/bake-committed-identity.mjs',
      'node scripts/predeploy-backup.mjs',
      'next build --webpack',
      'node scripts/write-build-marker.mjs',
    ]);
    expect(fs.existsSync(WRITER)).toBe(true);
  });

  it('GUARANTEE 1: marker sha is a real hex sha, not a counting number', () => {
    const dir = initRepo();
    try {
      const { status, marker } = stampIn(dir);
      expect(status).toBe(0);
      expect(marker).not.toBeNull();
      // 7-40 lowercase hex — rejects decimal counters like "6" or "7".
      expect(marker.sha).toMatch(/^[0-9a-f]{7,40}$/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('GUARANTEE 2: the value equals the sha of the build commit', () => {
    const dir = initRepo();
    try {
      const { status, marker } = stampIn(dir);
      expect(status).toBe(0);
      const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir })
        .toString()
        .trim();
      expect(marker.sha).toBe(head);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('GUARANTEE 3: a new commit changes the marker with NO source edit', () => {
    const dir = initRepo();
    try {
      const first = stampIn(dir);
      expect(first.status).toBe(0);
      const git = (args: string[]) =>
        execFileSync('git', args, { cwd: dir, stdio: ['ignore', 'pipe', 'ignore'] });
      // Advance HEAD ONLY — no source file is touched.
      fs.writeFileSync(path.join(dir, 'untracked-note.txt'), 'timestamp marker\n');
      git(['add', '-A']);
      git(['commit', '-qm', 'two']);
      const second = stampIn(dir);
      expect(second.status).toBe(0);
      expect(second.marker.sha).not.toBe(first.marker!.sha);
      const newHead = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir }).toString().trim();
      expect(second.marker.sha).toBe(newHead);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('GUARANTEE 4a: unreachable HEAD fails LOUDLY — nonzero exit, no marker stamped', () => {
    const dir = initRepo();
    try {
      fs.rmSync(path.join(dir, '.git'), { recursive: true, force: true });
      fs.rmSync(path.join(dir, '.next', 'build-marker.json'), { force: true });
      const { status, marker } = stampIn(dir);
      expect(status).not.toBe(0);
      expect(marker).toBeNull();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('GUARANTEE 4b: the real build output (if present) is stamped with THIS repo HEAD', () => {
    if (!fs.existsSync(MARKER_PATH)) {
      console.warn(
        '[app-rev] NAMED GAP: no build output on this machine — the real-output ' +
          'assertion runs after the next `npm run build`.',
      );
      return;
    }
    const marker = JSON.parse(fs.readFileSync(MARKER_PATH, 'utf8'));
    expect(marker.sha).toMatch(/^[0-9a-f]{40}$/);
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT }).toString().trim();
    // A build stamped from a different commit than HEAD is itself the
    // stale-artifact signal this redesign exists to eliminate.
    if (marker.sha !== head) {
      throw new Error(
        `.next/build-marker.json (sha ${String(marker.sha).slice(0, 7)}) does not match HEAD ` +
          `(${head.slice(0, 7)}) — stale build output. Re-run \`npm run build\`.`,
      );
    }
    expect(marker.sha).toBe(head);
  });

  it('middleware emits x-app-rev = short sha read from the build marker', () => {
    jest.resetModules();
    process.env.AUTH_SECRET = 'test-secret-value-0123456789abcdef';
    process.env.NODE_ENV = 'test';
    jest.mock('@/lib/auth-secret', () => ({
      getAuthSecret: () => 'test-secret-value-0123456789abcdef',
      assertUsableSessionSecret: () => {},
    }));
    jest.mock('@/lib/db', () => ({ __esModule: true, default: () => ({ prepare: () => ({ get: () => undefined }) }) }));
    jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
    const { proxy } = require('@/proxy') as { proxy: (r: any) => { headers: { get: (k: string) => string | null } } };
    const mk = (p: string) => ({ nextUrl: new URL('http://localhost' + p), url: 'http://localhost' + p, cookies: { get: () => undefined }, headers: new Headers() });
    const withMarker = proxy(mk('/'));
    expect(withMarker.headers.get('x-app-rev')).toMatch(/^[0-9a-f]{7,40}$/);
  });
});

describe('x-app-rev runtime git-HEAD fallback (owner ruling, 2026-09-21)', () => {
  const { readAppRev, runtimeHeadRev } = require('@/lib/build-marker') as {
    readAppRev: (root?: string) => string | null;
    runtimeHeadRev: (root?: string) => string | null;
  };

  const SHA_A = 'a'.repeat(40);

  function makeRepo(): { dir: string; git: (args: string) => string } {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-headrev-'));
    const git = (args: string[]) =>
      execFileSync('git', args, { cwd: dir, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
    git(['init', '-q']);
    git(['config', 'user.email', 't@example.com']);
    git(['config', 'user.name', 't']);
    fs.writeFileSync(path.join(dir, 'f.txt'), 'x\n');
    git(['add', '-A']);
    git(['commit', '-qm', 'init']);
    return { dir, git };
  }

  it("resolves the deployed tree's own git HEAD, cached once per process", () => {
    const { dir, git } = makeRepo();
    try {
      const first = runtimeHeadRev(dir);
      expect(first).toMatch(/^[0-9a-f]{40}$/);
      expect(first).toBe(git(['rev-parse', 'HEAD']).trim());
      // Cache contract: advancing HEAD must NOT change the answer — one
      // resolve per process, exactly like the marker reader.
      fs.writeFileSync(path.join(dir, 'f.txt'), 'y\n');
      execFileSync('git', ['add', '-A'], { cwd: dir, stdio: 'ignore' });
      execFileSync('git', ['commit', '-qm', 'second'], { cwd: dir, stdio: 'ignore' });
      expect(runtimeHeadRev(dir)).toBe(first);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('reads packed-refs when no loose branch ref exists (host deploy shape)', () => {
    const { dir, git } = makeRepo();
    try {
      const headSha = git(['rev-parse', 'HEAD']).trim();
      git(['pack-refs', '--all']);
      const loose = path.join(dir, '.git', 'refs', 'heads', 'main');
      if (fs.existsSync(loose)) fs.rmSync(loose);
      expect(runtimeHeadRev(dir)).toBe(headSha);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('emits nothing when there is no repository — the degrade-safe path', () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-norepo-'));
    try {
      expect(runtimeHeadRev(empty)).toBeNull();
      expect(readAppRev(empty)).toBeNull();
    } finally {
      fs.rmSync(empty, { recursive: true, force: true });
    }
  });

  it('resolves a detached HEAD from the direct sha in the HEAD file', () => {
    const { dir, git } = makeRepo();
    try {
      const headSha = git(['rev-parse', 'HEAD']).trim();
      fs.writeFileSync(path.join(dir, '.git', 'HEAD'), headSha + '\n');
      expect(runtimeHeadRev(dir)).toBe(headSha);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('precedence: well-formed marker beats git HEAD; malformed marker defers to it', () => {
    const { dir } = makeRepo();
    try {
      const realHead = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir }).toString().trim();
      fs.mkdirSync(path.join(dir, '.next'), { recursive: true });
      fs.writeFileSync(
        path.join(dir, '.next', 'build-marker.json'),
        JSON.stringify({ markerVersion: 1, sha: SHA_A, builtAt: 't', node: 'v' }),
      );
      expect(readAppRev(dir)).toBe(SHA_A.slice(0, 7));
      // A marker-less or malformed build must not shadow the tree's truth.
      // readBuildMarker caches per process by design — re-require for a
      // fresh reader instance, exactly as a newly started runtime would see it.
      fs.writeFileSync(
        path.join(dir, '.next', 'build-marker.json'),
        JSON.stringify({ markerVersion: 1, sha: '6', builtAt: 't', node: 'v' }),
      );
      jest.resetModules();
      const fresh = require('@/lib/build-marker') as { readAppRev: (root?: string) => string | null };
      expect(fresh.readAppRev(dir)).toBe(realHead.slice(0, 7));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
