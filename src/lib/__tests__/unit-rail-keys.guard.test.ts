/**
 * THE PRODUCT RAIL — keyboard support (2026-11-24).
 *
 * The rail is a horizontal scroll container on the homepage, in the catalogue
 * and on category pages. It had visible arrows and a swipeable track but no
 * keyboard path, which is the classic "mouse-only carousel". These tests pin
 * the two things that make the fix safe:
 *
 *  1. The ignore-list is explicit. ArrowUp / ArrowDown / PageUp / PageDown /
 *     Space / Escape / Tab must return `null` — a rail that swallows the page's
 *     vertical scroll is worse than one with no keys at all.
 *  2. Targets are clamped. Scrolling to -400 or past the end is a bug even when
 *     the browser clamps it silently, so the arithmetic is asserted directly.
 *
 * There is no jsdom in this repo and no plan to add one: everything that can be
 * wrong lives in `src/lib/rail-keys.ts` as a pure function.
 */
import fs from 'fs';
import path from 'path';
import { FALLBACK_STEP, railKeyAction, railScrollTarget, type RailMetrics } from '../rail-keys';

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

describe('rail keys — what the rail answers', () => {
  it('maps the four browsing keys', () => {
    expect(railKeyAction('ArrowLeft')).toBe('left');
    expect(railKeyAction('ArrowRight')).toBe('right');
    expect(railKeyAction('Home')).toBe('home');
    expect(railKeyAction('End')).toBe('end');
  });

  it('leaves vertical scrolling and paging alone', () => {
    for (const key of ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', ' ', 'Escape', 'Tab', 'Enter', 'a']) {
      expect([key, railKeyAction(key)]).toEqual([key, null]);
    }
  });

  it('inverts the arrows in a right-to-left context but not Home/End', () => {
    expect(railKeyAction('ArrowLeft', { rtl: true })).toBe('right');
    expect(railKeyAction('ArrowRight', { rtl: true })).toBe('left');
    expect(railKeyAction('Home', { rtl: true })).toBe('home');
    expect(railKeyAction('End', { rtl: true })).toBe('end');
  });
});

describe('rail keys — where it scrolls', () => {
  // five 228px cards + four 16px gaps inside an 800px viewport
  const m: RailsMetrics = { scrollLeft: 0, clientWidth: 800, scrollWidth: 1204, step: 244 };
  type RailsMetrics = RailMetrics;

  it('moves one card per arrow', () => {
    expect(railScrollTarget('right', m)).toBe(244);
    expect(railScrollTarget('left', { ...m, scrollLeft: 500 })).toBe(256);
  });

  it('jumps to the true ends on Home and End', () => {
    expect(railScrollTarget('home', { ...m, scrollLeft: 300 })).toBe(0);
    expect(railScrollTarget('end', m)).toBe(404); // 1204 - 800
  });

  it('never scrolls past the start', () => {
    expect(railScrollTarget('left', { ...m, scrollLeft: 100 })).toBe(0);
    expect(railScrollTarget('left', { ...m, scrollLeft: 0 })).toBe(0);
  });

  it('never scrolls past the end', () => {
    expect(railScrollTarget('right', { ...m, scrollLeft: 404 })).toBe(404);
    expect(railScrollTarget('right', { ...m, scrollLeft: 380 })).toBe(404);
  });

  it('is a no-op when the rail fits on screen', () => {
    const tight = { ...m, scrollWidth: 700 };
    expect(railScrollTarget('end', tight)).toBe(0);
    expect(railScrollTarget('right', tight)).toBe(0);
  });

  it('has a sane step when the first card is not measurable yet', () => {
    expect(FALLBACK_STEP).toBeGreaterThan(100);
    expect(FALLBACK_STEP).toBeLessThan(400);
  });
});

describe('rail keys — the component wiring', () => {
  const rail = read('src/components/public/ProductRail.tsx');

  it('makes the track focusable and names it', () => {
    expect(rail).toContain('tabIndex={0}');
    expect(rail).toContain('aria-label={`${title} — product rail');
    expect(rail).toContain('onKeyDown={onKeyDown}');
  });

  it('ignores keys pressed inside a card, and browser shortcuts', () => {
    expect(rail).toContain('if (e.target !== e.currentTarget) return;');
    expect(rail).toContain('if (e.metaKey || e.ctrlKey || e.altKey) return;');
  });

  it('respects prefers-reduced-motion in both the arrows and the keys', () => {
    expect(rail).toContain("prefers-reduced-motion: reduce");
    expect(rail).toMatch(/behavior: scrollBehavior\(\)/);
  });

  it('measures the step instead of hard-coding it', () => {
    expect(rail).toContain('getBoundingClientRect().width');
    expect(rail).toContain('columnGap');
  });
});

describe('hero carousel — autoplay is opt-in', () => {
  const carousel = read('src/components/public/HeroCarousel.tsx');

  it('defaults to not moving on its own', () => {
    expect(carousel).toContain('autoplay = false');
    expect(carousel).not.toContain('autoplay = true');
  });

  it('turns autoplay off for a reduced-motion visitor', () => {
    expect(carousel).toContain('prefers-reduced-motion: reduce');
    expect(carousel).toContain('const autoPlaying = autoplay && !reduceMotion;');
  });

  it('is not rendered with autoplay anywhere in the app', () => {
    const appFiles: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(path.join(process.cwd(), dir), { withFileTypes: true })) {
        const rel = `${dir}/${entry.name}`;
        if (entry.isDirectory()) walk(rel);
        else if (/\.(tsx|ts)$/.test(entry.name)) appFiles.push(rel);
      }
    };
    walk('src/app');
    const offenders = appFiles.filter((f) => /<HeroCarousel[^>]*autoplay/.test(read(f)));
    expect(offenders).toEqual([]);
  });
});
