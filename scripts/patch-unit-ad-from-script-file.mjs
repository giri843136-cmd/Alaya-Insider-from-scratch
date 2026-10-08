import fs from 'fs';
import crypto from 'crypto';

const path = process.argv[2] || 'src/lib/__tests__/unit-ad-mains-on-homepage.guard.test.ts';

const raw = fs.readFileSync(path, 'utf8');
const lines = raw.split('\n');

// Editor line 532 = array index 531.
// Known-good source text for the pin MUST be:
//   expect(src).toMatch(/const FASHION_HOME = '\\/category\\/fashion';/);
// where each `\\` in the displayed source is TWO literal backslashes (U+005C)
// immediately before a slash (U+002F).
//
// Build the FASHION_LITERAL value from char codes to avoid any shell/heredoc
// /node eval-layer escaping touching the backslashes:
const SQ = String.fromCharCode(0x27);   // '
const BS = String.fromCharCode(0x5C);   // \
const SL = String.fromCharCode(0x2F);   // /
const SEMI = String.fromCharCode(0x3B); // ;
const LP = String.fromCharCode(0x28);   // (
const RP = String.fromCharCode(0x29);   // )

const FASHION_LITERAL = SQ + BS + BS + SL + 'category' + BS + BS + SL + 'fashion' + SQ;

// The line as it must appear in the file:
const PIN_LINE =
  '      expect(src).toMatch(' +
  LP + '/const FASHION_HOME = ' + FASHION_LITERAL + ';/' + RP +
  ');';

lines[531] = PIN_LINE;

const out = lines.join('\n') + '\n';
fs.writeFileSync(path, out, 'utf8');

console.log('NEW_SHA256=' + crypto.createHash('sha256').update(out).digest('hex'));
console.log('FILE_LEN=' + out.length);
console.log('L532_JSON=' + JSON.stringify(lines[531]));
console.log('L532_HEX=' + Buffer.from(lines[531], 'utf8').toString('hex'));
console.log('L532_LEN=' + lines[531].length);
const FASHION_PIN_INDICES = [];
for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('FASHION_HOME = ')) FASHION_PIN_INDICES.push(i + 1);
}
console.log('FASHION_PIN_LINES=' + JSON.stringify(FASHION_PIN_INDICES));
