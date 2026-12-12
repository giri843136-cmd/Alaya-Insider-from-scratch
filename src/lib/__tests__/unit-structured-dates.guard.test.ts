/**
 * MACHINE DATES — ISO 8601 everywhere a crawler reads one.
 *
 * SQLite hands back `YYYY-MM-DD HH:MM:SS`. That is fine for a human in the
 * admin panel and NOT fine for anything that parses dates by spec:
 *
 *   - schema.org `DateTime` (and Google's Article validator) wants
 *     `YYYY-MM-DDTHH:MM:SS[Z|±hh:mm]`;
 *   - `<lastmod>` in a sitemap wants a W3C datetime, same shape.
 *
 * Both surfaces were emitting the spaced form. Google tends to be forgiving
 * about `datePublished` and silently ignores an unparseable `lastmod`, which
 * is the worst failure mode: no error, just a signal that never arrives. The
 * assertions below pin the conversion, and pin that the two call sites use it
 * rather than passing the raw column through again.
 */
import fs from 'fs';
import path from 'path';

import { isoDateTime } from '../structured-data';

const read = (rel: string): string => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

describe('isoDateTime', () => {
  it('converts SQLite’s spaced UTC form to ISO 8601', () => {
    expect(isoDateTime('2026-11-24 06:07:08')).toBe('2026-11-24T06:07:08.000Z');
  });

  it('leaves an already-ISO value alone (same instant, not a different one)', () => {
    expect(isoDateTime('2026-11-24T06:07:08Z')).toBe('2026-11-24T06:07:08.000Z');
    expect(isoDateTime('2026-11-24T06:07:08.123Z')).toBe('2026-11-24T06:07:08.123Z');
  });

  it('returns undefined rather than guessing when there is no usable date', () => {
    for (const bad of ['', '   ', null, undefined, 'not-a-date', '0', 0, 1700000000000, new Date()]) {
      expect(isoDateTime(bad)).toBeUndefined();
    }
  });

  it('never emits the spaced form', () => {
    expect(isoDateTime('2026-11-24 06:07:08')).not.toContain(' ');
    expect(isoDateTime('2026-01-02 03:04:05')).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/);
  });
});

describe('the article graph uses it', () => {
  const page = read('src/app/(public)/journal/[slug]/page.tsx');

  it('formats both dates through isoDateTime', () => {
    expect(page).toContain('isoDateTime(article.published_at)');
    expect(page).toContain('isoDateTime(article.updated_at)');
  });

  it('no longer passes the raw columns straight into the graph', () => {
    expect(page).not.toContain('"datePublished": article.published_at');
    expect(page).not.toContain('"dateModified": article.updated_at');
  });

  it('always names an author — the byline when there is one, the publisher otherwise', () => {
    // Google's Article spec lists `author` as required. Emitting the site as
    // the author when the row has no byline is a true statement; inventing a
    // person's name would not be.
    expect(page).toContain('"@type": "Organization", "name": identity.name');
    expect(page).toMatch(/author:\s*article\.author_name/);
  });
});

describe('the sitemap uses it', () => {
  const sitemap = read('src/lib/sitemap-entries.ts');

  it('formats every lastModified through isoDateTime', () => {
    const raw = sitemap.match(/lastModified:\s*(\w+)\.updated_at/g) || [];
    expect(raw).toEqual([]);
    expect((sitemap.match(/lastModified:\s*isoDateTime\(/g) || []).length).toBeGreaterThanOrEqual(5);
  });

  it('imports the helper from the one structured-data module', () => {
    expect(sitemap).toContain("import { isoDateTime } from '@/lib/structured-data'");
  });
});
