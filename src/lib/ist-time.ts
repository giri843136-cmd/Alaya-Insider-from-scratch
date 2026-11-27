/**
 * EVERY TIME IN THE ADMIN PANEL IS INDIAN STANDARD TIME.
 *
 * Owner (2026-11-27): "in admin pannel time is showing wrong. it should show
 * only in indian standard time."
 *
 * They had just purged five products. The panel said **6:45 AM**; it was
 * **12:15 PM** in Anekal. Two faults stacked:
 *
 *   1. SQLite stores `datetime('now')` as `YYYY-MM-DD HH:MM:SS` in UTC **with no
 *      timezone marker**. `new Date('2026-11-27 06:45:52')` — what the panel did
 *      — is read by JavaScript as LOCAL time, so a UTC clock was presented as if
 *      it were the reader's own;
 *   2. `toLocaleString()` then formats in whatever timezone the *device* happens
 *      to have. A laptop on UTC and a phone in India disagreed with each other
 *      about the same row, which is exactly the "two devices show different
 *      things" class of bug the owner has been chasing.
 *
 * So parsing and formatting are both pinned here: an unmarked timestamp is UTC
 * (that is what the database writes), and the output is Asia/Kolkata whatever the
 * device, whatever the server, whatever the browser's locale.
 *
 * IST is UTC+5:30 with no daylight saving, which is why a fixed offset would
 * work — but the named zone is used anyway so this stays correct if the rules
 * ever change.
 */

export const IST_TIME_ZONE = 'Asia/Kolkata';

/** `YYYY-MM-DD HH:MM:SS[.fff]` with no zone — what SQLite writes, in UTC. */
const UNMARKED_SQLITE = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?(\.\d+)?$/;

/** Parse a stored timestamp. Unmarked values are UTC; invalid values are null. */
export function parseStoredTime(value: string | number | Date | null | undefined): Date | null {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === 'number') {
    const fromNumber = new Date(value);
    return Number.isNaN(fromNumber.getTime()) ? null : fromNumber;
  }
  const text = String(value).trim();
  if (!text) return null;
  const normalised = UNMARKED_SQLITE.test(text) ? `${text.replace(' ', 'T')}Z` : text;
  const parsed = new Date(normalised);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

const DATE_TIME = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST_TIME_ZONE,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: true,
});

const DATE_ONLY = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST_TIME_ZONE,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

const TIME_ONLY = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
});

/** `27 Nov 2026, 12:15:52 pm IST` — the default everywhere in the panel. */
export function istDateTime(value: string | number | Date | null | undefined, fallback = '—'): string {
  const date = parseStoredTime(value);
  if (!date) return fallback;
  return `${DATE_TIME.format(date)} IST`;
}

/** `27 Nov 2026` — for columns where the day is all that matters. */
export function istDate(value: string | number | Date | null | undefined, fallback = '—'): string {
  const date = parseStoredTime(value);
  return date ? DATE_ONLY.format(date) : fallback;
}

/** `12:15 pm` — for a clock beside other IST values. */
export function istTime(value: string | number | Date | null | undefined, fallback = '—'): string {
  const date = parseStoredTime(value);
  return date ? TIME_ONLY.format(date) : fallback;
}

/**
 * `YYYY-MM-DD` of an IST instant — for grouping and for anything the owner reads
 * as "today". Using the UTC day instead makes work done after 5:30 am IST look
 * like it happened yesterday.
 */
export function istDayKey(value: string | number | Date | null | undefined): string | null {
  const date = parseStoredTime(value);
  if (!date) return null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
  return parts; // en-CA formats as YYYY-MM-DD
}
