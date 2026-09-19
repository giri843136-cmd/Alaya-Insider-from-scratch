/**
 * Rollout-window check (owner-mandated, 2026-09-19) — the fact the original
 * TASK 11 attempt was missing, now built in as tested logic.
 *
 * The rule: after pushing, POLL the build marker (GET /api/admin/build →
 * marker.sha) until it matches the pushed sha OR 10 minutes elapse. ONLY a
 * marker-confirmed deploy authorizes cache verification; anything else is
 * reported UNPROVEN, never as a pass.
 *
 * Usage (after pushing the commit whose sha you pass in):
 *   node scripts/verify-rollout.mjs <expected-sha> "<curl-invocation>"
 *
 *   node scripts/verify-rollout.mjs abc1234 \
 *     "curl -s -b /tmp/alaya-cookies.txt https://alayainsider.com/api/admin/build"
 *
 * The curl invocation string is supplied by the operator (it carries the
 * admin session; the repo never stores it). It must print the endpoint's
 * JSON body. Exit codes: 0 = CONFIRMED, 2 = window EXPIRED without match,
 * 1 = transport/usage error.
 */
import { rolloutStatus, rolloutMessage } from '../src/lib/rollout-window.ts';

const expectedSha = process.argv[2];
const curlCommand = process.argv[3];

if (!expectedSha || !curlCommand) {
  console.error('usage: node scripts/verify-rollout.mjs <expected-sha> "<curl-command printing /api/admin/build JSON>"');
  process.exit(1);
}

const WINDOW_MS = 10 * 60 * 1000;
const INTERVAL_MS = 30 * 1000;
const startedAt = Date.now();

let observedSha = null;
let lastError = null;

while (true) {
  try {
    const raw = require('child_process').execSync(curlCommand, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 30_000,
      shell: true,
    });
    const body = JSON.parse(raw);
    observedSha = body?.marker?.sha ?? null;
    lastError = null;
  } catch (err) {
    lastError = err && err.message;
    observedSha = null;
  }

  const status = rolloutStatus({ expectedSha, observedSha, startedAt, now: Date.now(), windowMs: WINDOW_MS });
  console.log(
    `[rollout] ${new Date().toISOString()} status=${status} observed=${observedSha ? observedSha.slice(0, 12) : 'null'}` +
      (lastError ? ` lastError=${lastError}` : ''),
  );

  if (status === 'CONFIRMED') {
    console.log(rolloutMessage(status, { expectedSha, observedSha, startedAt, now: Date.now(), windowMs: WINDOW_MS }));
    process.exit(0);
  }
  if (status === 'EXPIRED') {
    console.log(rolloutMessage(status, { expectedSha, observedSha, startedAt, now: Date.now(), windowMs: WINDOW_MS }));
    process.exit(2);
  }
  await new Promise((resolve) => setTimeout(resolve, INTERVAL_MS));
}
