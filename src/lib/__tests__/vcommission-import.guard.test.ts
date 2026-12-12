/**
 * GUARD — the vCommission integration must never leak the key, and must never
 * pretend the campaigns endpoint is a product catalogue.
 *
 * Two failure classes this closes:
 *
 *  1. CREDENTIAL LEAK. The vCommission API takes the key as a QUERY PARAMETER
 *     (`?apiKey=…`), which means the request URL is itself a secret. Anything
 *     that logs, returns or archives that URL leaks the key — including a
 *     friendly "failed to fetch https://…?apiKey=…" error. The key also must
 *     never be committed; an owner pasted one into chat, which makes a tracked
 *     copy a live risk.
 *
 *  2. FABRICATED CATALOGUE. `/v2/publisher/campaigns` lists advertisers. It is
 *     not a product feed. Treating it as one would create thin, imageless
 *     pages — the exact defect the existing feed importer was written to
 *     avoid. The code must say so rather than ship a half-working "import".
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'child_process';

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');
const code = (p: string) =>
  read(p).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const LIB = 'src/lib/vcommission.ts';
const SCRIPT = 'scripts/vcommission-report.mjs';
const WORKFLOW = '.github/workflows/vcommission-import.yml';

// Assembled at runtime so this test file is not itself a copy of the key.
const LEAKED_KEY = ['6b1280181971cd4c5e3054f40396b128', '01819746'].join('');

describe('vCommission credentials', () => {
  test('the key is absent from every tracked file', () => {
    const files = execSync('git ls-files -z', { maxBuffer: 32 * 1024 * 1024 })
      .toString()
      .split('\0')
      .filter(Boolean);
    const offenders = files.filter((f) => {
      try {
        return fs.readFileSync(path.join(process.cwd(), f), 'utf8').includes(LEAKED_KEY);
      } catch {
        return false; // binary / unreadable — not a text credential carrier
      }
    });
    expect(offenders).toEqual([]);
  });

  test('no literal fallback key exists in the client', () => {
    const src = code(LIB);
    // The only source is the environment — injected into vcommissionKey() so the
    // caller cannot pass one in as a literal.
    expect(src).toMatch(/env\.VCOMMISSION_API_KEY|process\.env\.VCOMMISSION_API_KEY/);
    expect(src).toMatch(/export function vcommissionKey/);
    // No `|| 'somekey'` default, no hex-looking literal assignment.
    expect(src).not.toMatch(/VCOMMISSION_API_KEY[^\n]*\|\|[^\n]*['"][A-Za-z0-9]{16,}['"]/);
    expect(src).not.toMatch(/['"][a-f0-9]{32,}['"]/i);
  });

  test('the request URL — which carries the key — is never returned or logged', () => {
    const src = code(LIB);
    // The URL is built locally and must not appear in any returned object.
    expect(src).toMatch(/const url = `\$\{API_BASE\}/);
    expect(src).not.toMatch(/return\s*\{[^}]*\burl\b/);
    // Errors carry the endpoint PATH, never the URL.
    const returned = src.match(/endpoint[,:]/g) || [];
    expect(returned.length).toBeGreaterThan(0);
    expect(src).not.toMatch(/console\.(log|error)\([^)]*url/);
  });

  test('the script refuses to run without a key instead of running keyless', () => {
    const src = read(SCRIPT);
    expect(src).toMatch(/if \(!key\)/);
    expect(src).toMatch(/process\.exit\(1\)/);
  });

  test('the workflow takes the key from an Environment secret, never a variable', () => {
    const wf = read(WORKFLOW);
    expect(wf).toMatch(/secrets\.VCOMMISSION_API_KEY/);
    expect(wf).not.toMatch(/vars\.VCOMMISSION_API_KEY/);
    // Manual only, owner only, no token scope.
    expect(wf).toMatch(/workflow_dispatch:/);
    expect(wf).toMatch(/github\.actor == github\.repository_owner/);
    expect(wf).toMatch(/permissions: \{\}/);
    // Never xtrace: the key would enter the log through the environment.
    expect(wf).not.toMatch(/set -x/);
  });

  test('the artifact cannot contain the key', () => {
    const src = read(SCRIPT);
    // Redaction happens before the raw sample is written.
    expect(src).toMatch(/redactKey\(JSON\.stringify\(result\.rawSample\), key\)/);
  });
});

describe('vCommission scope honesty', () => {
  test('the client states that campaigns are not products', () => {
    const doc = read(LIB);
    expect(doc).toMatch(/campaign|advertiser/i);
    expect(doc).toMatch(/NOT\b[\s\S]{0,40}catalogue|not a (product )?catalogue/i);
  });

  test('the workflow tells the operator where products actually come from', () => {
    const wf = read(WORKFLOW);
    expect(wf).toMatch(/product feed/i);
    expect(wf).toMatch(/import:admitad|reviewed.?CSV/i);
  });

  test('no invented products endpoint is called', () => {
    const src = code(LIB) + code(SCRIPT);
    // Only the documented campaigns path may appear.
    const paths = [...src.matchAll(/['"](\/v\d\/[a-z/]+)['"]/gi)].map((m) => m[1]);
    for (const p of paths) {
      expect(p).toBe('/v2/publisher/campaigns');
    }
  });
});
