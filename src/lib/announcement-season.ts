/**
 * A seasonal announcement is shown only in its season. The seeded line "New:
 * Summer essentials now curated" was still on the homepage in January.
 *
 * Nothing is rewritten or deleted: the owner's text stays in the database and
 * returns when its season does. Text naming no season, or more than one, always shows.
 * Months are the Indian calendar, the store's primary market.
 */
const SEASONS: ReadonlyArray<{ word: RegExp; months: readonly number[] }> = [
  { word: /\bsummer\b/i, months: [3, 4, 5, 6] },
  { word: /\bmonsoon\b/i, months: [6, 7, 8, 9] },
  { word: /\bwinter\b/i, months: [11, 12, 1, 2] },
];

export function announcementInSeason(text: string, now: Date = new Date()): boolean {
  const named = SEASONS.filter((season) => season.word.test(text));
  if (named.length !== 1) return true;
  const month = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', month: 'numeric' }).format(now));
  return named[0].months.includes(month);
}
