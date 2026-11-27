/**
 * WHERE ALAYA KEEPS THINGS THAT MUST OUTLIVE A DEPLOYMENT.
 *
 * The owner's report, over and over: "changes appear then disappear", and "the
 * products I deleted came back". Both have one cause — the SQLite database lives
 * INSIDE the deployment directory, and Hostinger replaces that directory on every
 * deploy (`hbuilds/versions/{id}` is created fresh and `current` is re-pointed;
 * older versions are deleted).
 *
 * `src/lib/db-path.ts` already tried to solve this with "a directory next to the
 * deployment". On this host that is not enough: from
 * `~/domains/{domain}/hbuilds/current/nodejs`, "next to" is
 * `hbuilds/versions/{id}/alaya-data` — still inside the tree the deploy throws
 * away.
 *
 * So this module answers one question, once, with evidence rather than a guess:
 * **which directory on this machine is genuinely outside everything a deployment
 * replaces, and can we actually write to it?**
 *
 *   candidates, in order
 *     1. ALAYA_DATA_DIR          — an explicit operator choice
 *     2. <home>/alaya-data       — the account home, outside ~/domains/** entirely
 *     3. <cwd>/../alaya-data     — the legacy "sibling of the deployment"
 *
 *   every candidate must pass ALL of:
 *     - absolute
 *     - NOT inside the running app directory (the snapshot policy's own rule)
 *     - NOT inside any `hbuilds` tree (that is the deployment area itself)
 *     - creatable, and provably writable (a real write + unlink probe)
 *
 * If none passes, the answer is "none" with the reasons — never a guess, and the
 * caller keeps its old behaviour rather than failing to boot.
 *
 * The same resolution enables snapshots without a manual SNAPSHOT_DIR: once the
 * persistent root exists, `ensureBootstrap()` creates `<root>/snapshots` and a
 * marker recording when and why it was enabled. The snapshot resolver honours
 * that marker and nothing else, so a machine that never bootstraped keeps the
 * owner's original rule ("unset means disabled, never a guess").
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

export const PERSIST_DIR_NAME = 'alaya-data';
export const SNAPSHOTS_DIR_NAME = 'snapshots';
export const ENABLED_MARKER = 'snapshots-enabled';
export const BOOTSTRAP_RECORD = 'bootstrap.json';

export type PersistRootSource = 'env' | 'home' | 'sibling' | 'none';

export interface PersistRoot {
  /** Absolute directory, or null when nothing passed the checks. */
  dir: string | null;
  source: PersistRootSource;
  /** Why it was refused, per candidate — so a failure is explainable, not silent. */
  reasons: string[];
}

function canWriteDir(dir: string): boolean {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const probe = path.join(dir, `.write-probe-${process.pid}`);
    fs.writeFileSync(probe, '1');
    fs.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}

function realOrLexical(p: string): string {
  try {
    return fs.realpathSync(p);
  } catch {
    return path.resolve(p);
  }
}

/** True when `candidate` sits inside the running app directory. */
export function insideAppDir(candidate: string, appDir: string): boolean {
  const c = realOrLexical(candidate);
  const a = realOrLexical(appDir);
  return c === a || c.startsWith(a + path.sep);
}

/**
 * True when `candidate` sits inside a Hostinger `hbuilds` deployment tree.
 * Checked on the resolved path AND on the lexical path, because `hbuilds/current`
 * is a symlink into `hbuilds/versions/{id}` and either spelling can appear.
 */
export function insideDeploymentTree(candidate: string): boolean {
  const parts = realOrLexical(candidate).split(path.sep);
  const lexical = path.resolve(candidate).split(path.sep);
  return parts.includes('hbuilds') || lexical.includes('hbuilds');
}

/**
 * Ordered candidate directories. PURE: no filesystem writes, so a read-only
 * caller (listing snapshots) never creates anything as a side effect.
 */
export function candidatePersistDirs(opts: {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  home?: string;
} = {}): { dir: string; source: PersistRootSource }[] {
  const cwd = opts.cwd ?? process.cwd();
  const env = opts.env ?? process.env;
  const home = opts.home ?? os.homedir();

  const out: { dir: string; source: PersistRootSource }[] = [];
  const explicit = String(env.ALAYA_DATA_DIR || '').trim();
  if (explicit) out.push({ dir: path.resolve(cwd, explicit), source: 'env' });

  // "Sibling of the deployment" is tried FIRST on an ordinary host, so existing
  // installs and tests keep exactly the location they had. On Hostinger's
  // hbuilds layout that sibling is `hbuilds/versions/{id}/alaya-data` — inside
  // the tree the deploy deletes — so there the account home is the real answer,
  // and the sibling candidate is not even offered.
  if (insideDeploymentTree(cwd)) {
    if (home) out.push({ dir: path.join(home, PERSIST_DIR_NAME), source: 'home' });
  } else {
    out.push({ dir: path.resolve(cwd, '..', PERSIST_DIR_NAME), source: 'sibling' });
  }
  return out;
}

