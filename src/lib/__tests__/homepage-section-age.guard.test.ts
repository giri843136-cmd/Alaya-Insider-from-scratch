/**
 * UNIT N (owner ruling, 2026-09-26): the D3 finding was a stale seasonal
 * banner ("New: Summer essentials now curated") sitting visible on the
 * homepage into late September because NOTHING in the admin surfaces a
 * section's age. Ruling: "Add to the admin homepage list the date a section
 * was last edited and whether it is currently visible, so a seasonal line
 * cannot sit unnoticed for months; test that a stale visible row shows the
 * age. Change no copy."
 *
 * This suite pins:
 *   1. the age label helper (stale rows show an honest age; the
 *      seasonal-banner class is the 90-day case),
 *   2. the visibility label (Visible/Hidden — the state the checkbox
 *      already edits but the list never showed),
 *   3. the admin page WIRES both (source pin),
 *   4. GET /api/admin/homepage keeps returning updated_at + is_visible per
 *      section (the API already spreads the full row — pinned so a future
 *      projection cannot silently drop the data the UI needs).
 *
 * NO COPY IS CHANGED anywhere by this unit — the banner text itself remains
 * the owner's.
 */
import Database from 'better-sqlite3';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'fs';
import { join } from 'path';
import os from 'os';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = os.tmpdir() + `/alaya-section-age-${Date.now()}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));

jest.mock('uuid', () => ({
  v4: () => `u-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
}));

describe('UNIT N: a stale section cannot hide its age in the admin', () => {
  it('the age label names the staleness — the seasonal-banner class (90 days) shows 90 days', async () => {
    const { sectionAgeLabel } = await import('@/lib/admin-homepage-display');
    const now = new Date('2026-09-26T12:00:00Z');
    expect(sectionAgeLabel(undefined, now)).toBe('never edited');
    expect(sectionAgeLabel('not a date', now)).toBe('unknown');
    expect(sectionAgeLabel('2026-06-28 12:00:00', now)).toBe('edited 90 days ago'); // the stale-banner class
    expect(sectionAgeLabel('2026-09-25 12:00:00', now)).toBe('edited 1 day ago');
    expect(sectionAgeLabel('2026-09-26 08:00:00', now)).toBe('edited 4h ago');
  });

  it('the visibility label renders the checkbox state the list never showed', async () => {
    const { sectionVisibilityLabel } = await import('@/lib/admin-homepage-display');
    expect(sectionVisibilityLabel(1)).toBe('Visible');
    expect(sectionVisibilityLabel(true)).toBe('Visible');
    expect(sectionVisibilityLabel(0)).toBe('Hidden');
    expect(sectionVisibilityLabel(undefined)).toBe('Hidden');
  });

  it('RENDER: the section meta renders the age and the visibility badge as real markup', async () => {
    const { SectionMeta } = await import('@/lib/admin-homepage-display');
    // Fixtures are RELATIVE to now, never absolute: this suite previously
    // pinned 2026-09-19 as "fresh", which silently aged into a stale row and
    // turned the quiet-state assertion red with the calendar (time bomb).
    const daysAgo = (n: number) => {
      const d = new Date(Date.now() - n * 86_400_000);
      const p = (v: number) => String(v).padStart(2, '0');
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} 12:00:00`;
    };
    const html = renderToStaticMarkup(
      createElement(SectionMeta, { updatedAt: daysAgo(3), isVisible: 1, sectionKey: 'announcement' }),
    );
    expect(html).toMatch(/edited \d+ days ago/); // a visible row SHOWS its age
    expect(html).toContain('text-gray-400'); // non-stale age renders quiet
    expect(html).toContain('Visible');
    // the seasonal-banner class: a months-old visible row is flagged stale:
    const stale = renderToStaticMarkup(
      createElement(SectionMeta, { updatedAt: daysAgo(120), isVisible: 1, sectionKey: 'announcement' }),
    );
    expect(stale).toContain('stale: review this copy');
    expect(stale).toMatch(/edited \d+ days ago/);
    expect(stale).toContain('text-amber-600');
    const hidden = renderToStaticMarkup(
      createElement(SectionMeta, { updatedAt: null, isVisible: 0, sectionKey: 'popular' }),
    );
    expect(hidden).toContain('Hidden');
    expect(hidden).toContain('never edited');
  });

  it('WIRING: the admin homepage page renders the age + visibility for every section', () => {
    const src = readFileSync(
      join(process.cwd(), 'src', 'app', 'admin', 'homepage', 'page.tsx'),
      'utf8',
    );
    const missing: string[] = [];
    if (!src.includes('SectionMeta')) missing.push('SectionMeta');
    expect(
      missing.length === 0 ? '' :
      `ADMIN HOMEPAGE NOT WIRED: src/app/admin/homepage/page.tsx does not use ${missing.join(', ')} — a seasonal line can sit unnoticed for months (the D3 finding). UNIT N requires the last-edited age and visibility on every section row.`,
    ).toBe('');
  });

  it('API: GET /api/admin/homepage keeps returning updated_at + is_visible per section', async () => {
    const { initializeDatabase, seedRoles, seedAdmin, seedHomepageSections } =
      await import('@/lib/schema');
    initializeDatabase();
    seedRoles();
    seedAdmin();
    seedHomepageSections();
    const { GET } = await import('@/app/api/homepage/route');
    const res = await GET();
    const body = await res.json();
    const sections = body.sections || [];
    expect(sections.length).toBeGreaterThan(0);
    const missing = sections.filter((s: any) => !s.updated_at || s.is_visible === undefined);
    expect(
      missing.length === 0 ? '' :
      `ADMIN HOMEPAGE API DROPPED FIELDS: ${missing.length}/${sections.length} sections lack updated_at or is_visible — the UI cannot show the age the UNIT N ruling requires.`,
    ).toBe('');
  });
});
