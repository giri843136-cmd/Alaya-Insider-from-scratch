/**
 * MOTION — the guard for the entrance-motion layer (2026-11-24).
 *
 * The brief was "add motion wherever we can". The risk in that sentence is
 * content that only appears if JavaScript runs, or an animation that fights the
 * locked layout. This suite pins the four things that keep it honest:
 *
 *   1. NO NEW RUNTIME DEPENDENCY. The system is CSS + one IntersectionObserver.
 *      If a motion library appears in package.json, that is a decision someone
 *      has to make on purpose, not a side effect of adding a fade.
 *
 *   2. NOTHING IS HIDDEN WITHOUT JS. The hidden state is scoped to
 *      `.reveal-ready`, which only the observer adds — and the observer marks
 *      everything already on screen visible BEFORE it adds that class. The
 *      ordering assertion below is the whole safety property.
 *
 *   3. REDUCED MOTION IS A REAL BRANCH, not a comment: the observer checks the
 *      media query and the stylesheet overrides the children too.
 *
 *   4. THE SURFACES ARE ACTUALLY WIRED. A motion layer applied to nothing is
 *      what this repo already had — `.reveal`, `.reveal-ready` and
 *      `--reveal-delay` shipped months ago with zero consumers in `src/`.
 */
import fs from 'fs';
import path from 'path';

const read = (rel: string): string => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

describe('motion — no new dependency, no hidden content', () => {
  const pkg = JSON.parse(read('package.json'));

  it('adds no animation library', () => {
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    for (const banned of ['framer-motion', 'motion', 'gsap', 'react-spring', '@react-spring/web', 'animejs']) {
      expect([banned, deps[banned]]).toEqual([banned, undefined]);
    }
  });

  it('the stylesheet hides nothing unless the observer has said so', () => {
    const css = read('src/app/globals.css');
    // every hiding rule is scoped under .reveal-ready
    expect(css).toContain('.reveal-ready [data-reveal] {');
    expect(css).toContain('.reveal-ready [data-reveal].is-visible {');
    // and a bare [data-reveal] rule would be a page that never shows content
    expect(/(^|\n)\[data-reveal\]\s*\{/.test(css)).toBe(false);
  });

  it('reduced motion overrides the children, not just the container', () => {
    const css = read('src/app/globals.css');
    const block = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(block).toContain('.reveal-ready [data-reveal] { opacity: 1; transform: none; }');
  });
});

describe('motion — the observer', () => {
  const src = read('src/components/motion/RevealObserver.tsx');

  it('marks in-view elements visible BEFORE adding the hiding class', () => {
    const markVisible = src.indexOf('if (inView(n)) n.classList.add');
    const addReady = src.indexOf("root.classList.add('reveal-ready')");
    expect(markVisible).toBeGreaterThan(-1);
    expect(addReady).toBeGreaterThan(markVisible);
  });

  it('checks prefers-reduced-motion and never animates for those visitors', () => {
    expect(src).toContain('prefers-reduced-motion: reduce');
    expect(src).toMatch(/if \(reduced \|\| nativeTimeline/);
  });

  it('defers to the browser’s own scroll-driven timeline when it exists', () => {
    expect(src).toContain("CSS.supports('animation-timeline: view()')");
  });

  it('unobserves after a one-shot reveal', () => {
    expect(src).toContain('io.unobserve(entry.target)');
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

describe('motion — the wired surfaces', () => {
  const count = (rel: string) => (read(rel).match(/data-reveal/g) || []).length;

  it('home: the sections below the fold and both card rows are wired', () => {
    expect(count('src/app/(public)/page.tsx')).toBeGreaterThanOrEqual(5);
  });

  it('category pages: tiles and the product grid are wired', () => {
    expect(count('src/app/(public)/category/[...slug]/page.tsx')).toBeGreaterThanOrEqual(1);
    expect(read('src/components/public/ProductCard.tsx')).toContain('data-reveal');
    expect(read('src/components/public/CategoryShowcase.tsx')).toContain('data-reveal');
  });

  it('journal index cards are wired', () => {
    expect(count('src/app/(public)/journal/page.tsx')).toBeGreaterThanOrEqual(1);
  });

  it('stagger lives in a custom property, not in a second CSS class per index', () => {
    expect(read('src/components/public/CategoryShowcase.tsx')).toContain("'--reveal-delay'");
    expect(read('src/components/public/ProductCard.tsx')).toContain("'--reveal-delay'");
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
    expect(html).toContain('data-reveal'); // and the motion marker
    expect(html).toContain('--reveal-delay:100ms'); // 2 * 50ms
    expect(html).not.toContain('reveal-ready'); // the hiding class is never in markup
  });
});
