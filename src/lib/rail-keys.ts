/**
 * Keyboard support for the horizontal product rail — the decision and the
 * arithmetic, separated from the DOM so they can be tested. There is no jsdom
 * in this repo (and adding one for a scroll calculation would be a poor trade),
 * so anything that matters lives here as a pure function.
 *
 * WHAT THIS DELIBERATELY DOES NOT DO:
 *
 *  - it does not touch ArrowUp / ArrowDown / PageUp / PageDown / Space, so the
 *    rail can never swallow the page's own vertical scrolling;
 *  - it does not capture keys while a child (a product link) has focus — the
 *    component only listens on the track itself, so a keyboard user tabbing
 *    through the cards keeps normal link behaviour;
 *  - it does not animate anything itself. The component decides between
 *    `smooth` and `auto` from `prefers-reduced-motion`.
 */
export type RailAction = 'left' | 'right' | 'home' | 'end';

/**
 * Map a key to a rail action. Returns `null` for every key the rail must leave
 * alone — the point of the function is that the ignore-list is explicit.
 *
 * `rtl` inverts the arrows only. Home/End always mean "start of the content" and
 * "end of the content", which is what a reader expects in either direction.
 */
export function railKeyAction(key: string, opts: { rtl?: boolean } = {}): RailAction | null {
  switch (key) {
    case 'ArrowLeft':
      return opts.rtl ? 'right' : 'left';
    case 'ArrowRight':
      return opts.rtl ? 'left' : 'right';
    case 'Home':
      return 'home';
    case 'End':
      return 'end';
    default:
      return null;
  }
}

export interface RailMetrics {
  scrollLeft: number;
  clientWidth: number;
  scrollWidth: number;
  /** One card plus one gap, in px. */
  step: number;
}

/**
 * Where the track should scroll to for a given action, clamped to the range the
 * browser will actually honour. Clamping here (rather than relying on
 * `scrollTo` to clamp silently) means the value can be asserted in a test — a
 * rail that tries to scroll to -400 is a bug even if nothing visibly breaks.
 */
export function railScrollTarget(action: RailAction, m: RailMetrics): number {
  const max = Math.max(0, m.scrollWidth - m.clientWidth);
  const clamp = (n: number) => Math.min(max, Math.max(0, n));

  switch (action) {
    case 'left':
      return clamp(m.scrollLeft - m.step);
    case 'right':
      return clamp(m.scrollLeft + m.step);
    case 'home':
      return 0;
    case 'end':
      return max;
  }
}

/** A sane step when the first card cannot be measured (fonts still loading). */
export const FALLBACK_STEP = 220;
