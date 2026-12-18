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
});
