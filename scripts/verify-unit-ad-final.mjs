import { spawnSync } from 'child_process';

const jestBin = process.argv[2] || 'node_modules/.bin/jest';
const testFile = 'src/lib/__tests__/unit-ad-mains-on-homepage.guard.test.ts';

const r = spawnSync('node', [jestBin, testFile, '--no-coverage', '--runInBand'], {
  cwd: process.cwd(),
  encoding: 'utf8',
  timeout: 240_000,
  maxBuffer: 60 * 1024 * 1024,
});

const stdout = (typeof r.stdout === 'string' ? r.stdout : '');
const stderr = (typeof r.stderr === 'string' ? r.stderr : '');
const combined = stdout + (stderr ? '\n' + stderr : '');
const rc = (typeof r.status === 'number') ? r.status : -1;

const tailLines = combined.split('\n').filter(Boolean).slice(-12);
const tail = tailLines.join('\n');

console.log('RC=' + rc);
console.log('TAIL=' + tail.replace(/\n/g, '\\n'));
if (rc !== 0) {
  console.log('VERDICT=FAIL');
  process.exit(2);
}
console.log('VERDICT=PASS');
process.exit(0);
