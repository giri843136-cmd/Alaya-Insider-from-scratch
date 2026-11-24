/**
 * READING PROGRESS — the arithmetic behind the 3px line on journal articles.
 *
 * The bar is the only motion on the site that reports a *fact*, so it gets its
 * own tests. The rules being pinned:
 *
 *   - the range is the article body, not the document (100% at the last line
 *     of prose, not in the footer);
 *   - the value is clamped, so a rubber-band overscroll cannot paint 130%;
 *   - a body too short to read is given no bar at all;
 *   - the bar is hidden before the reader reaches the body and after they have
 *     left it.
 */
import { computeReadingProgress, MIN_VIEWPORTS } from '../reading-progress';

const viewport = 800;

/** A body 5 screens tall, its top currently at the top of the viewport. */
const tall = { height: 4000, viewport };

describe('reading progress — the range is the article', () => {
  it('is 0 when the body has not been entered yet', () => {
    const r = computeReadingProgress({ ...tall, top: 200, bottom: 4200 });
    expect(r.progress).toBe(0);
    expect(r.visible).toBe(false);
  });

  it('is 0 at the moment the body top reaches the viewport top', () => {
    const r = computeReadingProgress({ ...tall, top: 0, bottom: 4000 });
    expect(r.progress).toBe(0);
    expect(r.visible).toBe(false); // a bar that starts full of nothing says nothing
  });

  it('is 0.5 halfway through the body', () => {
    // span = 4000 - 800 = 3200; half of it has scrolled past
    const r = computeReadingProgress({ ...tall, top: -1600, bottom: 2400 });
    expect(r.progress).toBeCloseTo(0.5, 5);
    expect(r.visible).toBe(true);
  });

  it('reaches 1 exactly at the last line of prose, not at the footer', () => {
    // bottom == viewport bottom: the reader can see the end of the body
    const r = computeReadingProgress({ ...tall, top: -3200, bottom: 800 });
    expect(r.progress).toBe(1);
    expect(r.visible).toBe(true);
  });

  it('stays at 1 for the footer, and then goes away', () => {
    const stillReading = computeReadingProgress({ ...tall, top: -4000, bottom: 0 });
    expect(stillReading.progress).toBe(1);
    const gone = computeReadingProgress({ ...tall, top: -5000, bottom: -1000 });
    expect(gone.progress).toBe(1);
    expect(gone.visible).toBe(false);
  });

  it('clamps a rubber-band overscroll instead of painting 130%', () => {
    const r = computeReadingProgress({ ...tall, top: 900, bottom: 4900 });
    expect(r.progress).toBe(0);
  });
});

describe('reading progress — short articles and bad input', () => {
  it(`gives no bar to a body under ${MIN_VIEWPORTS} viewports`, () => {
    const short = { height: 900, viewport, top: -100, bottom: 800 };
    const r = computeReadingProgress(short);
    expect(r).toEqual({ progress: 0, visible: false });
  });

  it('gives a bar as soon as the body is tall enough to read', () => {
    const justEnough = { height: viewport * MIN_VIEWPORTS + 10, viewport, top: -100, bottom: 0 };
    const r = computeReadingProgress({ ...justEnough, bottom: justEnough.height - 100 });
    expect(r.visible).toBe(true);
    expect(r.progress).toBeGreaterThan(0);
  });

  it('refuses to divide by a zero viewport', () => {
    expect(computeReadingProgress({ height: 4000, top: -100, bottom: 3900, viewport: 0 }))
      .toEqual({ progress: 0, visible: false });
  });

  it('refuses to divide by an unmeasured body', () => {
    expect(computeReadingProgress({ height: NaN, top: -100, bottom: 0, viewport }))
      .toEqual({ progress: 0, visible: false });
  });
});

describe('reading progress — the component cleans up after itself', () => {
  const src = require('fs').readFileSync(
    require('path').join(process.cwd(), 'src/components/public/ReadingProgress.tsx'),
    'utf8',
  ) as string;

  it('listens passively and never uses React state for scroll', () => {
    expect(src).toContain('{ passive: true }');
    expect(src).not.toContain('useState');
  });

  it('schedules at most one frame per scroll burst', () => {
    expect(src).toContain('requestAnimationFrame');
    expect(src).toContain('if (frame) return;');
  });

  it('removes both listeners and the observer on unmount', () => {
    expect(src).toContain("removeEventListener('scroll'");
    expect(src).toContain("removeEventListener('resize'");
    expect(src).toContain('cancelAnimationFrame');
    expect(src).toContain('ro?.disconnect()');
  });

  it('re-measures when the body resizes (late images, rotation, fonts)', () => {
    expect(src).toContain('ResizeObserver');
    expect(src).toContain('document.fonts');
  });

  it('keeps the bar out of the accessibility tree — it is not content', () => {
    expect(src).toContain('aria-hidden="true"');
  });
});
