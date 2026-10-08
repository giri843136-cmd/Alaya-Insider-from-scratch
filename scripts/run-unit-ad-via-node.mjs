import { spawnSync } from 'child_process';
import path from 'path';
import fs from 'fs';

const repoRoot = process.cwd();
const jestEntry = path.resolve(repoRoot, 'node_modules/jest/bin/jest.js');
if (!fs.existsSync(jestEntry)) {
  console.log('ERR=no_jest_entry_at=' + jestEntry);
  process.exit(3);
}

const testFile = 'src/lib/__tests__/unit-ad-mains-on-homepage.guard.test.ts';
const argv = [jestEntry, testFile, '--no-coverage', '--runInBand'];

const r = spawnSync('node', argv, {
  cwd: repoRoot,
  encoding: 'utf8',
  timeout: 240_000,
  maxBuffer: 80 * 1024 * 1024,
});

const stdout = (typeof r.stdout === 'string' ? r.stdout : '');
const stderr = (typeof r.stderr === 'string' ? r.stderr : '');
const combined = stdout + (stderr ? '\n' + stderr : '');
const rc = (typeof r.status === 'number') ? r.status : -1;

const tailLines = combined.split('\n').filter(Boolean).slice(-14);
const tail = tailLines.join('\n');

console.log('JEST_ENTRY=' + jestEntry);
console.log('RC=' + rc);
console.log('TAIL=' + tail.replace(/\n/g, '\\n'));

if (rc !== 0) {
  console.log('VERDICT=FAIL');
  process.exit(2);
}
console.log('VERDICT=PASS');
process.exit(0);
