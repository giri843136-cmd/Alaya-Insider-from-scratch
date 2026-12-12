import fs from 'fs';
import crypto from 'crypto';

const path = process.argv[2] || 'src/lib/__tests__/unit-ad-mains-on-homepage.guard.test.ts';

const raw = fs.readFileSync(path, 'utf8');
const L = raw.split('\n');

// lines are 1-indexed in the editor; array is 0-indexed
const HEAD = [
  ' * AD4 RED-FIRST, all product-state combinations; ordering asserted by DOM',
  ' * position. AD5 REPORT printed in-suite.',
  ' */',
];
L[24] = HEAD[0];
L[25] = HEAD[1];
L[26] = HEAD[2];

// The source-pin line must end with no CR, and must match the literal in
// src/lib/category-redirects.ts. We want a JS regex literal containing two
// literal backslashes before each slash — in source text that is:
//   /const FASHION_HOME = '\\/category\\/fashion';/
// where each \\ is two backslashes. Build it from a raw template so no
// shell/heredoc escaping layer ever touches the backslashes.
const FASHION_HOME_LITERAL = '\\/category\\/fashion'; // two backslashes each side
const pinLine =
  '      expect(src).toMatch(/const FASHION_HOME = ' +
  `'${FASHION_HOME_LITERAL}';/` +
  ');';
L[531] = pinLine;

const out = L.join('\n') + '\n';
fs.writeFileSync(path, out, 'utf8');

console.log('NEW_SHA256=' + crypto.createHash('sha256').update(out).digest('hex'));
console.log('NEW_FILE_LEN=' + out.length);
console.log('HEAD_L25_JSON=' + JSON.stringify(L[24]));
console.log('HEAD_L26_JSON=' + JSON.stringify(L[25]));
console.log('HEAD_L27_JSON=' + JSON.stringify(L[26]));
console.log('HEAD_L27_HEX=' + Buffer.from(L[26], 'utf8').toString('hex'));
console.log('PIN_L532_JSON=' + JSON.stringify(L[531]));
console.log('PIN_L532_HEX=' + Buffer.from(L[531], 'utf8').toString('hex'));
console.log('PIN_L532_LEN=' + L[531].length);
