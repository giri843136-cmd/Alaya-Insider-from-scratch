/**
 * UNIT N (owner ruling, 2026-09-26): admin homepage section metadata — the
 * date a section was last edited and whether it is currently visible, shown
 * on every row of the admin homepage list "so a seasonal line cannot sit
 * unnoticed for months". The stale visible row renders its age AMBER (the
 * 90-day summer-banner class is the case this exists to catch).
 *
 * NO COPY IS CHANGED by this module — it renders only admin-facing labels
 * and never touches the section content itself (the banner text stays the
 * owner's).
 *
 * .tsx because SectionMeta is real JSX rendered by the admin page.
 */
import { createElement } from 'react';

/** Parse a SQLite datetime string as UTC; null when absent/unparseable. */
function parseSqliteDate(s: string | null | undefined): Date | null {
  if (!s || typeof s !== 'string') return null;
  const d = new Date(s.includes('T') ? s : s.replace(' ', 'T') + 'Z');
  return isNaN(d.getTime()) ? null : d;
}

/**
 * Age label: 'edited 90 days ago' / 'edited 1 day ago' / 'edited 4h ago' /
 * 'edited just now' / 'never edited' / 'unknown'.
 */
export function sectionAgeLabel(
  updatedAt: string | null | undefined,
  now: Date = new Date(),
): string {
  const d = parseSqliteDate(updatedAt);
  if (updatedAt === undefined || updatedAt === null || updatedAt === '') return 'never edited';
  if (!d) return 'unknown';
  const diffMs = now.getTime() - d.getTime();
  if (diffMs < 0) return 'edited just now';
  const days = Math.floor(diffMs / 86_400_000);
  if (days >= 1) return `edited ${days} day${days === 1 ? '' : 's'} ago`;
  const hours = Math.floor(diffMs / 3_600_000);
  if (hours >= 1) return `edited ${hours}h ago`;
  return 'edited just now';
}

/** Stale = last edited more than `staleDays` ago (30-day default). */
export function isSectionStale(
  updatedAt: string | null | undefined,
  staleDays = 30,
  now: Date = new Date(),
): boolean {
  const d = parseSqliteDate(updatedAt);
  if (!d) return false;
  return now.getTime() - d.getTime() > staleDays * 86_400_000;
}

export function sectionVisibilityLabel(isVisible: number | boolean | null | undefined): string {
  return isVisible ? 'Visible' : 'Hidden';
}

/** The per-row metadata line rendered in the admin homepage list. */
export function SectionMeta({
  updatedAt,
  isVisible,
  sectionKey,
}: {
  updatedAt?: string | null;
  isVisible?: number | boolean | null;
  sectionKey: string;
}) {
  const stale = isVisible && isSectionStale(updatedAt);
  return createElement(
    'span',
    { 'data-testid': `section-meta-${sectionKey}`, className: 'flex items-center gap-2 text-xs' },
    createElement(
      'span',
      {
        className: isVisible
          ? 'font-medium text-green-600'
          : 'font-medium text-gray-400',
      },
      sectionVisibilityLabel(isVisible),
    ),
    createElement('span', { className: 'text-gray-300' }, '·'),
    createElement(
      'span',
      { className: stale ? 'text-amber-600 font-medium' : 'text-gray-400' },
      sectionAgeLabel(updatedAt),
      stale ? ' — stale: review this copy' : '',
    ),
  );
}
