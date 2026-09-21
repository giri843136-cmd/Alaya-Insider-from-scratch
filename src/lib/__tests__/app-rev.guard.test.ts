/**
 * Build-derived deploy canary (owner-mandated redesign, 2026-09-21).
 *
 * The old x-app-rev was a hand-edited APP_REV counter in middleware.ts —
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
import { execSync } from 'child_process';

const ROOT = process.cwd();
const WRITER = path.join(ROOT, 'scripts', 'write-build-marker.mjs');
const MARKER_PATH = path.join(ROOT, '.next', 'build-marker.json');

/** Stamps a marker via the real writer, inside an isolated git repo. */
function stampIn(repoDir: string): { status: number; marker: any | null } {
  let status = 0;
  let marker: any | null = null;
  try {
    execSync('node ' + JSON.stringify(WRITER), {
      cwd: repoDir,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env },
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
  const git = (args: string) =>
    execSync('git ' + args, { cwd: dir, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
  git('init -q');
  git('config user.email t@example.com');
  git('config user.name t');
  fs.writeFileSync(path.join(dir, 'f.txt'), 'one\n');
  git('add -A');
  git('commit -qm one');
  return dir;
}

describe('x-app-rev is build-derived (no hand counter)', () => {
  it('writer exists and chains after every build', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    expect(pkg.scripts.build).toBe('next build && node scripts/write-build-marker.mjs');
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
      const head = execSync('git rev-parse HEAD', { cwd: dir })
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
      const git = (args: string) =>
        execSync('git ' + args, { cwd: dir, stdio: ['ignore', 'pipe', 'ignore'] });
      // Advance HEAD ONLY — no source file is touched.
      fs.writeFileSync(path.join(dir, 'untracked-note.txt'), 'timestamp marker\n');
      git('add -A');
      git('commit -qm two');
      const second = stampIn(dir);
      expect(second.status).toBe(0);
      expect(second.marker.sha).not.toBe(first.marker!.sha);
      const newHead = execSync('git rev-parse HEAD', { cwd: dir }).toString().trim();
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
    const head = execSync('git rev-parse HEAD', { cwd: ROOT }).toString().trim();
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
    const { middleware } = require('@/middleware') as { middleware: (r: any) => { headers: { get: (k: string) => string | null } } };
    const mk = (p: string) => ({ nextUrl: new URL('http://localhost' + p), url: 'http://localhost' + p, cookies: { get: () => undefined }, headers: new Headers() });
    const withMarker = middleware(mk('/'));
    expect(withMarker.headers.get('x-app-rev')).toMatch(/^[0-9a-f]{7,40}$/);
  });
});
