/**
 * Tests must never touch the real account home.
 *
 * The persistent-root resolver treats `$HOME/alaya-data` as a candidate on a
 * deployment layout, so a test that resolves it would create directories — and
 * a snapshot marker — on whatever machine runs the suite, and every later test
 * would then see a "configured" snapshot directory. Pointing HOME at a fresh
 * temporary directory per worker makes the resolver's answer deterministic.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-jest-home-'));
process.env.HOME = sandbox;
process.env.USERPROFILE = sandbox;

// Store the open SQLite registry directly on `fs` (the exact singleton shared
// across every Jest VM context in a worker) so handles opened in any test file
// or mock are visible when `fs.rmSync` tears down temp directories on Windows.
if (process.platform === 'win32') {
  try {
    const dbModulePath = require.resolve('better-sqlite3');
    const RealDatabase = require(dbModulePath);
    if (!fs.__alayaOpenDbs) fs.__alayaOpenDbs = new Set();
    const openDbs = fs.__alayaOpenDbs;

    const recordInstance = (instance) => {
      const name = instance && typeof instance.name === 'string' ? instance.name : '';
      if (!name || name === ':memory:') return;
      const abs = path.resolve(name);
      openDbs.add({ db: instance, filePath: abs });
      try {
        const real = fs.realpathSync(abs);
        if (real !== abs) openDbs.add({ db: instance, filePath: real });
      } catch {
        /* ignore if file was already unlinked */
      }
    };

    for (const method of ['prepare', 'exec', 'pragma']) {
      const orig = RealDatabase.prototype[method];
      if (typeof orig === 'function' && !orig.__alayaTracked) {
        const wrapped = function (...args) {
          recordInstance(this);
          return orig.apply(this, args);
        };
        wrapped.__alayaTracked = true;
        RealDatabase.prototype[method] = wrapped;
      }
    }

    fs.__alayaCloseDbsUnder = (target) => {
      const normalized = path.resolve(String(target)).toLowerCase();
      let realNormalized = normalized;
      try {
        realNormalized = fs.realpathSync(String(target)).toLowerCase();
      } catch {
        /* target may be partially deleted or a single file */
      }
      for (const item of [...openDbs]) {
        const p = String(item.filePath || '').toLowerCase();
        const match =
          p === normalized ||
          p === realNormalized ||
          p.startsWith(normalized + path.sep) ||
          p.startsWith(realNormalized + path.sep) ||
          normalized.startsWith(p + path.sep);
        if (match) {
          try {
            if (item.db && item.db.open) item.db.close();
          } catch {
            /* ignore already-closed handle */
          }
          openDbs.delete(item);
        }
      }
    };

    globalThis.__alayaOpenDbs = openDbs;
    globalThis.__alayaCloseDbsUnder = fs.__alayaCloseDbsUnder;

    const cached = require.cache[dbModulePath];
    if (cached && cached.exports && !cached.exports.__alayaTracked) {
      const TargetCtor = cached.exports;
      const TrackedDatabase = new Proxy(TargetCtor, {
        construct(Target, args, newTarget) {
          const instance = Reflect.construct(Target, args, newTarget);
          recordInstance(instance);
          return instance;
        },
        apply(Target, thisArg, args) {
          const instance = Reflect.apply(Target, thisArg, args);
          recordInstance(instance);
          return instance;
        },
      });
      TrackedDatabase.__alayaTracked = true;
      cached.exports = TrackedDatabase;
    }
  } catch {
    /* ignore if better-sqlite3 unavailable */
  }
}

// On Windows, an open SQLite handle or WAL oplock inside temp test directories
// makes `fs.rmSync(tmp, ...)` fail with EPERM/EBUSY. Close any tracked handles
// under the target path via `fs.__alayaCloseDbsUnder` and retry briefly.
if (process.platform === 'win32' && !fs.__alayaRmPatched) {
  const origRmSync = fs.rmSync.bind(fs);
  const sleepSync = (ms) => {
    try {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
    } catch {
      /* ignore */
    }
  };
  fs.rmSync = (target, options) => {
    try {
      return origRmSync(target, options);
    } catch (err) {
      if (err && (err.code === 'EPERM' || err.code === 'EBUSY')) {
        if (typeof fs.__alayaCloseDbsUnder === 'function') {
          fs.__alayaCloseDbsUnder(String(target));
        }
        for (let attempt = 0; attempt < 5; attempt++) {
          sleepSync(25 * (attempt + 1));
          try {
            return origRmSync(target, options);
          } catch (retryErr) {
            if (!retryErr || (retryErr.code !== 'EPERM' && retryErr.code !== 'EBUSY') || attempt === 4) {
              throw retryErr;
            }
          }
        }
      }
      throw err;
    }
  };
  fs.__alayaRmPatched = true;
}
