/**
 * SECOND-WAVE MOTION — five places that used to change instantly, and the rules
 * that keep them from costing anything.
 *
 * Constraints from the owner's brief, asserted rather than trusted:
 *   - transforms and opacity only (no layout property is ever animated);
 *   - every animation is gated on `prefers-reduced-motion: no-preference`;
 *   - nothing animates on first paint — in particular never the LCP image or the
 *     server-rendered search results;
 *   - no animation library (the existing motion guard already pins that).
 */
import fs from 'fs';
import path from 'path';

const css = fs.readFileSync(path.join(process.cwd(), 'src/app/globals.css'), 'utf8');
const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

const NEW_KEYFRAMES = ['panel-in', 'frame-in', 'scrim-in', 'drawer-in', 'bar-in'];
const NEW_CLASSES = ['.panel-in', '.frame-in', '.scrim-in', '.drawer-in', '.bar-in'];

/** Every `@media (prefers-reduced-motion: no-preference) { ... }` block, by span. */
function reducedMotionGateSpans(): Array<[number, number]> {
  const spans: Array<[number, number]> = [];
  const marker = '@media (prefers-reduced-motion: no-preference)';
  let at = css.indexOf(marker);
  while (at !== -1) {
    let depth = 0;
    let index = css.indexOf('{', at);
    const from = index;
    for (; index < css.length; index += 1) {
      if (css[index] === '{') depth += 1;
      else if (css[index] === '}') {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    spans.push([from, index]);
    at = css.indexOf(marker, index);
  }
  return spans;
}

/**
 * A class is gated only if the rule that declares its animation sits INSIDE a
 * no-preference block. Searching backwards for "some earlier gate" is not
 * enough — that passes for a rule inserted before the block, which is exactly
 * the mistake this guard exists to catch (proven by red-run, 2026-11-28).
 */
function isGatedInReducedMotion(className: string): boolean {
  const ruleIndex = css.indexOf(`${className} {`);
  if (ruleIndex === -1) return false;
  return reducedMotionGateSpans().some(([from, to]) => ruleIndex > from && ruleIndex < to);
}

function keyframeBody(name: string): string {
  const start = css.indexOf(`@keyframes ${name} {`);
  expect(`${name}: found`).toBe(`${name}: ${start !== -1 ? 'found' : 'missing'}`);
  let depth = 0;
  let index = css.indexOf('{', start);
  const from = index;
  for (; index < css.length; index += 1) {
    if (css[index] === '{') depth += 1;
    else if (css[index] === '}') {
      depth -= 1;
      if (depth === 0) break;
    }
  }
  return css.slice(from + 1, index);
}

describe('second-wave motion', () => {
  it('animates only transform and opacity', () => {
    const layoutProperties = /(^|[^-])\b(width|height|top|left|right|bottom|margin|padding|inset|grid-template|font-size)\s*:/;
    for (const name of NEW_KEYFRAMES) {
      const body = keyframeBody(name);
      // [keyframe, does-it-animate-a-layout-property] — printing the name makes
      // a failure say which keyframe broke the rule.
      expect([name, /transform|opacity/.test(body)]).toEqual([name, true]);
      expect([name, layoutProperties.test(body)]).toEqual([name, false]);
    }
  });

  it('every new class is gated on prefers-reduced-motion: no-preference', () => {
    for (const className of NEW_CLASSES) {
      expect([className, css.includes(`${className} {`)]).toEqual([className, true]);
      expect([className, isGatedInReducedMotion(className)]).toEqual([className, true]);
    }
  });

  it('the blanket reduced-motion rule still neutralises everything else', () => {
    const reduceBlock = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduceBlock).toContain('animation-duration: 0.01ms');
    expect(reduceBlock).toContain('transition-duration: 0.01ms');
    expect(reduceBlock).toContain('scroll-behavior: auto');
  });

  it('the gallery never fades the first frame (that frame is the LCP)', () => {
    const gallery = read('src/components/public/ProductGallery.tsx');
    // The class exists only after the visitor has chosen a frame…
    expect(gallery).toContain("const [hasBrowsed, setHasBrowsed] = useState(false)");
    expect(gallery).toContain("${hasBrowsed ? 'frame-in' : ''}");
    expect(gallery).toContain('setHasBrowsed(true)');
    // …and the first frame keeps the high fetch priority the LCP needs.
    expect(gallery).toContain("fetchPriority={hasBrowsed ? 'auto' : 'high'}");
    // The fade starts at 0.35, never 0: a faint frame still reads as an image.
    expect(keyframeBody('frame-in')).toMatch(/from\s*\{\s*opacity:\s*0?\.35/);
  });

  it('search results animate only after a client fetch, never on the server paint', () => {
    const client = read('src/app/(public)/search/SearchClient.tsx');
    expect(client).toContain('const [resultsVersion, setResultsVersion] = useState(0)');
    expect(client).toContain("className={resultsVersion > 0 ? 'fade-in-up' : undefined}");
    // The version only advances in the fetch success path.
    const success = client.slice(client.indexOf('setResults(payload)'));
    expect(success.slice(0, 120)).toContain('setResultsVersion');
  });

  it('the new motion is wired where it was meant to be, and nowhere else', () => {
    expect(read('src/components/public/Header.tsx')).toContain('panel-in absolute');
    expect(read('src/components/public/Header.tsx')).toContain('scrim-in absolute inset-0');
    expect(read('src/components/public/Header.tsx')).toContain('drawer-in absolute inset-y-0');
    expect(read('src/components/public/Header.tsx')).toContain('transition-shadow duration-200');
    expect(read('src/components/public/MobileBuyBar.tsx')).toContain('bar-in fixed');
    // Chips transition colour only — no size or position animation.
    expect(css).toMatch(/\.chip \{[^}]*transition: background-color 160ms/);
  });

  it('the drawer and the mega-panel animate on open only (mounted-on-open components)', () => {
    const header = read('src/components/public/Header.tsx');
    // Both panels are conditionally rendered, so the animation replays per open
    // and there is no "stuck mid-transition" state to recover from.
    expect(header).toContain('{menuOpen && (');
    expect(header).toContain('{mobileOpen && (');
  });
});
