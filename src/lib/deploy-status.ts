/**
 * DEPLOY STATUS — the judgement, separated from I/O so it can be tested.
 *
 * WHY (2026-11-29): main carried two merges that production never ran, while
 * `/api/version` reported `stale: false`. That field is TRUE and useless on its
 * own: it compares the running process with the build ON DISK, and cannot see
 * that the build on disk is behind main. The site looked perfectly healthy with
 * a fix sitting undeployed.
 *
 * "Stale" therefore needs three distinct verdicts:
 *
 *   SERVING-STALE  the process predates its own build     → restart the app
 *   BUILD-STALE    the build predates the checked-out HEAD → rebuild
 *   DEPLOY-BEHIND  the build predates origin/main          → the deploy is stuck
 *
 * Anything unknown contributes nothing: a gitless restore must not be reported
 * as behind merely because it cannot prove otherwise.
 */
export interface DeployVerdictInput {
  servedSha?: string | null;
  diskSha?: string | null;
  headSha?: string | null;
  mainSha?: string | null;
  builtAt?: string | null;
  now?: number;
}

export interface DeployVerdict {
  state: 'CURRENT' | 'BEHIND' | 'UNKNOWN';
  reasons: string[];
  served: string | null;
  disk: string | null;
  head: string | null;
  main: string | null;
  builtAgeHours: number | null;
}

const short = (sha?: string | null): string | null => (sha ? String(sha).slice(0, 8) : null);

export function deployVerdict({
  servedSha,
  diskSha,
  headSha,
  mainSha,
  builtAt,
  now = Date.now(),
}: DeployVerdictInput): DeployVerdict {
  const built = Date.parse(builtAt || '');
  const builtAgeHours = Number.isFinite(built)
    ? Math.round(((now - built) / 3_600_000) * 10) / 10
    : null;

  if (!servedSha) {
    return {
      state: 'UNKNOWN',
      reasons: ['the running process reports no sha'],
      served: null,
      disk: short(diskSha),
      head: short(headSha),
      main: short(mainSha),
      builtAgeHours,
    };
  }

  const reasons: string[] = [];
  if (diskSha && servedSha !== diskSha) {
    reasons.push('SERVING-STALE: the running process predates the build on disk — restart the app');
  }
  if (headSha && diskSha && diskSha !== headSha) {
    reasons.push('BUILD-STALE: the build on disk predates this checkout — rebuild');
  }
  if (mainSha && diskSha && diskSha !== mainSha) {
    reasons.push('DEPLOY-BEHIND: the build predates origin/main — the deploy is stuck, check the host build log');
  }

  return {
    state: reasons.length === 0 ? 'CURRENT' : 'BEHIND',
    reasons,
    served: short(servedSha),
    disk: short(diskSha),
    head: short(headSha),
    main: short(mainSha),
    builtAgeHours,
  };
}
