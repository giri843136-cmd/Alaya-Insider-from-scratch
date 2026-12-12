/**
 * MOTION — the guard for the site-wide motion layer (2026-11-24).
 *
 * The brief was "add motion wherever we can". The risk in that sentence is
 * content that only appears if JavaScript runs, or an entrance that fights the
 * locked layout. This suite pins the things that keep it honest, and one of
 * them is a bug this suite previously shipped:
 *
 *   1. NO NEW RUNTIME DEPENDENCY. The system is CSS + two small client
 *      components. A motion library appearing in package.json has to be a
 *      decision somebody makes on purpose.
 *
 *   2. NOTHING IS HIDDEN WITHOUT JS. The hidden state is `.reveal-pending`,
 *      which only the observer adds, node by node, to elements it has already
 *      decided are below the fold. The string appears in zero bytes of HTML.
 *
 *   3. A NODE ADDED AFTER MOUNT IS NEVER HIDDEN. The first cut hid
 *      `.reveal-ready [data-reveal]`, which also hid cards that client
 *      components render later (search results, the saved list, a filtered
 *      catalogue) — the observer never saw them, so they stayed invisible.
 *      The registration model fixes it; these assertions keep it fixed.
 *
 *   4. REDUCED MOTION IS A REAL BRANCH, not a comment.
 *
 *   5. THE SURFACES ARE ACTUALLY WIRED, per page family.
 */
import fs from 'fs';
import path from 'path';
import { REVEAL_MARGIN, isEligible, shouldAnimate } from '../reveal-policy';

const read = (rel: string): string => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

describe('motion — no new dependency, no hidden content', () => {
  const pkg = JSON.parse(read('package.json'));

  it('adds no animation library', () => {
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    for (const banned of ['framer-motion', 'motion', 'gsap', 'react-spring', '@react-spring/web', 'animejs']) {
      expect([banned, deps[banned]]).toEqual([banned, undefined]);
    }
  });

  it('the stylesheet hides only registered nodes', () => {
    // strip comments: this file documents the bug it replaced, and the prose
    // contains the old selector
    const css = read('src/app/globals.css').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).toContain('.reveal-pending {');
    expect(css).toContain('.reveal-pending.is-visible {');
    // The native view-timeline block is a separate animation engine; keep
    // the observer fallback from introducing global hidden states.
    const nativeStart = css.indexOf('@supports (animation-timeline: view())');
    const nativeEnd = css.indexOf('/* ---------------------------------------------------------------------------\n   ENTRANCE MOTION', nativeStart);
    const observerCss = nativeStart >= 0 && nativeEnd > nativeStart
      ? css.slice(0, nativeStart) + css.slice(nativeEnd)
      : css;
    expect(/(^|\n)\[data-reveal\]\s*\{/.test(observerCss)).toBe(false);
    expect(/\.reveal-ready \[data-reveal\]/.test(observerCss)).toBe(false);
  });

  it('reduced motion overrides the registered nodes, not just the container', () => {
    const css = read('src/app/globals.css');
    const block = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(block).toContain('.reveal-pending.is-visible { opacity: 1; transform: none; transition: none; }');
  });

  it('the hero image is never hidden, clipped or covered — it is the LCP', () => {
    const css = read('src/app/globals.css');
    const settle = css.slice(css.indexOf('@keyframes hero-settle'));
    expect(settle.slice(0, settle.indexOf('}') + 1)).not.toContain('opacity');
  });
});

describe('motion — the observer', () => {
  const src = read('src/components/motion/RevealObserver.tsx');

  it('registers only nodes that are below the fold', () => {
    expect(src).toContain('isEligible(');
    expect(src).toContain("node.classList.add('reveal-pending')");
  });

  it('never adds a global hiding class to <html>', () => {
    expect(src).not.toContain("documentElement.classList.add");
  });

  it('checks prefers-reduced-motion and never animates for those visitors', () => {
    expect(src).toContain('prefers-reduced-motion: reduce');
    expect(src).toContain('reducedMotion: reduced');
    expect(src).toContain('if (!animate) return;');
  });

  it('defers to the browser’s own scroll-driven timeline when it exists', () => {
    expect(src).toContain("CSS.supports('animation-timeline: view()')");
  });

  it('native scroll timelines target the data-reveal marker authored by public pages', () => {
    const css = read('src/app/globals.css');
    const nativeStart = css.indexOf('@supports (animation-timeline: view())');
    const nativeEnd = css.indexOf('/* ---------------------------------------------------------------------------\\n   ENTRANCE MOTION', nativeStart);
    const native = css.slice(nativeStart, nativeEnd);
    expect(native).toContain('[data-reveal] {');
    expect(native).toContain('animation-timeline: view()');
    expect(native).not.toContain('.reveal {');
    expect(native).toContain('prefers-reduced-motion: no-preference');
  });

  it('unobserves after a one-shot reveal and disconnects on unmount', () => {
    expect(src).toContain('io.unobserve(entry.target)');
    expect(src).toContain('io.disconnect()');
  });

  it('renders nothing — no box, so the locked layout cannot shift', () => {
    expect(src).toContain('return null;');
  });

  it('is mounted once, in the public layout', () => {
    const layout = read('src/app/(public)/layout.tsx');
    expect(layout).toContain("import RevealObserver from '@/components/motion/RevealObserver'");
    expect(layout).toContain('<RevealObserver />');
  });
});

