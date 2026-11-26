import fs from 'fs';
import path from 'path';
import { translateSql, isNoOpPragma, splitStatements } from '../sql-to-pg';

/**
 * The corpus is generated from the application itself:
 *   node scripts/audit-sql-dialect.mjs --json
 * so these tests track the real statements rather than examples invented here.
 */
const corpus: string[] = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'sql-corpus.json'), 'utf8'),
);

describe('placeholders', () => {
  it('numbers them in order', () => {
    expect(translateSql('select * from products where slug = ? and status = ?')).toBe(
      'select * from products where slug = $1 and status = $2',
    );
  });

  it('ignores question marks inside literals', () => {
    expect(translateSql("select * from t where note = 'why?' and id = ?")).toBe(
      "select * from t where note = 'why?' and id = $1",
    );
  });

  it('leaves existing $n placeholders alone', () => {
    expect(translateSql('select * from t where id = $1')).toBe('select * from t where id = $1');
  });
});

describe('INSERT OR IGNORE / REPLACE', () => {
  it('turns INSERT OR IGNORE into ON CONFLICT DO NOTHING', () => {
    expect(translateSql('insert or ignore into products (id, slug) values (?, ?)')).toBe(
      'insert into products (id, slug) values ($1, $2) on conflict do nothing',
    );
  });

  it('keeps a trailing semicolon in place', () => {
    expect(translateSql('insert or ignore into t (a) values (?);')).toBe(
      'insert into t (a) values ($1) on conflict do nothing;',
    );
  });

  it('turns INSERT OR REPLACE into an upsert on the primary key', () => {
    expect(
      translateSql('insert or replace into hero_settings (key, value) values (?, ?)', {
        primaryKeys: { hero_settings: ['key'] },
      }),
    ).toBe(
      'insert into hero_settings (key, value) values ($1, $2) on conflict (key) do update set value = excluded.value',
    );
  });

  it('refuses to guess a primary key', () => {
    expect(() => translateSql('insert or replace into hero_settings (key, value) values (?, ?)')).toThrow(
      /primary key/i,
    );
  });

  it('does not double up an existing ON CONFLICT', () => {
    const sql = 'insert or ignore into site_settings (key, value) values (?, ?) on conflict(key) do update set value = excluded.value';
    expect(translateSql(sql)).not.toMatch(/on conflict do nothing/i);
  });
});

describe('SQLite date functions', () => {
  it("turns datetime('now') into the same text timestamp", () => {
    expect(translateSql("update products set updated_at = datetime('now') where id = ?")).toBe(
      "update products set updated_at = to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS') where id = $1",
    );
  });

  it('handles modifiers', () => {
    expect(translateSql("select * from t where at >= datetime('now', '-30 days')")).toBe(
      "select * from t where at >= to_char(now() at time zone 'utc' - interval '30 days', 'YYYY-MM-DD HH24:MI:SS')",
    );
  });

  it("turns date('now') into a date string", () => {
    expect(translateSql("select count(*) from t where date(x) = date('now')")).toBe(
      "select count(*) from t where substr(x, 1, 10) = to_char(now() at time zone 'utc', 'YYYY-MM-DD')",
    );
  });

  it('rewrites strftime with a Postgres format mask', () => {
    expect(translateSql("select strftime('%H', clicked_at) from clicks")).toBe(
      "select to_char((clicked_at)::timestamp, 'HH24') from clicks",
    );
  });

  it('leaves an unrecognised datetime modifier alone rather than emitting nonsense', () => {
    const sql = "select datetime('now', 'localtime')";
    expect(translateSql(sql)).toBe(sql);
  });
});

describe('case-insensitive LIKE', () => {
  it('becomes ILIKE, as SQLite behaved', () => {
    expect(translateSql('select * from products where name like ?')).toBe(
      'select * from products where name ILIKE $1',
    );
  });

  it('includes NOT LIKE', () => {
    expect(translateSql('select * from t where name not like ?')).toBe(
      'select * from t where name not ILIKE $1',
    );
  });

  it('never touches a literal that contains the word', () => {
    expect(translateSql("select * from t where note = 'I LIKE cake'")).toBe(
      "select * from t where note = 'I LIKE cake'",
    );
  });
});

