/**
 * GUARD — a stale tab must not silently overwrite a newer save.
 *
 * Owner brief (2026-11-26): "concurrent updates cannot silently overwrite newer
 * data". This is the mechanism: the editor echoes the `updated_at` it loaded,
 * and a mismatch is refused with a 409 that says so.
 *
 * The rules, pinned:
 *   - no token ⇒ no check (every existing caller, script and test is unaffected);
 *   - exact match ⇒ allowed;
 *   - genuinely different timestamp ⇒ refused;
 *   - ISO vs SQLite formatting of the SAME second ⇒ allowed (a `T` and a `Z`
 *     are not a conflict);
 *   - sub-second difference ⇒ refused when both sides carry it.
 */
import { checkVersionConflict, versionTokenFrom } from '@/lib/concurrency';

const msg = 'This record changed after you opened it';

describe('checkVersionConflict', () => {
  it('skips the check when the client sends no token', () => {
    expect(checkVersionConflict('2026-11-26 10:00:00', null)).toEqual({ conflict: false });
  });

  it('allows an exact match', () => {
    expect(checkVersionConflict('2026-11-26 10:00:00', '2026-11-26 10:00:00')).toEqual({ conflict: false });
  });

  it('treats ISO and SQLite spellings of the same second as equal', () => {
    expect(checkVersionConflict('2026-11-26 10:00:00', '2026-11-26T10:00:00.000Z')).toEqual({ conflict: false });
    expect(checkVersionConflict('2026-11-26T10:00:00Z', '2026-11-26 10:00:00')).toEqual({ conflict: false });
  });

  it('refuses a save built from an older version', () => {
    const result = checkVersionConflict('2026-11-26 10:05:00', '2026-11-26 10:00:00');
    expect(result.conflict).toBe(true);
    expect((result as any).message).toContain(msg);
  });

  it('sees a sub-second difference when both sides carry one', () => {
    const result = checkVersionConflict('2026-11-26 10:00:00.412', '2026-11-26 10:00:00.117');
    expect(result.conflict).toBe(true);
  });

  it('compares sub-second precision to milliseconds only', () => {
    expect(
      checkVersionConflict('2026-11-26 10:00:00.412', '2026-11-26T10:00:00.412987Z'),
    ).toEqual({ conflict: false });
  });

  it('never refuses when the stored value is empty (legacy rows)', () => {
    expect(checkVersionConflict(null, '2026-11-26 10:00:00')).toEqual({ conflict: false });
    expect(checkVersionConflict('', '2026-11-26 10:00:00')).toEqual({ conflict: false });
  });

  it('reads either token key, and ignores junk', () => {
    expect(versionTokenFrom({ expected_updated_at: ' 2026-11-26 10:00:00 ' })).toBe('2026-11-26 10:00:00');
    expect(versionTokenFrom({ _expected_updated_at: '2026-11-26 10:00:00' })).toBe('2026-11-26 10:00:00');
    expect(versionTokenFrom({ expected_updated_at: '' })).toBeNull();
    expect(versionTokenFrom({ expected_updated_at: 123 })).toBeNull();
    expect(versionTokenFrom({})).toBeNull();
    expect(versionTokenFrom(null)).toBeNull();
  });
});
