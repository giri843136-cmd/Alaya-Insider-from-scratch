import fs from 'fs';
import crypto from 'crypto';

const raw = fs.readFileSync(process.argv[2], 'utf8');

// 1) normalize line endings to LF
const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

// 2) reveal the OVER-ESCAPED atoms (runs of >=4 backslashes in the source)
const overEscapedRE = /\\{4,}/g;
const over = new Set();
let m = overEscapedRE.exec(normalized);
while (m) {
  over.add(m[0]);
  m = overEscapedRE.exec(normalized);
}

// 3) apply the targeted unescape: collapse runs of >=4 backslashes that
// immediately precede a forward slash down to exactly two backslashes.
// The FASHION_HOME pin line wants two literal backslashes inside a JS regex
// literal:  /const FASHION_HOME = '\\/category\\/fashion';/
// which in the source text is:  ... '\\\\/category\\\\/fashion' ...
// i.e. exactly two backslashes immediately before each slash. Anything
// longer (4,6,...) is an artifact and must be collapsed to two.
function unescapeOverEscaped(text) {
  return text.replace(/(?<!\\)(?:\\\\){2,}(?=\/)/g, '\\\\');
}

const repaired = unescapeOverEscaped(normalized);

const outPath = process.argv[3] || process.argv[2];
fs.writeFileSync(outPath, repaired, 'utf8');

const L = repaired.split('\n');
const idx = parseInt(process.argv[4], 10);
console.log('REPAIRED_L' + idx + '=' + JSON.stringify(L[idx - 1]));
console.log('REPAIRED_SHA256=' + crypto.createHash('sha256').update(repaired).digest('hex'));
console.log('OVER_ESCAPED_ATOMS_BEFORE=' + JSON.stringify([...over]));
console.log('TARGET_LINE_CONTENT=' + JSON.stringify(L[idx - 1]));
