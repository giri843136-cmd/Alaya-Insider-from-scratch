import fs from 'fs';
import crypto from 'crypto';

const path = process.argv[2] || 'src/lib/__tests__/unit-ad-mains-on-homepage.guard.test.ts';

const raw = fs.readFileSync(path, 'utf8');
const lines = raw.split('\n');

// 1-indexed in editor => 0-indexed in array
lines[26] = ' */';
// FASHION_HOME pin: JS regex literal containing two literal backslashes before
// each slash. In source text that's \\ before each slash → 2 backslashes.
// Build from Unicode escapes so no shell/heredoc layer can touch them.
const backslash = String.fromCharCode(0x5C);
const quote = String.fromCharCode(0x27);
const FASHION_LITERAL = backslash + backslash + '/category' + backslash + backslash + '/fashion';
const pinLine =
  '      expect(src).toMatch(/const FASHION_HOME = ' +
  quote + FASHION_LITERAL + quote + ';/' +
  ');';
lines[531] = pinLine;

const out = lines.join('\n') + '\n';
fs.writeFileSync(path, out, 'utf8');

console.log('NEW_SHA256=' + crypto.createHash('sha256').update(out).digest('hex'));
console.log('FILE_LEN=' + out.length);
console.log('L_27_JSON=' + JSON.stringify(lines[26]));
console.log('L_27_HEX=' + Buffer.from(lines[26], 'utf8').toString('hex'));
console.log('L_532_JSON=' + JSON.stringify(lines[531]));
console.log('L_532_HEX=' + Buffer.from(lines[531], 'utf8').toString('hex'));
console.log('L_532_LEN=' + lines[531].length);
