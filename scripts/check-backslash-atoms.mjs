import fs from 'fs';
import crypto from 'crypto';

const raw = fs.readFileSync(process.argv[2] || 'src/lib/__tests__/unit-ad-mains-on-homepage.guard.test.ts', 'utf8');
const L = raw.split('\n');
const idx = 532;
console.log('RAW_L' + idx + '=' + JSON.stringify(L[idx - 1]));
console.log('RAW_SHA256=' + crypto.createHash('sha256').update(raw).digest('hex'));

// over-escaped atoms: runs of >=4 backslashes anywhere in the source
const overRE = /\\{4,}/g;
const over = new Set();
let m = overRE.exec(raw);
while (m) {
  over.add(m[0]);
  m = overRE.exec(raw);
}
console.log('RAW_OVER_ESCAPED_ATOMS=' + JSON.stringify([...over]));