describe('motion — wired page families', () => {
  const count = (rel: string) => (read(rel).match(/data-reveal/g) || []).length;

  it('homepage: sections, card rows and the department grid', () => {
    expect(count('src/app/(public)/page.tsx')).toBeGreaterThanOrEqual(5);
    expect(read('src/components/public/CategoryShowcase.tsx')).toContain('data-reveal');
  });

  it('catalogue, category, product detail', () => {
    expect(read('src/components/public/ProductCard.tsx')).toContain('data-reveal');
    expect(count('src/app/(public)/category/[...slug]/page.tsx')).toBeGreaterThanOrEqual(1);
    expect(count('src/app/(public)/product/[slug]/page.tsx')).toBeGreaterThanOrEqual(4);
  });

  it('categories, collections, brands, journal, comparisons', () => {
    for (const rel of [
      'src/app/(public)/categories/page.tsx',
      // the collection plate carries the marker, so the index page itself has none
      'src/components/public/CollectionCard.tsx',
      'src/app/(public)/brands/page.tsx',
      'src/app/(public)/journal/(index)/page.tsx',
      'src/app/(public)/journal/[slug]/page.tsx',
      'src/app/(public)/compare/page.tsx',
      'src/app/(public)/compare/[slug]/page.tsx',
    ]) {
      expect([rel, count(rel) >= 1]).toEqual([rel, true]);
    }
  });

  it('stagger lives in a custom property, not one class per index', () => {
    expect(read('src/components/public/CategoryShowcase.tsx')).toContain("'--reveal-delay'");
    expect(read('src/components/public/ProductCard.tsx')).toContain("'--reveal-delay'");
  });
});

describe('motion — hero, article, saved list, newsletter', () => {
  it('the hero copy carries the mask; the hero image carries a settle', () => {
    const hero = read('src/components/public/EditorialHero.tsx');
    expect(hero).toContain('hero-copy');
    expect(hero).toContain('hero-media');
    // PERF 2026-11-26: the hero image moved to next/image so the LCP photograph
    // is served at the slot's own width (461 KB -> 16 KB). The claim this pin
    // exists for is unchanged: the LCP image is prioritised and never deferred.
    // `priority` is the Next 16 spelling of eager + fetchpriority=high, and
    // next/image emits decoding="async" itself.
    expect(hero).toContain('priority');
    expect(hero).not.toContain('loading="lazy"');
  });

  it('the article body is never hidden — only its furniture animates', async () => {
    const article = read('src/app/(public)/journal/[slug]/page.tsx');
    const body = article.slice(article.indexOf('className="article-content"'));
    expect(body.slice(0, 200)).toContain('data-reading-range');
    expect(body.slice(0, 200)).not.toContain('data-reveal');
  });

  it('the saved list does not rely on the page observer (it mounts late)', () => {
    expect(read('src/app/(public)/saved/SavedList.tsx')).toContain('card-in');
  });

  it('the newsletter announces success and shows a busy form while posting', () => {
    const nl = read('src/components/public/NewsletterBox.tsx');
    expect(nl).toContain('role="status"');
    expect(nl).toContain('aria-busy');
  });
});

describe('motion — content stays in the server HTML', () => {
  it('a ProductCard renders its name and its reveal marker without any JS', async () => {
    const { createElement } = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const ProductCard = (await import('@/components/public/ProductCard')).default;
    const html = renderToStaticMarkup(
      createElement(ProductCard, {
        product: {
          id: 'p1',
          slug: 'muji-aroma-diffuser',
          name: 'Muji Aroma Diffuser',
          primary_image: '/images/products/muji-aroma-diffuser.jpg',
          image_alt: 'Muji Aroma Diffuser',
        },
        index: 2,
      }),
    );
    expect(html).toContain('Muji Aroma Diffuser'); // content, not a placeholder
    expect(html).toContain('data-reveal'); // the motion marker
    expect(html).toContain('--reveal-delay:100ms'); // 2 * 50ms
    expect(html).not.toContain('reveal-pending'); // the hiding class is JS-only
  });
});

describe('motion — the reveal policy', () => {
  const viewport = 800;

  it('leaves anything on screen, or nearly on screen, alone', () => {
    expect(isEligible(0, viewport)).toBe(false);
    expect(isEligible(viewport, viewport)).toBe(false);
    expect(isEligible(viewport + REVEAL_MARGIN, viewport)).toBe(false); // the boundary itself
    expect(isEligible(viewport + REVEAL_MARGIN + 1, viewport)).toBe(true);
  });

  it('never animates for a reduced-motion visitor', () => {
    expect(shouldAnimate({ reducedMotion: true, nativeTimeline: false, hasIntersectionObserver: true })).toBe(false);
  });

  it('steps aside for a browser that can run the timeline itself', () => {
    expect(shouldAnimate({ reducedMotion: false, nativeTimeline: true, hasIntersectionObserver: true })).toBe(false);
  });

  it('does nothing when there is no observer to notice the node', () => {
    expect(shouldAnimate({ reducedMotion: false, nativeTimeline: false, hasIntersectionObserver: false })).toBe(false);
  });

  it('animates only when every condition is safe', () => {
    expect(shouldAnimate({ reducedMotion: false, nativeTimeline: false, hasIntersectionObserver: true })).toBe(true);
  });

  it('treats unmeasured geometry as ineligible rather than hiding it', () => {
    expect(isEligible(NaN, viewport)).toBe(false);
    expect(isEligible(5000, NaN)).toBe(false);
  });
});
