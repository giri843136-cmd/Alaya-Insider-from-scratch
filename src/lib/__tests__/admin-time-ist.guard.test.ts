/**
 * GUARD — the admin panel speaks Indian Standard Time, whoever is looking.
 *
 * Owner (2026-11-27): "in admin pannel time is showing wrong. it should show
 * only in indian standard time."
 *
 * They had just purged five products. The panel said 6:45 AM; it was 12:15 PM in
 * Anekal. Two faults stacked, and both are pinned here:
 *
 *   1. SQLite writes `datetime('now')` as `YYYY-MM-DD HH:MM:SS` in UTC with NO
 *      timezone marker. `new Date()` reads an unmarked string as LOCAL time, so a
 *      UTC clock was displayed as if it were the reader's own.
 *   2. `toLocaleString()` formats in whatever timezone the *device* has, so two
 *      devices disagreed about the same row.
 *
 * The rule: an unmarked stored timestamp is UTC, and the output is Asia/Kolkata —
 * on a phone in India, a laptop on UTC, or a server in another country.
 */
import fs from 'fs';

import { istDateTime, istDate, istTime, parseStoredTime, istDayKey } from '@/lib/ist-time';

describe('timestamps are read as UTC and shown as IST', () => {
  it('reads an unmarked SQLite timestamp as UTC (the 6:45 AM bug)', () => {
    // What the database actually stores for a purge at 12:15:52 pm IST.
    const stored = '2026-11-27 06:45:52';
    const parsed = parseStoredTime(stored)!;
    expect(parsed.toISOString()).toBe('2026-11-27T06:45:52.000Z');
    expect(istDateTime(stored)).toBe('27 Nov 2026, 12:15:52 pm IST');
  });

  it('handles an explicitly-zoned ISO timestamp identically', () => {
    expect(istDateTime('2026-11-27T06:45:52.000Z')).toBe('27 Nov 2026, 12:15:52 pm IST');
    expect(istDateTime('2026-11-27T06:45:52Z')).toBe('27 Nov 2026, 12:15:52 pm IST');
  });

  it('crosses the date at midnight IST, not at UTC midnight', () => {
    // 20:00 UTC on the 27th is 01:30 IST on the 28th.
    expect(istDateTime('2026-11-27 20:00:00')).toBe('28 Nov 2026, 01:30:00 am IST');
    expect(istDate('2026-11-27 20:00:00')).toBe('28 Nov 2026');
    expect(istDayKey('2026-11-27 20:00:00')).toBe('2026-11-28');
  });

  it('formats dates and times consistently', () => {
    expect(istDate('2026-11-27 06:45:52')).toBe('27 Nov 2026');
    expect(istTime('2026-11-27 06:45:52')).toBe('12:15 pm');
  });

  it('never invents a time for an empty or broken value', () => {
    expect(istDateTime(null)).toBe('—');
    expect(istDateTime(undefined)).toBe('—');
    expect(istDateTime('')).toBe('—');
    expect(istDateTime('not a date')).toBe('—');
    expect(istDateTime(null, '')).toBe('');
  });

  it('does not depend on the device timezone', () => {
    const original = process.env.TZ;
    try {
      for (const tz of ['UTC', 'America/New_York', 'Asia/Tokyo', 'Europe/London']) {
        process.env.TZ = tz;
        expect(istDateTime('2026-11-27 06:45:52')).toBe('27 Nov 2026, 12:15:52 pm IST');
      }
    } finally {
      if (original === undefined) delete process.env.TZ;
      else process.env.TZ = original;
    }
  });
});

describe('the panel uses it everywhere, and nothing else', () => {
  const adminFiles = [
    'src/app/admin/activity/page.tsx',
    'src/app/admin/messages/page.tsx',
    'src/app/admin/users/page.tsx',
    'src/app/admin/newsletter/page.tsx',
    'src/app/admin/page.tsx',
    'src/app/admin/amazon/page.tsx',
  ];

  it.each(adminFiles)('%s renders IST', (file) => {
    const src = fs.readFileSync(file, 'utf8');
    expect(src).toContain("from '@/lib/ist-time'");
    // The device's own timezone must never decide what the owner reads.
    expect(src).not.toMatch(/toLocaleString\(\)/);
    expect(src).not.toMatch(/toLocaleDateString\(\)/);
    expect(src).not.toMatch(/toLocaleTimeString\(\)/);
  });

  it('no admin page formats a timestamp with a bare new Date().toLocale*()', () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = `${dir}/${entry.name}`;
        if (entry.isDirectory()) walk(full);
        else if (/\.tsx?$/.test(entry.name)) {
          const src = fs.readFileSync(full, 'utf8');
          if (/new Date\([^)]*\)\.toLocale(?:String|DateString|TimeString)\(/.test(src)) offenders.push(full);
        }
      }
    };
    walk('src/app/admin');
    expect(offenders).toEqual([]);
  });

  it('analytics counts IST days, not UTC days', () => {
    const src = fs.readFileSync('src/app/api/analytics/route.ts', 'utf8');
    // "Clicks today" resetting at 05:30 IST was the visible half of the bug.
    expect(src).toContain("date(clicked_at, ${IST_OFFSET}) = date('now', ${IST_OFFSET})");
    expect(src).toContain('byHourIst');
    const page = fs.readFileSync('src/app/admin/analytics/page.tsx', 'utf8');
    expect(page).toContain('Clicks by hour (IST)');
    expect(page).toContain('byHourIst');
  });
});
