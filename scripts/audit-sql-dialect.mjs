#!/usr/bin/env node
/**
 * Extract every SQL string the application hands to `.prepare()` / `.exec()`,
 * then report which SQLite constructs they use.
 *
 *   node scripts/audit-sql-dialect.mjs            # report
 *   node scripts/audit-sql-dialect.mjs --json     # also write the corpus for tests
 *
 * Grepping the source for "random()" counts `Math.random()`; grepping for "||"
 * counts JavaScript. This walks the string literals that actually go to the
 * database, which is the only set that matters.
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve('src');

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__' || entry.name === 'node_modules') continue;
      walk(full, out);
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

/** Read a quoted literal starting at `start` (the quote index). Returns [text, endIndex]. */
function readLiteral(source, start) {
  const quote = source[start];
  let i = start + 1;
  let text = '';
  while (i < source.length) {
    const ch = source[i];
    if (ch === '\\') {
      text += source[i + 1];
      i += 2;
      continue;
    }
    if (ch === quote) return [text, i + 1];
    text += ch;
    i += 1;
  }
  return null;
}

const CALL = /\.(prepare|exec)\(\s*/g;
const records = [];

for (const file of walk(ROOT)) {
  const source = fs.readFileSync(file, 'utf8');
  let match;
  while ((match = CALL.exec(source))) {
    const quoteIndex = match.index + match[0].length;
    const quote = source[quoteIndex];
    if (quote !== "'" && quote !== '"' && quote !== '`') continue;
    const literal = readLiteral(source, quoteIndex);
    if (!literal) continue;
    const [text] = literal;
    // Ignore prose passed to something else that happens to start with a quote.
    if (!/^\s*(select|insert|update|delete|with|pragma|begin|create|alter|drop)\b/i.test(text)) continue;
    const dynamic = /\$\{/.test(text);
    const line = source.slice(0, match.index).split('\n').length;
    records.push({ file: path.relative(process.cwd(), file), line, method: match[1], sql: text, dynamic });
  }
}

// The same statement often appears twice (prepare + exec); identity for stats.
const unique = new Map();
for (const r of records) {
  const key = r.sql.replace(/\s+/g, ' ').trim();
  if (!unique.has(key)) unique.set(key, r);
}

const statements = [...unique.values()];
const staticOnes = statements.filter((s) => !s.dynamic);

const checks = {
  'positional ? placeholders': /\?/,
  'INSERT OR IGNORE': /insert\s+or\s+ignore/i,
  'INSERT OR REPLACE': /insert\s+or\s+replace/i,
  'PRAGMA': /^\s*pragma\b/i,
  'datetime()': /datetime\s*\(/i,
  'date()': /\bdate\s*\(\s*'now'/i,
  'strftime()': /strftime\s*\(/i,
  'IFNULL()': /ifnull\s*\(/i,
  'GROUP_CONCAT()': /group_concat\s*\(/i,
  'case-insensitive LIKE': /\blike\b/i,
  'LIMIT n OFFSET m': /limit\s+\?\s+offset/i,
  'LIMIT m, n': /limit\s+\?[^;]*,\s*\?/i,
  'DELETE … LIMIT': /delete[\s\S]*\blimit\b/i,
  'ON CONFLICT': /on\s+conflict/i,
  'RETURNING': /\breturning\b/i,
  'CAST()': /\bcast\s*\(/i,
  'BEGIN/COMMIT': /^\s*(begin|commit|rollback)\b/i,
  'multi-statement exec': /;[\s\S]*\S/,
  'sqlite_master': /sqlite_master/i,
  'AUTOINCREMENT': /autoincrement/i,
};

console.log(`SQL call sites scanned: ${records.length}`);
console.log(`distinct statements:    ${statements.length} (${staticOnes.length} static, ${statements.length - staticOnes.length} with interpolation)`);
console.log('');
console.log('construct                                  statements');
for (const [label, re] of Object.entries(checks)) {
  const hits = staticOnes.filter((s) => re.test(s.sql));
  if (hits.length > 0) console.log(`${label.padEnd(42)} ${String(hits.length).padStart(4)}`);
}

const pragmas = staticOnes.filter((s) => /^\s*pragma\b/i.test(s.sql)).map((s) => s.sql.trim());
if (pragmas.length) console.log('\ndistinct PRAGMA statements:', [...new Set(pragmas)].join(' | '));

if (process.argv.includes('--json')) {
  const out = path.resolve('src/lib/pg/__tests__/sql-corpus.json');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, `${JSON.stringify(staticOnes.map((s) => s.sql), null, 1)}\n`);
  console.log(`\nwrote ${path.relative(process.cwd(), out)} (${staticOnes.length} statements, for the translator tests)`);
}
