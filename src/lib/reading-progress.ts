/**
 * The reading-progress arithmetic, separated from the DOM so it can be tested
 * (and re-read) without a browser.
 *
 * Inputs are the article body's geometry: where its top is relative to the
 * viewport (`top`, from getBoundingClientRect), its height, and where its
 * bottom is. Output is the 0–1 fraction of the *article* that has been read
 * and whether the bar should be on screen at all.
 *
 * The three rules, and the reason for each:
 *
 *  1. The range is the article, not the page. `span = height - viewport` is the
 *     distance the body must travel for the reader to have reached its end —
 *     so 100% happens at the last line of prose, not at the footer.
 *  2. Short articles get no bar. If the body is less than one and a half
 *     viewports tall, the bar would either start full or never move; both are
 *     noise, so it stays hidden.
 *  3. The bar appears only once the reader is inside the article (progress > 0)
 *     and disappears when the body has scrolled past. A bar that is visible on
 *     load tells the reader nothing.
 */
export interface ReadingGeometry {
  /** Article top relative to the viewport (negative once scrolled past). */
  top: number;
  /** Article height in px. */
  height: number;
  /** Article bottom relative to the viewport. */
  bottom: number;
  /** Viewport height in px. */
  viewport: number;
}

export interface ReadingProgressResult {
  /** 0–1. 0 when the reader has not entered the body yet. */
  progress: number;
  /** False for a too-short body, and while the body is off screen. */
  visible: boolean;
}

/** A body shorter than this many viewports does not get a bar. */
export const MIN_VIEWPORTS = 1.5;

/** Below this many px of remaining body, the bar is considered finished. */
const EXIT_MARGIN = 80;

export function computeReadingProgress({ top, height, bottom, viewport }: ReadingGeometry): ReadingProgressResult {
  // Guard against a zero/unknown viewport and an unmeasured body.
  if (!Number.isFinite(height) || !Number.isFinite(viewport) || viewport <= 0) {
    return { progress: 0, visible: false };
  }

  const span = height - viewport;
  if (span < viewport * (MIN_VIEWPORTS - 1)) {
    return { progress: 0, visible: false };
  }

  const travelled = -top;
  const ratio = travelled / span;
  const progress = Math.min(1, Math.max(0, ratio));

  return { progress, visible: progress > 0 && bottom > EXIT_MARGIN };
}
