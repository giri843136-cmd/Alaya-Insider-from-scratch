import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

let cachedPython: string | null = null;

/**
 * Resolve a runnable Python 3 binary across Linux/macOS CI and Windows.
 * On Windows, avoids the Microsoft Store AppExecutionAlias stub
 * (`WindowsApps/python3.exe`, which fails EACCES inside sandboxes) by testing
 * candidate binaries with `-c "import sys; sys.exit(0 if sys.version_info[0] >= 3 else 1)"`.
 */
export function resolvePython3(): string {
  if (cachedPython) return cachedPython;

  const candidates: string[] = [];
  if (process.env.PYTHON) candidates.push(process.env.PYTHON);
  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || '';
    if (localAppData) {
      const pyDir = path.join(localAppData, 'Programs', 'Python');
      try {
        const versions = fs
          .readdirSync(pyDir)
          .filter((name) => /^Python3\d+$/i.test(name))
          .sort()
          .reverse();
        for (const v of versions) {
          candidates.push(path.join(pyDir, v, 'python.exe'));
        }
      } catch {
        /* no per-user Python directory */
      }
    }
    candidates.push('python', 'python3');
  } else {
    candidates.push('python3', 'python');
  }

  for (const bin of candidates) {
    try {
      execFileSync(bin, ['-c', 'import sys; sys.exit(0 if sys.version_info[0] >= 3 else 1)'], {
        stdio: 'ignore',
      });
      cachedPython = bin;
      return bin;
    } catch {
      /* try next candidate */
    }
  }

  throw new Error(`No usable Python 3 interpreter found (probed: ${candidates.join(', ')})`);
}
