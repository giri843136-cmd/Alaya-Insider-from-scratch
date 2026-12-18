/**
 * GUARD — a git-less production build must still be DATED, and never falsely.
 *
 * Owner requirement (2026-11-27): the Hostinger build machine cannot see `.git`
 * (archive deploy, `hbuilds/last-source`), builds must keep a traceable commit
 * identity, and `ALLOW_UNDATED_BUILD=1` must NOT be enabled in production.
 *
 * The answer is a BAKED identity: `scripts/make-deploy-archive.mjs` cuts the
 * commit from a real git checkout and records every tracked file with its size
 * and sha256; the build then RE-HASHES those files before trusting it.
 *
 * What these tests pin, in the order that matters:
 *   1. a verified baked identity dates the build  → buildSource "baked-identity"
 *   2. the tree is verified, not asserted         → tampering FAILS the build
 *   3. a self-inconsistent identity is rejected   → FAILS the build
 *   4. an identity baked from a dirty tree        → FAILS the build
 *   5. a baked identity beats an operator BUILD_SHA (trust order)
 *   6. the archive maker refuses a dirty tree and packs a verifiable identity
 *
 * Failure is always the safe direction: exit non-zero and NO marker, so a build
 * can never be served under a sha it does not have.
 */
import { execFileSync, spawnSync } from 'child_process';
import { createHash } from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';

const WRITER = path.join(process.cwd(), 'scripts', 'write-build-marker.mjs');
const ARCHIVER = path.join(process.cwd(), 'scripts', 'make-deploy-archive.mjs');

/** Same canonical digest the build uses: `path \t sha256 \t size`, sorted. */
function digestOf(entries: { p: string; h: string; s: number }[]) {
  const lines = [...entries]
    .sort((a, b) => (a.p < b.p ? -1 : a.p > b.p ? 1 : 0))
    .map((e) => `${e.p}\t${e.h}\t${e.s}\n`)
    .join('');
  return createHash('sha256').update(lines).digest('hex');
}

function entry(dir: string, rel: string) {
  const buf = fs.readFileSync(path.join(dir, rel));
  return { p: rel, h: createHash('sha256').update(buf).digest('hex'), s: buf.length };
}

/** A plain directory (NO .git) holding a small source tree + baked identity. */
function bakedTree(files: Record<string, string> = { 'src/index.ts': 'export const a = 1;\n', 'README.md': 'hi\n' }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-baked-'));
  for (const [rel, body] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, body);
  }
  writeIdentity(dir, Object.keys(files).map((rel) => entry(dir, rel)));
  return dir;
}

function writeIdentity(dir: string, entries: { p: string; h: string; s: number }[], overrides: Record<string, unknown> = {}) {
  const identity = {
    identityVersion: 1,
    commit: 'b'.repeat(40),
    branch: 'main',
    committedAt: '2026-11-27T09:53:22Z',
    gitTree: 'c'.repeat(40),
    dirty: false,
    fileCount: entries.length,
    totalBytes: entries.reduce((n, e) => n + e.s, 0),
    digest: digestOf(entries),
    files: entries,
    generatedAt: '2026-11-27T10:00:00.000Z',
    generator: 'scripts/make-deploy-archive.mjs',
    ...overrides,
  };
  fs.writeFileSync(path.join(dir, '.build-identity.json'), JSON.stringify(identity, null, 2) + '\n');
  return identity;
}

function runWriter(cwd: string, env: Record<string, string> = {}) {
  const cleanEnv: Record<string, string | undefined> = { ...process.env };
  for (const k of ['BUILD_SHA', 'GITHUB_SHA', 'COMMIT_SHA', 'SOURCE_COMMIT', 'VERCEL_GIT_COMMIT_SHA', 'ALLOW_UNDATED_BUILD']) {
    delete cleanEnv[k];
  }
  fs.mkdirSync(path.join(cwd, '.next'), { recursive: true });
  const result = spawnSync(process.execPath, [WRITER], { cwd, env: { ...cleanEnv, ...env }, encoding: 'utf8' });
  let marker: any = null;
  try {
    marker = JSON.parse(fs.readFileSync(path.join(cwd, '.next', 'build-marker.json'), 'utf8'));
  } catch {
    marker = null;
  }
  return { code: result.status ?? 1, out: `${result.stdout || ''}${result.stderr || ''}`, marker };
}

