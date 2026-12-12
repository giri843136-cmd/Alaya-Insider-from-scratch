import fs from 'fs';
import crypto from 'crypto';

const raw = fs.readFileSync(process.argv[2] || 'src/lib/__tests__/unit-ad-mains-on-homepage.guard.test.ts');
const L = raw.toString('utf8').split('\n');

const pick = [25, 26, 27, 532];
for (const n of pick) {
  const buf = Buffer.from(L[n - 1], 'utf8');
  console.log('LINE_' + n + '_JSON=' + JSON.stringify(L[n - 1]));
  console.log('LINE_' + n + '_HEX=' + buf.toString('hex'));
}
console.log('FILE_SHA256=' + crypto.createHash('sha256').update(raw).digest('hex'));
console.log('FILE_LEN=' + raw.length);
