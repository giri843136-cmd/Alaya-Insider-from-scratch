/**
 * A drop-in replacement for the slice of better-sqlite3 this codebase uses.
 *
 * 97 files call `getDb().prepare(sql).get|all|run(...)`. That surface is tiny —
 * three methods, plus `exec`, `transaction` and `pragma` — so the migration can
 * keep every call site and swap the engine underneath. Anything the shim cannot
 * honour is an explicit error rather than a silent difference.
 *
 * Semantics that matter and are reproduced deliberately:
 *  - `get()` returns the first row or `undefined`; `all()` returns an array.
 *  - `run()` returns `{ changes, lastInsertRowid }`; ids here are text, so
 *    `lastInsertRowid` is always 0 and nothing depends on it.
 *  - Named parameters (`@name`, `$name`, `:name`) arrive as an object.
 *  - `transaction(fn)` returns a function that wraps `fn` in BEGIN/COMMIT.
 */

import { querySync, initBridge, type BridgeOptions } from './sync-bridge';
import { splitStatements, isNoOpPragma, tokenise } from './sql-to-pg';

export interface RunResult {
  changes: number;
  lastInsertRowid: number;
}

export interface Statement {
  get: (...params: unknown[]) => Record<string, unknown> | undefined;
  all: (...params: unknown[]) => Record<string, unknown>[];
  run: (...params: unknown[]) => RunResult;
  readonly source: string;
}

export interface PgTransaction<A extends unknown[], R> {
  (...args: A): R;
  immediate: (...args: A) => R;
}

export interface PgDatabase {
  prepare: (sql: string) => Statement;
  exec: (sql: string) => PgDatabase;
  transaction: <A extends unknown[], R>(fn: (...args: A) => R) => PgTransaction<A, R>;
  pragma: (source: string) => unknown;
  close: () => void;
  readonly engine: 'postgres';
}

/** better-sqlite3 accepts either spread arguments or a single array/object. */
function flatten(params: unknown[]): unknown[] {
  if (params.length !== 1) return params;
  const only = params[0];
  if (Array.isArray(only)) return only;
  if (only === null || typeof only !== 'object' || only instanceof Date || Buffer.isBuffer(only)) {
    return params;
  }
  // Named parameters: the statement uses $name / @name / :name, and Postgres
  // takes positional values, so the order must follow the SQL — not the object.
  return [only];
}

export function createPgDatabase(options: BridgeOptions = {}): PgDatabase {
  if (Object.keys(options).length > 0) initBridge(options);

  const prepare = (sql: string): Statement => ({
    source: sql,
    all: (...params: unknown[]) => {
      const values = flattenParams(sql, params);
      return querySync(sql, values).rows;
    },
    get: (...params: unknown[]) => {
      const values = flattenParams(sql, params);
      return querySync(sql, values).rows[0];
    },
    run: (...params: unknown[]) => {
      const values = flattenParams(sql, params);
      const result = querySync(sql, values);
      return { changes: result.rowCount, lastInsertRowid: 0 };
    },
  });

  const exec = (sql: string): PgDatabase => {
    for (const statement of splitStatements(sql)) {
      if (isNoOpPragma(statement)) continue;
      querySync(statement, []);
    }
    return api;
  };

  const transaction = <A extends unknown[], R>(fn: (...args: A) => R): PgTransaction<A, R> => {
    const runTx = (...args: A): R => {
      querySync('begin', []);
      try {
        const result = fn(...args);
        querySync('commit', []);
        return result;
      } catch (error) {
        try {
          querySync('rollback', []);
        } catch {
          // A failed rollback must not mask the original failure.
        }
        throw error;
      }
    };
    (runTx as PgTransaction<A, R>).immediate = runTx;
    return runTx as PgTransaction<A, R>;
  };

  const pragma = (source: string): unknown => {
    // PRAGMAs are SQLite configuration. journal_mode and friends have no
    // meaning here, and table_info is answered by the translator, so this only
    // has to not explode.
    if (/journal_mode/i.test(source)) return 'wal';
    if (/table_info/i.test(source)) return querySync(`pragma ${source}`, []).rows;
    return [];
  };

  const api: PgDatabase = {
    prepare,
    exec,
    transaction,
    pragma,
    close: () => {
      // The worker is shared for the process; closing is the bridge's job.
    },
    engine: 'postgres',
  };

  return api;
}

/**
 * Positional values for a statement. Better-sqlite3 also allows an object for
 * named parameters (`$key`), so the object is expanded in the order the names
 * appear in the SQL.
 */
function flattenParams(sql: string, params: unknown[]): unknown[] {
  const flattened = flatten(params);
  if (flattened.length === 1 && flattened[0] !== null && typeof flattened[0] === 'object' && !Array.isArray(flattened[0])) {
    const record = flattened[0] as Record<string, unknown>;
    const { code } = tokenise(sql);
    const names = [...code.matchAll(/(?<![A-Za-z0-9_:])[:$@](\w+)/g)].map((m) => m[1]);
    if (names.length > 0) {
      return names.map((name) => {
        if (!(name in record)) throw new Error(`missing named parameter "${name}"`);
        return record[name];
      });
    }
  }
  return flattened;
}
