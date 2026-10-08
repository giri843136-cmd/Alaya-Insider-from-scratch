import { spawnSync } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';

const fileSha = crypto.createHash('sha256').update(fs.readFileSync('src/lib/__tests__/unit-ad-mains-on-homepage.guard.test.ts')).digest('hex');
console.log('SUBJECT_SHA256=' + fileSha);

const MAX = 3;
let okCount = 0;
let lastExit = null;
let lastCombined = '';
for (let i = 1; i <= MAX; i++) {
  const t0 = Date.now();
  const v = spawnSync('npx', ['--no-install', 'jest', '--version'], { encoding: 'utf8', timeout: 45_000, maxBuffer: 2 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'] });
  if (v.status !== 0) {
    console.log('JEST_VERSION_CHECK_FAILED rc=' + v.status + ' stderr=' + (typeof v.stderr === 'string' ? v.stderr.trim() : '') + ' out=' + (typeof v.stdout === 'string' ? v.stdout.trim() : ''));
    process.exit(3);
  }
  console.log('JEST_VERSION_CHECK_OK rc=' + v.status + ' out=' + (typeof v.stdout === 'string' ? v.stdout.trim() : ''));
  const jr = spawnSync('node', ['node_modules/.bin/jest', 'src/lib/__tests__/unit-ad-mains-on-homepage.guard.test.ts', '--no-coverage', '--runInBand', '--testPathIgnorePatterns=node_modules'], {
    cwd: process.cwd(),
    encoding: 'utf8',
    timeout: 300_000,
    maxBuffer: 80 * 1024 * 1024,
    env: Object.assign({}, process.env, { NODE_OPTIONS: '--no-warnings' }),
  });
  const ms = Date.now() - t0;
  const stdoutText = (typeof jr.stdout === 'string' ? jr.stdout : '');
  const stderrText = (typeof jr.stderr === 'string' ? jr.stderr : '');
  const combined = stdoutText + (stderrText ? '\n' + stderrText : '');
  const exitCode = (typeof jr.status === 'number') ? jr.status : -1;
  lastExit = exitCode;
  lastCombined = combined;
  const tailLines = combined.split('\n').filter(Boolean).slice(-6);
  const tail = tailLines.join(' | ');
  const verdict = exitCode === 0 ? 'RUN_OK' : 'RUN_FAIL';
  console.log(`RUN_${i} ${verdict} ${ms}ms  rc=${exitCode}  tail=${tail.replace(/\n/g, ' ')}`);
  if (i === 1) {
    console.log('RUN_1_FULL_BEGIN=' + combined.split('\n').slice(0, 6).join('\n'));
    console.log('RUN_1_FULL_END=' + combined.split('\n').slice(-20).join('\n'));
  }
  if (exitCode !== 0) {
    process.exit(2);
  }
  okCount++;
}
console.log('VERDICT=SOAK_PASS ' + okCount + '/' + MAX + ' runs green on file sha ' + fileSha);
process.exit(0);
