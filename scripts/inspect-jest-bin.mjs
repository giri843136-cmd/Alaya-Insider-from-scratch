import fs from 'fs';

const binPath = process.argv[2] || 'node_modules/.bin/jest';
const raw = fs.readFileSync(binPath, 'utf8');
const head = raw.slice(0, 600);
console.log('JEST_BIN_HEAD=' + JSON.stringify(head));
console.log('JEST_BIN_HAS_RUFIX=' + raw.includes('ruffix'));
console.log('JEST_BIN_HAS_NODE_AT_START=' + /^[#!]?\s*node\b/.test(raw));
console.log('JEST_BIN_CONTAINS_CRLF=' + /\r\n/.test(raw));
console.log('JEST_BIN_FIRST_LINE=' + raw.split('\n')[0]);
