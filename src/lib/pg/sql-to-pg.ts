/**
 * Translate the SQLite dialect this codebase is written in into Postgres.
 *
 * Node-side only (the sync bridge runs it before handing SQL to the worker), so
 * it stays pure and testable: same string in, same string out.
 *
 * The governing rule is that a rewrite must never touch a string literal. A
 * query like `where note = 'I LIKE cake'` must not become 'I ILIKE cake', and a
 * `?` inside quotes is data, not a bind parameter. So literals are lifted out
 * into markers first, every rule runs on code only, and the literals are put
 * back at the end. Placeholders are numbered while the literals are still out,
 * which is also the only way the numbering can be right.
 *
 * Everything here was derived from the statements the application actually
 * sends (`node scripts/audit-sql-dialect.mjs`), not from a general-purpose
 * compatibility table.
 */

export interface TranslateOptions {
  /** table -> primary key columns, needed by INSERT OR REPLACE (SQLite upsert). */
  primaryKeys?: Record<string, string[]>;
}

const MARK = '\u0001';
const TIMESTAMP_TEXT = "to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')";
const DATE_TEXT = "to_char(now() at time zone 'utc', 'YYYY-MM-DD')";

/** Lift quoted literals and quoted identifiers out, remembering their order. */
export function tokenise(sql: string): { code: string; literals: string[] } {
  const literals: string[] = [];
  let code = '';
  let i = 0;
  while (i < sql.length) {
    const ch = sql[i];
    if (ch === "'" || ch === '"') {
      const quote = ch;
      let text = ch;
      i += 1;
      while (i < sql.length) {
        if (sql[i] === quote) {
          // Doubled quote is an escaped quote inside the literal.
          if (sql[i + 1] === quote) {
            text += quote + quote;
            i += 2;
            continue;
          }
          text += quote;
          i += 1;
          break;
        }
        if (sql[i] === '\\' && quote === "'") {
          text += sql[i] + sql[i + 1];
          i += 2;
          continue;
        }
        text += sql[i];
        i += 1;
      }
      code += `${MARK}${literals.length}${MARK}`;
      // SQLite reads "" as an empty string; Postgres reads it as an empty
      // identifier, which is a syntax error. One statement relies on the former.
      literals.push(text === '""' ? "''" : text);
      continue;
    }
    code += ch;
    i += 1;
  }
  return { code, literals };
}

function restore(code: string, literals: string[]): string {
  return code.replace(new RegExp(`${MARK}(\\d+)${MARK}`, 'g'), (_, index) => literals[Number(index)]);
}

/** The unquoted content of a lifted literal, or null if that token is not one. */
function literalValue(literals: string[], index: number): string | null {
  const raw = literals[index];
  if (raw === undefined || !raw.startsWith("'")) return null;
  return raw.slice(1, -1);
}

/** The literal index behind a `n` marker. */
const markerIndex = (token: string): number => Number(token.split(MARK)[1]);

/**
 * SQLite date/time functions folded into the text shape the schema uses.
 * `datetime('now')` -> the same "YYYY-MM-DD HH24:MI:SS" string SQLite produced.
 */