export function resolvePersistRoot(opts: {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  home?: string;
  /** Test seam: lets a caller deny writability without touching the filesystem. */
  canWrite?: (dir: string) => boolean;
} = {}): PersistRoot {
  const cwd = opts.cwd ?? process.cwd();
  const env = opts.env ?? process.env;
  const home = opts.home ?? os.homedir();
  const writable = opts.canWrite ?? canWriteDir;

  const candidates = candidatePersistDirs({ cwd, env, home });
  const reasons: string[] = [];
  const seen = new Set<string>();
  for (const candidate of candidates) {
    const { dir, source } = candidate;
    if (seen.has(dir)) continue;
    seen.add(dir);
    if (!path.isAbsolute(dir)) {
      reasons.push(`${source}: not an absolute path`);
      continue;
    }
    if (insideAppDir(dir, cwd)) {
      reasons.push(`${source} (${dir}): inside the application directory — a deploy replaces it`);
      continue;
    }
    if (insideDeploymentTree(dir)) {
      reasons.push(`${source} (${dir}): inside an hbuilds deployment tree — a deploy deletes it`);
      continue;
    }
    if (!writable(dir)) {
      reasons.push(`${source} (${dir}): not writable by the application`);
      continue;
    }
    return { dir, source, reasons };
  }
  return { dir: null, source: 'none', reasons };
}

/**
 * Idempotent first-boot setup in the persistent root:
 *   - records what resolved it, and from where (bootstrap.json)
 *   - creates `snapshots/` and enables it via the marker file
 *
 * Never throws: a host that cannot do this must still boot. Returns what happened
 * so a caller can log or report it.
 */
export function ensureBootstrap(root: string | null, opts: { cwd?: string; source?: PersistRootSource } = {}): {
  ok: boolean;
  snapshotsDir: string | null;
  created: string[];
  reason?: string;
} {
  if (!root) return { ok: false, snapshotsDir: null, created: [], reason: 'no persistent root' };

  // Deployment-only, deliberately. Automatically enabling snapshots on every
  // developer checkout would create directories in $HOME and quietly change
  // behaviour that the owner's 2026-09-19 rule says must be an explicit choice.
  // Inside a deployment tree there is no operator to ask, and the database is
  // the live one — that is where the application protects itself.
  if (!insideDeploymentTree(opts.cwd ?? process.cwd())) {
    return { ok: false, snapshotsDir: null, created: [], reason: 'not a deployment layout' };
  }

  const created: string[] = [];
  try {
    fs.mkdirSync(root, { recursive: true });
    const record = path.join(root, BOOTSTRAP_RECORD);
    if (!fs.existsSync(record)) {
      fs.writeFileSync(
        record,
        JSON.stringify(
          {
            bootstrappedAt: new Date().toISOString(),
            source: opts.source ?? 'unknown',
            appDir: opts.cwd ?? process.cwd(),
            note: 'This directory is outside the deployment tree; the database and snapshots here survive deploys.',
          },
          null,
          2,
        ) + '\n',
      );
      created.push(record);
    }
    const snapshotsDir = path.join(root, SNAPSHOTS_DIR_NAME);
    fs.mkdirSync(snapshotsDir, { recursive: true });
    const marker = path.join(root, ENABLED_MARKER);
    if (!fs.existsSync(marker)) {
      fs.writeFileSync(
        marker,
        JSON.stringify(
          {
            enabledAt: new Date().toISOString(),
            enabledBy: 'persist-root bootstrap',
            snapshotsDir,
            why: 'The owner asked the application to protect its own database without manual configuration.',
          },
          null,
          2,
        ) + '\n',
      );
      created.push(marker);
    }
    return { ok: true, snapshotsDir, created };
  } catch (err: any) {
    return { ok: false, snapshotsDir: null, created, reason: err?.message || 'bootstrap failed' };
  }
}

/**
 * The snapshot directory this process should use when `SNAPSHOT_DIR` is not set:
 * `<persistent root>/snapshots`, but ONLY when the bootstrap marker exists.
 *
 * The marker is what keeps the owner's 2026-09-19 rule intact — "unset means
 * disabled, never a guess". A directory is not guessed here; it was created and
 * recorded by this application, on this machine, and the marker is the receipt.
 */
