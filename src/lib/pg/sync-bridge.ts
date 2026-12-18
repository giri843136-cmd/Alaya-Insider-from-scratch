/**
 * A synchronous Postgres call from a thread that cannot await.
 *
 * The whole application is written against better-sqlite3, which is synchronous:
 * `db.prepare(sql).get(id)` returns a row, not a promise, and 1,508 call sites
 * depend on that. Postgres drivers are async-only, so the only way to keep those
 * call sites is to run the driver in a worker thread and block the caller on a
 * SharedArrayBuffer until the answer arrives.
 *
 * The cost is honest and bounded: one query in flight per process, and the event
 * loop waits for the round trip — exactly the concurrency model better-sqlite3
 * had, only now the "disk" is a network. That is a deliberate migration
 * strategy, not an end state; see db/postgres/README.md.
 *
 * The worker source is a string rather than a file so it needs no path
 * resolution: no `__dirname` in ESM, no `import.meta` in CJS, no bundler
 * rewriting. It is small enough to keep in one place, next to the protocol.
 */

import { Worker } from 'node:worker_threads';
import { translateSql } from './sql-to-pg';

const HEADER_INTS = 8;
const HEADER_BYTES = HEADER_INTS * 4;
const DEFAULT_BUFFER_BYTES = 8 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 30_000;

/**
 * Worker: receives {seq, sql, params}, resolves against Postgres or PGlite,
 * writes the JSON reply into the shared buffer and wakes the waiting thread.
 */
const WORKER_SOURCE = `
const { parentPort, workerData } = require('node:worker_threads');
const { TextEncoder } = require('node:util');

const encoder = new TextEncoder();
let run = null;

async function init() {
  if (workerData.mode === 'pglite') {
    const { PGlite } = require('@electric-sql/pglite');
    const db = await PGlite.create(workerData.pglitePath || undefined);
    run = (sql, params) => db.query(sql, params);
    return;
  }
  const pg = require('pg');
  // int8 arrives as a string by default; the app has always seen numbers.
  pg.types.setTypeParser(20, (value) => Number(value));
  const client = new pg.Client({
    connectionString: workerData.connectionString,
    ssl: workerData.ssl,
    statement_timeout: workerData.statementTimeoutMs,
  });
  await client.connect();
  run = (sql, params) => client.query(sql, params);
}

const ready = init();
ready.catch((error) => {
  parentPort.postMessage({ fatal: String(error && error.message ? error.message : error) });
});

parentPort.on('message', async (message) => {
  const { seq, sql, params, header, data } = message;
  const view = new Int32Array(header);
  const bytes = new Uint8Array(header);
  let payload;
  try {
    await ready;
    const decodedParams = Array.isArray(params)
      ? params.map((p) => (p && typeof p === 'object' && typeof p.__buffer === 'string' ? Buffer.from(p.__buffer, 'base64') : p))
      : params;
    const result = await run(sql, decodedParams);
    const rows = result.rows || [];
    // node-postgres reports rowCount; PGlite reports affectedRows. Both matter:
    // run() must tell the caller how many rows changed.
    const affected = result.rowCount ?? result.affectedRows ?? rows.length;
    payload = { ok: true, rows, rowCount: affected };
  } catch (error) {
    payload = {
      ok: false,
      error: {
        message: String(error && error.message ? error.message : error),
        code: error && error.code,
        detail: error && error.detail,
      },
    };
  }
  let encoded = encoder.encode(JSON.stringify(payload));
  if (encoded.byteLength > bytes.byteLength - HEADER_BYTES) {
    const tooBig = { ok: false, error: { message: 'result too large for the bridge buffer' } };
    encoded = encoder.encode(JSON.stringify(tooBig));
  }
  bytes.set(encoded, HEADER_BYTES);
  Atomics.store(view, 1, encoded.byteLength);
  Atomics.store(view, 2, payload.ok ? 0 : 1);
  Atomics.store(view, 0, seq);
  Atomics.notify(view, 0);
});
`.replaceAll('HEADER_BYTES', String(HEADER_BYTES));

export interface BridgeOptions {
  /** Postgres connection string. Ignored when `mode` is 'pglite'. */
  connectionString?: string;
  /** 'pglite' runs a real Postgres in WASM inside the worker — used by tests. */
  mode?: 'pg' | 'pglite';
  pglitePath?: string;
  ssl?: boolean | { rejectUnauthorized: boolean };
  timeoutMs?: number;
  primaryKeys?: Record<string, string[]>;
}

