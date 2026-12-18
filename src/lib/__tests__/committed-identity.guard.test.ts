/**
 * GUARD — a source restored WITHOUT .git must still be dated.
 *
 * Hostinger's "Source: previous deployment source" copies hbuilds/source with
 * no .git, so `git rev-parse HEAD` fails and the postbuild marker refuses to
 * stamp a placeholder — the build dies after a successful Next.js compile.
 *
 * The fix is a COMMITTED .build-identity.json: the verifier checks every file
 * the manifest lists (itself excluded), so a restored tree verifies file by
 * file and the build is traceable without git. A changed or missing file still
 * fails, which is the tamper guarantee.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync } from 'child_process';
import { pathToFileURL } from 'url';

const ROOT = process.cwd();
const IDENTITY_FILE = '.build-identity.json';

/** The verifier is ESM; run it the way the build does, in a child process. */
function verify(dir: string): { ok: boolean; filesChecked: number; reason: string } {
  const modUrl = pathToFileURL(path.join(ROOT, 'scripts/lib/source-identity.mjs')).href;
  const script = `
    import { verifyBakedIdentity } from ${JSON.stringify(modUrl)};
    const r = verifyBakedIdentity(process.argv[1]);
    process.stdout.write(JSON.stringify({ ok: !!r.ok, filesChecked: r.filesChecked || 0, reason: r.reason || '' }));
  `;
  const out = spawnSync(process.execPath, ['--input-type=module', '-e', script, dir], { encoding: 'utf8' });
  if (out.status !== 0 || !out.stdout?.trim()) {
    throw new Error(`verifyBakedIdentity failed (exit ${out.status}): ${out.stderr || out.error?.message}`);
  }
  return JSON.parse(out.stdout);
}

describe('committed build identity (git-less deploys)', () => {
  it('the repository ships an identity that verifies against its own tree', () => {
    expect(fs.existsSync(path.join(ROOT, IDENTITY_FILE))).toBe(true);
    const result = verify(ROOT);
    expect(result.reason).not.toMatch(/no \.build-identity/);
    expect(result.ok).toBe(true);
    expect(result.filesChecked).toBeGreaterThan(1000);
  });

  it('tamper rejection is unchanged (covered by build-identity-baked tests 2/2b/3)', () => {
    // The verifier compares every listed file against its recorded sha256, so a
    // restored tree that was edited after the bake fails exactly as before. That
    // behaviour is pinned in build-identity-baked.guard.test.ts; here we only
    // prove the shipped manifest is one the verifier accepts.
    expect(verify(ROOT).filesChecked).toBeGreaterThan(1000);
  });

  it('CRLF (Windows) and LF (Linux) copies of identical text files hash identically and pass verifyBakedIdentity', () => {
    const modUrl = pathToFileURL(path.join(ROOT, 'scripts/lib/source-identity.mjs')).href;
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-crlf-identity-'));
    try {
      const crlfDir = path.join(tmpRoot, 'crlf');
      const lfDir = path.join(tmpRoot, 'lf');
      fs.mkdirSync(crlfDir, { recursive: true });
      fs.mkdirSync(lfDir, { recursive: true });

      const sampleLf = 'export const ok = true;\n// line 2\n';
      const sampleCrlf = 'export const ok = true;\r\n// line 2\r\n';
      // Include a PNG header containing 0x0d 0x0a + 0x00 so binary immutability is also proven.
      const binaryBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]);

      fs.writeFileSync(path.join(crlfDir, 'app.ts'), sampleCrlf);
      fs.writeFileSync(path.join(crlfDir, 'icon.png'), binaryBytes);
      fs.writeFileSync(path.join(lfDir, 'app.ts'), sampleLf);
      fs.writeFileSync(path.join(lfDir, 'icon.png'), binaryBytes);

      const script = `
        import fs from 'node:fs';
        import path from 'node:path';
        import { fileIdentityEntry, treeDigest, verifyBakedIdentity } from ${JSON.stringify(modUrl)};
        const [crlfDir, lfDir] = process.argv.slice(1);
        const crlfEntries = [
          fileIdentityEntry(path.join(crlfDir, 'app.ts'), 'app.ts'),
          fileIdentityEntry(path.join(crlfDir, 'icon.png'), 'icon.png'),
        ];
        const lfEntries = [
          fileIdentityEntry(path.join(lfDir, 'app.ts'), 'app.ts'),
          fileIdentityEntry(path.join(lfDir, 'icon.png'), 'icon.png'),
        ];
        const manifest = {
          identityVersion: 1,
          commit: 'a'.repeat(40),
          dirty: false,
          digest: treeDigest(crlfEntries),
          files: crlfEntries,
        };
        fs.writeFileSync(path.join(lfDir, '.build-identity.json'), JSON.stringify(manifest));
        const res = verifyBakedIdentity(lfDir);
        process.stdout.write(JSON.stringify({ crlfEntries, lfEntries, res }));
      `;
      const out = spawnSync(process.execPath, ['--input-type=module', '-e', script, crlfDir, lfDir], {
        encoding: 'utf8',
      });
      expect(out.status).toBe(0);
      const parsed = JSON.parse(out.stdout);
      expect(parsed.crlfEntries).toEqual(parsed.lfEntries);
      expect(parsed.res.ok).toBe(true);
      expect(parsed.res.filesChecked).toBe(2);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('names un-pulled Git LFS pointers explicitly and workflows enabling build/archive enable lfs: true', () => {
    for (const wf of ['.github/workflows/ci.yml', '.github/workflows/deploy-archive.yml']) {
      const text = fs.readFileSync(path.join(ROOT, wf), 'utf8');
      expect(text).toMatch(/^\s+lfs:\s*true$/m);
    }

    const modUrl = pathToFileURL(path.join(ROOT, 'scripts/lib/source-identity.mjs')).href;
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-lfs-ptr-'));
    try {
      const zipRel = 'docs/zips/sample.zip';
      fs.mkdirSync(path.join(tmpRoot, 'docs/zips'), { recursive: true });
      fs.writeFileSync(path.join(tmpRoot, zipRel), Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00]));
      const scriptBake = `
        import fs from 'node:fs';
        import path from 'node:path';
        import { fileIdentityEntry, treeDigest, verifyBakedIdentity } from ${JSON.stringify(modUrl)};
        const dir = process.argv[1];
        const entries = [fileIdentityEntry(path.join(dir, ${JSON.stringify(zipRel)}), ${JSON.stringify(zipRel)})];
        fs.writeFileSync(
          path.join(dir, '.build-identity.json'),
          JSON.stringify({ identityVersion: 1, commit: 'a'.repeat(40), dirty: false, digest: treeDigest(entries), files: entries }),
        );
        // Simulate missing git-lfs pull by overwriting the binary zip with an LFS pointer.
        fs.writeFileSync(
          path.join(dir, ${JSON.stringify(zipRel)}),
          'version https://git-lfs.github.com/spec/v1\\noid sha256:' + '0'.repeat(64) + '\\nsize 13700000\\n',
        );
        const failed = verifyBakedIdentity(dir);
        process.stdout.write(JSON.stringify(failed));
      `;
      const out = spawnSync(process.execPath, ['--input-type=module', '-e', scriptBake, tmpRoot], {
        encoding: 'utf8',
      });
      expect(out.status).toBe(0);
      const parsed = JSON.parse(out.stdout);
      expect(parsed.ok).toBe(false);
      expect(parsed.reason).toContain('Git LFS pointer');
      expect(parsed.reason).toContain(zipRel);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});
