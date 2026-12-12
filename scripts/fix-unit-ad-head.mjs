import fs from 'fs';
import crypto from 'crypto';

const path = process.argv[2] || 'src/lib/__tests__/unit-ad-mains-on-homepage.guard.test.ts';
const raw = fs.readFileSync(path, 'utf8');
const L = raw.split('\n');

// the file currently has three leading-space comment lines 25/26/27:
//   L[24] = ' * AD4 RED-FIRST ...'
//   L[25] = ' * position. AD5 ...'
//   L[26] = ' */'
// In the raw bytes those three lines end with LF and then L[27]='import Database...'.
// We write back exactly those three lines verbatim (no change) so the file stays LF-only.

L[24] = ' * AD4 RED-FIRST, all product-state combinations; ordering asserted by DOM';
L[25] = ' * position. AD5 REPORT printed in-suite.';
L[26] = ' */';

const out = L.join('\n') + '\n';
fs.writeFileSync(path, out, 'utf8');
console.log('NEW_SHA256=' + crypto.createHash('sha256').update(out).digest('hex'));
console.log('NEW_FILE_LEN=' + out.length);
console.log('L25_OUT=' + JSON.stringify(L[24]));
console.log('L26_OUT=' + JSON.stringify(L[25]));
console.log('L27_OUT=' + JSON.stringify(L[26]));
console.log('L28_OUT=' + JSON.stringify(L[27]));