interface BridgeState {
  worker: Worker;
  header: SharedArrayBuffer;
  view: Int32Array;
  bytes: Uint8Array;
  seq: number;
  timeoutMs: number;
  primaryKeys: Record<string, string[]>;
  fatal: string | null;
}

let state: BridgeState | null = null;
let options: BridgeOptions = {};

/** Swap in a schema-derived primary-key map (needed by INSERT OR REPLACE). */
export function setPrimaryKeys(map: Record<string, string[]>): void {
  if (state) state.primaryKeys = map;
}

function start(config: BridgeOptions = {}): BridgeState {
  const header = new SharedArrayBuffer(HEADER_BYTES + DEFAULT_BUFFER_BYTES);
  const view = new Int32Array(header, 0, HEADER_INTS);
  const bytes = new Uint8Array(header);

  const connectionString = config.connectionString ?? process.env.DATABASE_URL;
  const mode = config.mode ?? (process.env.PG_BRIDGE_MODE as 'pg' | 'pglite' | undefined) ?? 'pg';
  if (mode === 'pg' && !connectionString) {
    throw new Error('DB_BACKEND=postgres needs DATABASE_URL (or PG_BRIDGE_MODE=pglite)');
  }

  const worker = new Worker(WORKER_SOURCE, {
    eval: true,
    workerData: {
      mode,
      connectionString,
      pglitePath: config.pglitePath ?? process.env.PG_PGLITE_DIR,
      // Supabase's pooler presents a chain Node does not ship a root for.
      ssl: config.ssl ?? (connectionString && connectionString.includes('supabase') ? { rejectUnauthorized: false } : undefined),
      statementTimeoutMs: config.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    },
  });

  const created: BridgeState = {
    worker,
    header,
    view,
    bytes,
    seq: 0,
    timeoutMs: config.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    primaryKeys: config.primaryKeys ?? {},
    fatal: null,
  };

  worker.unref();
  worker.on('message', (message: { fatal?: string }) => {
    if (message.fatal) created.fatal = message.fatal;
  });
  worker.on('error', (error) => {
    created.fatal = error instanceof Error ? error.message : String(error);
  });

  return created;
}

function ensure(): BridgeState {
  if (!state) state = start(options);
  return state;
}

/**
 * Optional explicit configuration. Not required — the first query starts the
 * worker — but it lets a caller pass a connection string or a primary-key map
 * before anything runs.
 */
export function initBridge(config: BridgeOptions = {}): void {
  options = { ...options, ...config };
}

export function closeBridge(): Promise<void> {
  const current = state;
  state = null;
  if (!current) return Promise.resolve();
  return current.worker.terminate().then(() => undefined);
}

/** Run one statement and block until Postgres answers. */
export function querySync(sql: string, params: unknown[] = []): { rows: Record<string, unknown>[]; rowCount: number } {
  const current = ensure();
  if (current.fatal) throw new Error(`Postgres bridge failed: ${current.fatal}`);

  const translated = translateSql(sql, { primaryKeys: current.primaryKeys });
  const seq = ++current.seq;

  Atomics.store(current.view, 0, 0);
  current.worker.postMessage({
    seq,
    sql: translated,
    params: params.map(serialise),
    header: current.header,
  });

  const deadline = Date.now() + current.timeoutMs;
  let observed = Atomics.load(current.view, 0);
  while (observed !== seq) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      throw new Error(`Postgres query timed out after ${current.timeoutMs}ms: ${translated.slice(0, 160)}`);
    }
    Atomics.wait(current.view, 0, observed, remaining);
    observed = Atomics.load(current.view, 0);
  }

  const length = Atomics.load(current.view, 1);
  const failed = Atomics.load(current.view, 2) === 1;
  const json = new TextDecoder().decode(current.bytes.subarray(HEADER_BYTES, HEADER_BYTES + length));
  const reply = JSON.parse(json) as
    | { ok: true; rows: Record<string, unknown>[]; rowCount: number }
    | { ok: false; error: { message: string; code?: string; detail?: string } };

  if (failed || !reply.ok) {
    const error = new Error((reply as { error: { message: string } }).error.message);
    Object.assign(error, (reply as { error: Record<string, unknown> }).error);
    throw error;
  }
  return { rows: reply.rows, rowCount: reply.rowCount };
}

function serialise(value: unknown): unknown {
  if (value === undefined) return null;
  if (typeof value === 'bigint') return Number(value);
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value)) return { __buffer: value.toString('base64') };
  return value;
}

/** Test/teardown helper: run a statement without the shared singleton. */
export function isBridgeActive(): boolean {
  return state !== null;
}