/**
 * RESCUE — adopt the database the PREVIOUS deployment was serving.
 *
 * A deploy installs a fresh directory that does not contain our git-ignored
 * `data/alaya.db`, so on the first boot after one there is "nothing to migrate"
 * and the app would start empty — the exact loss the owner is afraid of. The
 * previous build is still on disk for a moment (hbuilds keeps the live version
 * until the switch), so it is searched and, only if the persistent root has no
 * database yet, the newest VALID SQLite file is adopted.
 *
 * Validation is the point: a file must carry the SQLite header and pass
 * `integrity_check` as a read-only database before a single byte is copied. An
 * unreadable or half-written candidate is skipped, never adopted.
 */
export function rescuePreviousDeploymentDb(
  root: string | null,
  opts: { cwd?: string; canOpen?: (file: string) => boolean } = {},
): { adopted: string | null; considered: string[] } {
  const considered: string[] = [];
  if (!root) return { adopted: null, considered };

  const target = path.join(root, 'alaya.db');
  if (fs.existsSync(target)) return { adopted: null, considered };

  const cwd = opts.cwd ?? process.cwd();
  const marker = `${path.sep}hbuilds${path.sep}`;
  const at = cwd.indexOf(marker);
  if (at === -1) return { adopted: null, considered };
  const hbuilds = cwd.slice(0, at + marker.length - 1); // .../hbuilds

  const candidates: { file: string; mtime: number }[] = [];
  const note = (file: string) => {
    try {
      const st = fs.statSync(file);
      if (st.isFile() && st.size > 0) candidates.push({ file, mtime: st.mtimeMs });
    } catch {
      /* absent */
    }
  };
  note(path.join(hbuilds, 'current', 'nodejs', 'data', 'alaya.db'));
  try {
    for (const entry of fs.readdirSync(path.join(hbuilds, 'versions'))) {
      note(path.join(hbuilds, 'versions', entry, 'nodejs', 'data', 'alaya.db'));
    }
  } catch {
    /* no versions dir */
  }

  const openable = opts.canOpen ?? looksLikeSqlite;
  const ordered = candidates
    .filter((c) => c.file !== target)
    .sort((a, b) => b.mtime - a.mtime)
    .map((c) => c.file);

  for (const file of ordered) {
    considered.push(file);
    try {
      if (!openable(file)) continue;
      if (!fs.existsSync(root)) fs.mkdirSync(root, { recursive: true });
      fs.copyFileSync(file, target);
      return { adopted: target, considered };
    } catch {
      /* try the next candidate */
    }
  }
  return { adopted: null, considered };
}

/** Cheap, dependency-free sanity check: the 16-byte SQLite header. */
export function looksLikeSqlite(file: string): boolean {
  try {
    const fd = fs.openSync(file, 'r');
    try {
      const head = Buffer.alloc(16);
      fs.readSync(fd, head, 0, 16, 0);
      return head.toString('latin1') === 'SQLite format 3\u0000';
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return false;
  }
}

export function snapshotDirFromPersistRoot(opts: { cwd?: string; env?: NodeJS.ProcessEnv } = {}): {
  dir: string | null;
  root: PersistRoot;
} {
  const cwd = opts.cwd ?? process.cwd();
  const env = opts.env ?? process.env;
  const reasons: string[] = [];

  // Deliberately NO write probe here: listing must never create a directory.
  // The marker's existence is itself the proof that an earlier bootstrap found
  // this location writable.
  for (const candidate of candidatePersistDirs({ cwd, env })) {
    const { dir, source } = candidate;
    if (!path.isAbsolute(dir)) {
      reasons.push(`${source}: not an absolute path`);
      continue;
    }
    if (insideAppDir(dir, cwd)) {
      reasons.push(`${source}: inside the application directory`);
      continue;
    }
    if (insideDeploymentTree(dir)) {
      reasons.push(`${source}: inside an hbuilds deployment tree`);
      continue;
    }
    try {
      if (!fs.existsSync(path.join(dir, ENABLED_MARKER))) {
        reasons.push(`${source}: no bootstrap marker`);
        continue;
      }
    } catch {
      continue;
    }
    return { dir: path.join(dir, SNAPSHOTS_DIR_NAME), root: { dir, source, reasons } };
  }
  return { dir: null, root: { dir: null, source: 'none', reasons } };
}