function rewriteDateFunctions(code: string, literals: string[]): string {
  let out = code;

  // strftime('%H', x) -> to_char(x::timestamp, 'HH24'). One statement uses this.
  out = out.replace(
    /strftime\s*\(\s*(\u0001\d+\u0001)\s*,\s*([^\u0001]*?)\s*\)/g,
    (whole, fmtToken: string, arg: string) => {
      const fmt = literalValue(literals, markerIndex(fmtToken));
      if (fmt === null) return whole;
      const pgFormat = fmt
        .replace(/%H/g, 'HH24')
        .replace(/%M/g, 'MI')
        .replace(/%f/g, 'SS.MS')
        .replace(/%S/g, 'SS')
        .replace(/%Y/g, 'YYYY')
        .replace(/%m/g, 'MM')
        .replace(/%d/g, 'DD');
      return `to_char((${arg.trim()})::timestamp, '${pgFormat}')`;
    },
  );

  // datetime('now') and datetime('now', <modifier>) -> the same text timestamp.
  // The modifier is sometimes a literal ("-30 days") and sometimes a bind
  // parameter ('-' || ? || ' days'), so both shapes are handled.
  out = out.replace(
    /datetime\s*\(\s*(\u0001\d+\u0001)\s*(?:,\s*([^()]*?))?\s*\)/g,
    (whole, firstToken: string, rest: string | undefined) => {
      const first = literalValue(literals, markerIndex(firstToken));
      if (first !== 'now') return whole;
      const base = "now() at time zone 'utc'";
      if (!rest || !rest.trim()) return `to_char(${base}, 'YYYY-MM-DD HH24:MI:SS')`;

      const modifierTokens = rest.match(/\u0001\d+\u0001/g) || [];
      const isPlainLiterals = rest.trim() === modifierTokens.join(', ').trim() || modifierTokens.length === 1 && rest.trim() === modifierTokens[0];
      if (isPlainLiterals) {
        let expression = base;
        for (const modifier of modifierTokens) {
          const value = literalValue(literals, markerIndex(modifier));
          if (value === null) return whole;
          const m = /^\s*([+-]?\d+)\s*(day|hour|minute|second|month|year)s?\s*$/i.exec(value);
          if (!m) return whole;
          expression += ` ${Number(m[1]) < 0 ? '-' : '+'} interval '${Math.abs(Number(m[1]))} ${m[2].toLowerCase()}s'`;
        }
        return `to_char(${expression}, 'YYYY-MM-DD HH24:MI:SS')`;
      }

      // Anything else is treated as interval text, which is what every caller
      // produces: a bind parameter holding "-30 days", or '-' || ? || ' days'.
      return `to_char(${base} + (${rest.trim()})::interval, 'YYYY-MM-DD HH24:MI:SS')`;
    },
  );

  // date('now') -> text date; date(x) -> the first ten characters of the text timestamp.
  out = out.replace(/\bdate\s*\(\s*([A-Za-z_][A-Za-z0-9_.]*|\u0001\d+\u0001)\s*\)/g, (whole, arg: string) => {
    if (arg.startsWith(MARK)) {
      const value = literalValue(literals, markerIndex(arg));
      if (value === 'now') return DATE_TEXT;
      if (value !== null) return whole; // some other literal date: leave it alone
    }
    return `substr(${restore(arg, literals)}, 1, 10)`;
  });

  return out;
}

/** `INSERT OR IGNORE` / `INSERT OR REPLACE` -> Postgres conflict clauses. */
function rewriteInsertOr(code: string, literals: string[], options: TranslateOptions): string {
  if (/insert\s+or\s+ignore\s+into/i.test(code)) {
    const head = code.replace(/insert\s+or\s+ignore\s+into/i, 'insert into');
    if (/on\s+conflict/i.test(head)) return head;
    const { body, semicolon } = splitTrailingSemicolon(head);
    return `${body} on conflict do nothing${semicolon}`;
  }

  if (/insert\s+or\s+replace\s+into/i.test(code)) {
    const head = code.replace(/insert\s+or\s+replace\s+into/i, 'insert into');
    if (/on\s+conflict/i.test(head)) return head;
    // Replace semantics need the conflict target; guessing one silently changes
    // behaviour, so an unknown table is a loud failure instead.
    const tableMatch = /insert\s+into\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(([^)]*)\)/i.exec(head);
    if (!tableMatch) return head;
    const table = tableMatch[1].toLowerCase();
    const pk = options.primaryKeys?.[table];
    if (!pk || pk.length === 0) {
      throw new Error(`INSERT OR REPLACE into "${table}" needs its primary key; pass primaryKeys to translateSql()`);
    }
    const columns = tableMatch[2]
      .split(',')
      .map((c) => c.trim().replace(/^"|"$/g, '').toLowerCase())
      .filter(Boolean);
    const updates = columns
      .filter((c) => !pk.includes(c))
      .map((c) => `${c} = excluded.${c}`)
      .join(', ');
    const conflict = `on conflict (${pk.join(', ')}) do ${updates ? `update set ${updates}` : 'nothing'}`;
    const { body, semicolon } = splitTrailingSemicolon(head);
    return `${body} ${conflict}${semicolon}`;
  }

  void literals;
  return code;
}

function splitTrailingSemicolon(sql: string): { body: string; semicolon: string } {
  const trimmed = sql.trimEnd();
  if (trimmed.endsWith(';')) return { body: trimmed.slice(0, -1).trimEnd(), semicolon: ';' };
  return { body: trimmed, semicolon: '' };
}

/**
 * `x IS ?` is SQLite's null-safe equality against a *value*; Postgres reserves
 * IS for NULL/TRUE/FALSE, so it becomes IS [NOT] DISTINCT FROM.
 */
function rewriteIsComparisons(code: string): string {
  return code
    .replace(/\bis\s+not\s+(?!(?:null|true|false)\b)(\?|\u0001\d+\u0001)/gi, 'is distinct from $1')
    .replace(/\bis\s+(?!(?:not|null|true|false|distinct)\b)(\?|\u0001\d+\u0001)/gi, 'is not distinct from $1');
}

