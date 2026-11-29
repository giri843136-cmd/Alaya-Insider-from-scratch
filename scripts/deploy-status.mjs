#!/usr/bin/env node
/**
 * DEPLOY STATUS — "is what I merged actually what is serving?"
 *
 * WHY THIS EXISTS (2026-11-29): main carried two merges that production had
 * never run. `/api/version` said `stale: false`, which is TRUE and useless — it
 * only compares the running process with the build ON DISK. It cannot see that
 * the build on disk is two commits behind main. So the site reported perfect
 * health while a fix sat undeployed, and the only way to notice was to remember
 * what the sha should have been.
 *
 * This script answers the question directly:
 *
 *   servedSha  — the sha compiled into the RUNNING bundle
 *   diskSha    — the sha compiled into the build on disk
 *   HEAD       — the sha of the source in this checkout (what SHOULD be built)
 *   origin/main (when git can fetch) — what the whole pipeline is behind on
 *
 * Verdict is per-column, because "stale" has three different meanings:
 *
 *   SERVING-STALE   the process predates its own build      (restart fixes it)
 *   BUILD-STALE     the build predates the checked-out HEAD (rebuild needed)
 *   DEPLOY-BEHIND   the build predates origin/main          (deploy is stuck)
 *   CURRENT         all three agree
 *
 * Usage:
 *   node scripts/deploy-status.mjs                       # against production
 *   node scripts/deploy-status.mjs --url http://localhost:3000
 *   node scripts/deploy-status.mjs --json                # machine-readable
 *
 * Exit codes: 0 = CURRENT, 1 = anything behind, 2 = could not check.
 * It never mutates anything — read-only by construction.
 */
import { execFileSync } from 'node:child_process';
import process from 'node:process';
import { deployVerdict } from '../src/lib/deploy-status.ts';

const args = process.argv.slice(2);
const urlIndex = args.indexOf('--url');
const BASE = (urlIndex !== -1 ? args[urlIndex + 1] : process.env.ALAYA_VERIFY_URL || 'https://alayainsider.com').replace(/\/+$/, '');
const JSON_OUT = args.includes('--json');

export function git(argsList) {
  try {
    return execFileSync('git', argsList, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

async function main() {
  let payload;
  try {
    const res = await fetch(`${BASE}/api/version`, { cache: 'no-store', headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    payload = await res.json();
  } catch (error) {
    console.error(`[deploy-status] could not read ${BASE}/api/version: ${error?.message || error}`);
    process.exit(2);
  }

  const runtime = payload?.instance?.runtime || {};
  // origin/main is only available when git can reach the remote; a gitless
  // restore simply omits the column rather than failing the check.
  const head = git(['rev-parse', 'HEAD']);
  let mainSha = null;
  try {
    execFileSync('git', ['fetch', '--quiet', 'origin', 'main'], { stdio: 'ignore', timeout: 15_000 });
    mainSha = git(['rev-parse', 'origin/main']);
  } catch {
    mainSha = git(['rev-parse', 'origin/main']); // a previously fetched ref is still useful
  }

  const verdict = deployVerdict({
    servedSha: runtime.servedSha || payload?.sha,
    diskSha: runtime.diskSha || null,
    headSha: head,
    mainSha,
    builtAt: payload?.builtAt,
  });

  if (JSON_OUT) {
    console.log(JSON.stringify({ base: BASE, builtAt: payload?.builtAt, warnings: payload?.warnings ?? [], ...verdict }, null, 2));
  } else {
    console.log(`endpoint   ${BASE}/api/version`);
    console.log(`builtAt    ${payload?.builtAt || '(unknown)'}  ${verdict.builtAgeHours === null ? '' : `(${verdict.builtAgeHours}h ago)`}`);
    console.log(`servedSha  ${verdict.served || '—'}`);
    console.log(`diskSha    ${verdict.disk || '—'}`);
    console.log(`HEAD       ${verdict.head || '— (no git metadata)'}`);
    console.log(`origin/main ${verdict.main || '— (not fetched)'}`);
    console.log(`warnings   ${(payload?.warnings ?? []).length === 0 ? 'none' : JSON.stringify(payload.warnings)}`);
    console.log('');
    if (verdict.state === 'CURRENT') {
      console.log('VERDICT: CURRENT — production is running the tip of main.');
    } else {
      console.log(`VERDICT: ${verdict.state}`);
      for (const reason of verdict.reasons) console.log(`  - ${reason}`);
    }
  }

  process.exit(verdict.state === 'CURRENT' ? 0 : 1);
}

// Only run when invoked directly (tests import the pure function from src/lib).
if (process.argv[1] && process.argv[1].endsWith('deploy-status.mjs')) {
  main();
}