describe('baked source identity (git-less production builds)', () => {
  const dirs: string[] = [];
  const tmp = () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-ident-'));
    dirs.push(d);
    return d;
  };
  afterAll(() => {
    for (const d of dirs) {
      try {
        fs.rmSync(d, { recursive: true, force: true });
      } catch {
        /* already gone */
      }
    }
  });

  it('1: a VERIFIED baked identity dates the build — no .git, no opt-in', () => {
    const dir = bakedTree();
    const result = runWriter(dir);

    expect(result.code).toBe(0);
    expect(result.marker.sha).toBe('b'.repeat(40));
    expect(result.marker.buildSource).toBe('baked-identity');
    expect(result.marker.treeVerified).toBe(true);
    expect(result.marker.filesChecked).toBe(2);
    expect(result.marker.committedAt).toBe('2026-11-27T09:53:22Z');
    expect(result.out).toMatch(/tree verified over 2 files/);
  });

  it('2: a source file edited after the bake FAILS the build (the sha would be false)', () => {
    const dir = bakedTree();
    fs.writeFileSync(path.join(dir, 'src/index.ts'), 'export const a = 2; // edited after bake\n');
    const result = runWriter(dir);

    expect(result.code).not.toBe(0);
    expect(result.marker).toBeNull();
    expect(result.out).toMatch(/no longer matches \.build-identity\.json/i);
    expect(result.out).toMatch(/src\/index\.ts/);
  });

  it('2b: a file DELETED after the bake also fails', () => {
    const dir = bakedTree();
    fs.rmSync(path.join(dir, 'README.md'));
    const result = runWriter(dir);

    expect(result.code).not.toBe(0);
    expect(result.marker).toBeNull();
    expect(result.out).toMatch(/missing/);
  });

  it('3: an identity whose digest does not match its own file list is rejected', () => {
    const dir = bakedTree();
    const identity = JSON.parse(fs.readFileSync(path.join(dir, '.build-identity.json'), 'utf8'));
    identity.digest = 'd'.repeat(64); // edited by hand, as an attacker would
    fs.writeFileSync(path.join(dir, '.build-identity.json'), JSON.stringify(identity));

    const result = runWriter(dir);
    expect(result.code).not.toBe(0);
    expect(result.marker).toBeNull();
    expect(result.out).toMatch(/internally inconsistent/i);
  });

  it('4: an identity baked from a DIRTY tree is refused', () => {
    const dir = bakedTree();
    const identity = JSON.parse(fs.readFileSync(path.join(dir, '.build-identity.json'), 'utf8'));
    identity.dirty = true;
    fs.writeFileSync(path.join(dir, '.build-identity.json'), JSON.stringify(identity));

    const result = runWriter(dir);
    expect(result.code).not.toBe(0);
    expect(result.marker).toBeNull();
    expect(result.out).toMatch(/DIRTY tree/i);
  });

  it('5: trust order — a verified baked identity beats an operator BUILD_SHA', () => {
    const dir = bakedTree();
    const result = runWriter(dir, { BUILD_SHA: 'e'.repeat(40) });

    expect(result.code).toBe(0);
    expect(result.marker.sha).toBe('b'.repeat(40)); // the baked commit, not the assertion
    expect(result.marker.buildSource).toBe('baked-identity');
  });

  it('6: no identity at all still fails, exactly as before (GUARANTEE 4a intact)', () => {
    const dir = tmp();
    const result = runWriter(dir);

    expect(result.code).not.toBe(0);
    expect(result.marker).toBeNull();
    expect(result.out).toMatch(/FATAL: cannot determine HEAD/);
    expect(result.out).toMatch(/NOT for production use/);
  });
});

describe('make-deploy-archive', () => {
  const dirs: string[] = [];
  const tmp = () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-archive-'));
    dirs.push(d);
    return d;
  };
  afterAll(() => {
    for (const d of dirs) {
      try {
        fs.rmSync(d, { recursive: true, force: true });
      } catch {
        /* already gone */
      }
    }
  });

  function repo() {
    const dir = tmp();
    const git = (args: string[]) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' });
    git(['init', '-q']);
    git(['config', 'user.email', 'g@example.test']);
    git(['config', 'user.name', 'guard']);
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'src', 'a.ts'), 'export const a = 1;\n');
    fs.writeFileSync(path.join(dir, 'package.json'), '{"name":"fixture"}\n');
    git(['add', '-A']);
    git(['commit', '-qm', 'fixture']);
    return dir;
  }

  const archiver = (args: string[]) => spawnSync(process.execPath, [ARCHIVER, ...args], { encoding: 'utf8' });

  it('refuses a dirty tracked tree instead of baking a sha that would be a guess', () => {
    const dir = repo();
    fs.writeFileSync(path.join(dir, 'src', 'a.ts'), 'export const a = 2;\n');
    const result = archiver(['--root', dir, '--out', path.join(dir, 'out.tar.gz')]);

    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/REFUSED/);
    expect(result.stderr).toMatch(/uncommitted changes/);
    expect(fs.existsSync(path.join(dir, '.build-identity.json'))).toBe(false);
  });

  it('packs a clean tree with a baked, verified identity — and ships no database', () => {
    const dir = repo();
    const out = path.join(tmp(), 'deploy.tar.gz');
    const result = archiver(['--root', dir, '--out', out]);

    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/PACKED/);

    // The identity file is inside the archive, and it names the real commit.
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8' }).trim();
    const listed = execFileSync('tar', ['-tzf', out], { encoding: 'utf8' }).split(/\r?\n/).filter(Boolean);
    expect(listed).toContain('.build-identity.json');
    expect(listed).toContain('src/a.ts');
    expect(listed.some((f) => /(^|\/)data\/.*\.db$/.test(f))).toBe(false);

    const baked = JSON.parse(fs.readFileSync(path.join(dir, '.build-identity.json'), 'utf8'));
    expect(baked.commit).toBe(head);
    expect(baked.dirty).toBe(false);
    expect(baked.digest).toBe(digestOf(baked.files));

    // And the writer accepts that identity in a git-less copy of the same tree.
    const extracted = tmp();
    execFileSync('tar', ['-xzf', out, '-C', extracted]);
    const markerRun = runWriter(extracted);
    expect(markerRun.code).toBe(0);
    expect(markerRun.marker.sha).toBe(head);
    expect(markerRun.marker.buildSource).toBe('baked-identity');
  });
});
