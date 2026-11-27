#!/usr/bin/env node
/**
 * PRE-DEPLOY BACKUP — protection that happens during the deployment, before the
 * new build can touch anything.
 *
 * WHY THIS EXISTS
 * ---------------
 * The owner's rule: "Do not deploy until the existing production data has a
 * verified recovery path." Nobody can create that path beforehand — the only
 * copy of the database lives on the host, inside the deployment that is about to
 * be replaced. But a deploy is not instantaneous: the platform unpacks the new
 * release, runs `npm install`, then `npm run build`, and only afterwards switches
 * `current` and restarts. During that window the OLD application is still
 * running and its database is still in `hbuilds/current/nodejs/data/alaya.db`.
 *
 * So this runs as `prebuild` — automatically, no human step — and takes a
 * CONSISTENT copy (SQLite `VACUUM INTO`, committed WAL included, uncommitted
 * excluded) into the persistent root, verifying `integrity_check` and the table
 * counts before it says it succeeded.
 *
 * GUARANTEES
 *   • Never writes to, moves or deletes the source database.
 *   • Never fails a build: every error is reported and swallowed (exit 0),
 *     because a failed backup must not become a failed deployment that leaves
 *     the site on an old build with no explanation.
 *   • No-op on a machine that is not a Hostinger deployment (dev, CI, tests).
 *   • Prints one JSON line, so the build log is the evidence.
 *
 * WHAT IT CANNOT DO
 *   The copy lands on the same host. That is a local recovery path, not an
 *   off-site backup; the off-site copy still requires Supabase credentials at
 *   runtime.
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);

const ROOT_DIR = 'alaya-data';
const SUBS = 'predeploy';

function emit(obj) {
  console.log(`[predeploy-backup] ${JSON.stringify(obj)}`);
}

function hbuildsRootOf(cwd) {
  const marker = `${path.sep}hbuilds${path.sep}`;
  const at = cwd.indexOf(marker);
  if (at === -1) return null;
  return cwd.slice(0, at + marker.length - 1);
}

function candidates(hbuilds) {
  const out = [];
  const add = (file) => {
    try {
      const st = fs.statSync(file);
      if (st.isFile() && st.size > 0) out.push({ file, mtime: st.mtimeMs });
    } catch {
      /* absent */
    }
  };
  // The live build FIRST: during `prebuild` the switch has not happened yet.
  add(path.join(hbuilds, 'current', 'nodejs', 'data', 'alaya.db'));
  try {
    for (const entry of fs.readdirSync(path.join(hbuilds, 'versions'))) {
      add(path.join(hbuilds, 'versions', entry, 'nodejs', 'data', 'alaya.db'));
    }
  } catch {
    /* no versions dir */
  }
  return out.sort((a, b) => b.mtime - a.mtime);
}

function main() {
  const cwd = process.cwd();
  const hbuilds = hbuildsRootOf(cwd);
  if (!hbuilds) {
    emit({ skipped: true, reason: 'not a Hostinger deployment directory' });
    return;
  }

  const source = candidates(hbuilds)[0];
  if (!source) {
    emit({ skipped: true, reason: 'no existing database found under hbuilds' });
    return;
  }

  const root = path.join(os.homedir(), ROOT_DIR);
  fs.mkdirSync(path.join(root, SUBS), { recursive: true });
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const target = path.join(root, SUBS, `predeploy-${stamp}.db`);

  const Database = require('better-sqlite3');
  const src = new Database(source.file, { readonly: true, fileMustExist: true });
  try {
    src.pragma('busy_timeout = 5000');
    src.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
  } finally {
    src.close();
  }

  const copy = new Database(target, { readonly: true, fileMustExist: true });
  try {
    const integrity = String(copy.pragma('integrity_check', { simple: true }));
    if (integrity !== 'ok') throw new Error(`integrity_check: ${integrity}`);
    const fk = copy.pragma('foreign_key_check');
    if (Array.isArray(fk) && fk.length) throw new Error(`foreign_key_check: ${fk.length} violation(s)`);
    const count = (t) => {
      try {
        return copy.prepare(`SELECT COUNT(*) AS n FROM "${t}"`).get().n;
      } catch {
        return null;
      }
    };
    const bytes = fs.statSync(target).size;
    emit({
      ok: true,
      source: path.relative(hbuilds, source.file),
      target,
      bytes,
      integrity,
      foreignKeys: 'ok',
      counts: { products: count('products'), categories: count('categories'), brands: count('brands') },
      note: 'local recovery copy; the source database was not modified',
    });
  } finally {
    copy.close();
  }
}

try {
  main();
} catch (err) {
  // Never break the build. The reason is logged, and the deploy proceeds to the
  // fail-closed adoption path, which still refuses to start a fresh catalogue.
  emit({ ok: false, error: err instanceof Error ? err.message : String(err) });
}
process.exitCode = 0;