/** SQLite exposes an implicit `rowid`; Postgres's physical equivalent is ctid. */
function rewriteRowid(code: string): string {
  return code.replace(/\browid\b/gi, 'ctid');
}

/** SQLite's LIKE ignores ASCII case; Postgres's does not. ILIKE restores it. */
function rewriteLike(code: string): string {
  return code.replace(/\blike\b/gi, 'ILIKE');
}

/** `PRAGMA table_info(t)` -> an information_schema query with SQLite's column shape. */
function rewritePragma(code: string): string | null {
  const match = /^\s*pragma\s+table_info\s*\(\s*([A-Za-z_][A-Za-z0-9_]*)\s*\)\s*;?\s*$/i.exec(code);
  if (!match) return null;
  const table = match[1];
  const literal = `'${table.replace(/'/g, "''")}'`;
  // Same columns a caller of sqlite's pragma expects: cid, name, type, notnull,
  // dflt_value, pk.
  return (
    'select (row_number() over (order by ordinal_position) - 1) as cid, column_name as name, ' +
    'data_type as type, case when is_nullable = \'NO\' then 1 else 0 end as notnull, ' +
    'column_default as dflt_value, ' +
    'case when column_name in (select kcu.column_name from information_schema.table_constraints tc ' +
    'join information_schema.key_column_usage kcu on tc.constraint_name = kcu.constraint_name ' +
    "and tc.table_schema = kcu.table_schema where tc.constraint_type = 'PRIMARY KEY' " +
    `and tc.table_name = ${literal}) then 1 else 0 end as pk ` +
    `from information_schema.columns where table_name = ${literal} order by ordinal_position`
  );
}

/** Translate one statement. Throws when a construct cannot be translated safely. */
export function translateSql(sql: string, options: TranslateOptions = {}): string {
  const { code, literals } = tokenise(sql);

  const pragma = rewritePragma(code);
  let out = pragma ?? code;

  if (!pragma) {
    out = rewriteInsertOr(out, literals, options);
    out = rewriteIsComparisons(out);
    // Number placeholders BEFORE rewriteDateFunctions introduces `:MI:SS` / `::timestamp`
    // and while string literals are still lifted out as markers.
    let index = 0;
    out = out.replace(/\?|(?<![A-Za-z0-9_:])[:$@](\w+)/g, () => `$${++index}`);
    out = rewriteDateFunctions(out, literals);
    out = rewriteLike(out);
    out = rewriteRowid(out);
    // `LIMIT offset, count` is SQLite-only; Postgres spells it the other way round.
    out = out.replace(/limit\s+(\?|\$\d+)\s*,\s*(\?|\$\d+)/gi, (_, offset: string, count: string) => `limit ${count} offset ${offset}`);
  }

  return restore(out, literals);
}

/** True when the statement is a PRAGMA that has no Postgres meaning at all. */
export function isNoOpPragma(sql: string): boolean {
  return /^\s*pragma\s+(?!table_info)/i.test(sql);
}

/** Split a multi-statement script without being fooled by literals or comments. */
export function splitStatements(sql: string): string[] {
  const parts: string[] = [];
  let current = '';
  let i = 0;
  let inSingle = false;
  let inLineComment = false;
  let dollarTag: string | null = null;

  while (i < sql.length) {
    const ch = sql[i];
    // Postgres dollar quoting ($$ … $$, $fn$ … $fn$) hides semicolons, and the
    // schema uses it for the guarded ADD CONSTRAINT blocks.
    if (dollarTag) {
      if (sql.startsWith(dollarTag, i)) {
        current += dollarTag;
        i += dollarTag.length;
        dollarTag = null;
        continue;
      }
      current += ch;
      i += 1;
      continue;
    }
    if (inLineComment) {
      if (ch === '\n') inLineComment = false;
      current += ch;
      i += 1;
      continue;
    }
    if (inSingle) {
      current += ch;
      if (ch === "'" && sql[i + 1] === "'") {
        current += "'";
        i += 2;
        continue;
      }
      if (ch === "'") inSingle = false;
      i += 1;
      continue;
    }
    if (ch === '-' && sql[i + 1] === '-') {
      inLineComment = true;
      current += '--';
      i += 2;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      current += ch;
      i += 1;
      continue;
    }
    if (ch === '$') {
      const tag = /^\$[A-Za-z_0-9]*\$/.exec(sql.slice(i));
      if (tag) {
        dollarTag = tag[0];
        current += dollarTag;
        i += dollarTag.length;
        continue;
      }
    }
    if (ch === ';') {
      if (current.trim()) parts.push(current.trim());
      current = '';
      i += 1;
      continue;
    }
    current += ch;
    i += 1;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}
