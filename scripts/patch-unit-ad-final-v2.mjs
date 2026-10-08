import fs from 'fs';
import crypto from 'crypto';

const path = process.argv[2] || 'src/lib/__tests__/unit-ad-mains-on-homepage.guard.test.ts';

const raw = fs.readFileSync(path, 'utf8');
const lines = raw.split('\n');

// Editor line numbers are 1-based => array is 0-based.
// Line 27 (index 26): must end the AS-4 doc comment block as " */"
lines[26] = String.fromCharCode(0x20, 0x2A, 0x2F);

// Line 532 (index 531): source-pin regex literal containing TWO literal
// backslashes before each slash. Build from char codes:
//   '\''  = 0x27
//   '\\'  = 0x5C
//   '/'   = 0x2F
//   ';'   = 0x3B
//   '('   = 0x28
//   ')'   = 0x29
const SQ = String.fromCharCode(0x27);
const BS = String.fromCharCode(0x5C);
const SL = String.fromCharCode(0x2F);
const SEMI = String.fromCharCode(0x3B);
const LP = String.fromCharCode(0x28);
const RP = String.fromCharCode(0x29);

const FASHION_LITERAL = SQ + BS + BS + SL + 'category' + BS + BS + SL + 'fashion' + SQ;
const PIN_LINE =
  '      expect(src).toMatch(' +
  LP + '/const FASHION_HOME = ' + FASHION_LITERAL + ';/' + RP +
  ');';

lines[531] = PIN_LINE;

const out = lines.join('\n') + '\n';
fs.writeFileSync(path, out, 'utf8');

console.log('NEW_SHA256=' + crypto.createHash('sha256').update(out).digest('hex'));
console.log('FILE_LEN=' + out.length);
console.log('L27_JSON=' + JSON.stringify(lines[26]));
console.log('L27_HEX=' + Buffer.from(lines[26], 'utf8').toString('hex'));
console.log('L532_JSON=' + JSON.stringify(lines[531]));
console.log('L532_HEX=' + Buffer.from(lines[531], 'utf8').toString('hex'));
console.log('L532_LEN=' + lines[531].length);

const pinLines = [];
for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('FASHION_HOME = ')) pinLines.push(i + 1);
}
console.log('FASHION_PIN_LINES=' + JSON.stringify(pinLines));