describe('PRAGMA', () => {
  it('answers table_info from information_schema', () => {
    const out = translateSql('PRAGMA table_info(categories)');
    expect(out).toContain('information_schema.columns');
    expect(out).toContain("table_name = 'categories'");
    expect(out).toContain('as pk');
  });

  it('recognises pragmas that have no meaning in Postgres', () => {
    expect(isNoOpPragma('PRAGMA journal_mode = WAL')).toBe(true);
    expect(isNoOpPragma('PRAGMA table_info(x)')).toBe(false);
  });
});

describe('statement splitting', () => {
  it('does not split on a semicolon inside a literal', () => {
    expect(splitStatements("insert into t values ('a;b'); select 1")).toEqual([
      "insert into t values ('a;b')",
      'select 1',
    ]);
  });

  it('does not split inside a dollar-quoted block', () => {
    // The generated schema guards every ADD CONSTRAINT this way; splitting on
    // the semicolons inside would turn one statement into three broken ones.
    const sql = "do $$ begin if not exists (select 1 from pg_constraint where conname = 'x') then alter table t add constraint x foreign key (a) references b (id); end if; end $$;\nselect 1";
    const parts = splitStatements(sql);
    expect(parts).toHaveLength(2);
    expect(parts[0]).toContain('end $$');
    expect(parts[1]).toBe('select 1');
  });

  it('ignores semicolons in comments', () => {
    expect(splitStatements('select 1 -- a; comment\n; select 2')).toEqual([
      'select 1 -- a; comment',
      'select 2',
    ]);
  });
});

describe('the real corpus', () => {
  it('is not empty', () => {
    expect(corpus.length).toBeGreaterThan(300);
  });

  it('translates every statement without throwing', () => {
    const failures: string[] = [];
    for (const sql of corpus) {
      try {
        translateSql(sql, { primaryKeys: { hero_settings: ['key'] } });
      } catch (error) {
        failures.push(`${(error as Error).message} :: ${sql.slice(0, 120)}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it('leaves no SQLite-only construct behind', () => {
    const leftovers: string[] = [];
    for (const sql of corpus) {
      const out = translateSql(sql, { primaryKeys: { hero_settings: ['key'] } });
      if (/insert\s+or\s+(ignore|replace)/i.test(out)) leftovers.push(`INSERT OR :: ${out.slice(0, 90)}`);
      if (/datetime\s*\(\s*'now'/i.test(out)) leftovers.push(`datetime('now') :: ${out.slice(0, 90)}`);
      if (/strftime\s*\(/i.test(out)) leftovers.push(`strftime :: ${out.slice(0, 90)}`);
      if (/\blike\b/i.test(out)) leftovers.push(`LIKE :: ${out.slice(0, 90)}`);
      if (/^\s*pragma\s+table_info/i.test(out)) leftovers.push(`PRAGMA :: ${out.slice(0, 90)}`);
      // Every placeholder must be numbered, and numbering must start at $1.
      if (/(^|[^$])\?/.test(out)) leftovers.push(`bare ? :: ${out.slice(0, 90)}`);
    }
    expect(leftovers).toEqual([]);
  });

  it('numbers placeholders densely and in order for every statement', () => {
    const problems: string[] = [];
    for (const sql of corpus) {
      const out = translateSql(sql, { primaryKeys: { hero_settings: ['key'] } });
      const numbers = [...out.matchAll(/\$(\d+)/g)].map((m) => Number(m[1]));
      numbers.forEach((n, i) => {
        if (n !== i + 1) problems.push(`$${n} at position ${i} :: ${out.slice(0, 80)}`);
      });
    }
    expect(problems).toEqual([]);
  });
});
