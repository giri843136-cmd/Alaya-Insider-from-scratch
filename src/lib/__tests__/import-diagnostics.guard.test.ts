/**
 * GUARD — the import page must explain a refusal instead of flashing a toast.
 *
 * Owner report (2026-11-26): "its not importing" … "shows a red error toast".
 * The toast vanished before it could be read, and four unrelated failures
 * (401 / 413 / 422 / 5xx) all looked the same. These assertions pin the parts
 * that make the new panel trustworthy:
 *   - the server's own words are preserved verbatim (never reworded);
 *   - each status names the layer that refused and carries a real remedy;
 *   - a proxy 413 is never mislabelled as the memory gate (and vice versa);
 *   - no banner is invented when the host state is unknown.
 */
import { describeImportFailure, importReadinessBanner } from '@/lib/import-diagnostics';

describe('describeImportFailure', () => {
  it('keeps the server message verbatim in every branch', () => {
    const serverText = 'csv is required';
    for (const status of [400, 401, 403, 413, 422, 500, 502, 0]) {
      expect(describeImportFailure(status, serverText).detail).toBe(serverText);
    }
  });

  it('names the session when the API refuses the cookie (401/403)', () => {
    const f = describeImportFailure(401, 'Unauthorized');
    expect(f.title).toContain('401');
    expect(f.hint).toMatch(/sign in again/i);
    // A 401 must NOT send the operator to the memory env var.
    expect(f.hint).not.toMatch(/IMPORT_MEM_BUDGET_MIB/);
  });

  it('only calls 413 the memory gate when the server says it is', () => {
    const gate = describeImportFailure(
      413,
      'Import refused: the host memory limit is unknown — IMPORT_MEM_BUDGET_MIB is not set',
    );
    expect(gate.title).toMatch(/memory gate/i);
    expect(gate.hint).toMatch(/IMPORT_MEM_BUDGET_MIB/);

    const proxy = describeImportFailure(413, 'Payload Too Large');
    expect(proxy.title).not.toMatch(/memory gate/i);
    expect(proxy.hint).not.toMatch(/IMPORT_MEM_BUDGET_MIB/);
  });

  it('points a 422 at the column contract, not at the data', () => {
    const f = describeImportFailure(422, 'File refused: missing required column "name"');
    expect(f.title).toMatch(/column shape/i);
    expect(f.hint).toMatch(/Download sample/);
    expect(f.detail).toContain('missing required column "name"');
  });

  it('tells the operator nothing was written for a crash, and does not blame the file', () => {
    const f = describeImportFailure(500, 'Internal server error');
    expect(f.hint).toMatch(/Nothing was written/i);
    expect(f.hint).toMatch(/System Health/);
  });

  it('never leaves an empty detail when the body was not JSON', () => {
    expect(describeImportFailure(502, '').detail).toBe('The server returned HTTP 502 with no message.');
  });
});

describe('importReadinessBanner', () => {
  it('is silent while the host state is unknown — no invented warnings', () => {
    expect(importReadinessBanner(null)).toBeNull();
    expect(importReadinessBanner(undefined)).toBeNull();
    expect(importReadinessBanner({})).toBeNull();
  });

  it('is silent when the gate is open', () => {
    expect(importReadinessBanner({ ready: true, budgetMiB: 600, blocker: null })).toBeNull();
  });

  it('shows the host’s own blocker text when the gate is closed', () => {
    const banner = importReadinessBanner({
      ready: false,
      budgetMiB: null,
      blocker: 'IMPORT_MEM_BUDGET_MIB is not set on this host…',
    });
    expect(banner?.text).toContain('IMPORT_MEM_BUDGET_MIB');
  });

  it('still says something useful if the host sent no blocker text', () => {
    const banner = importReadinessBanner({ ready: false, budgetMiB: null, blocker: null });
    expect(banner?.text).toMatch(/refused before a single row/i);
  });
});
