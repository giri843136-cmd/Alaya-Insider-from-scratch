/**
 * THE LOOKBOOK CARD (2026-11-24) — the collection plate, from the MotionSites
 * "Lookbook"/"Boutique Rail" grammar, translated rather than transplanted.
 *
 * What has to stay true:
 *  - the card is server-rendered and every fact in it (name, description,
 *    count, destination) is in the HTML — no hover-only information;
 *  - the index is positional and formatted 01/02/03, capped sensibly;
 *  - the same component drives `/collections` and the homepage row, so the two
 *    surfaces cannot drift apart again;
 *  - the spec-row rhythm (`rows-rise`) is a no-JS, no-hidden-state enhancement.
 */
import fs from 'fs';
import path from 'path';

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

const collection = {
  id: 'c1',
  slug: 'quiet-luxury',
  name: 'Quiet Luxury',
  description: 'Considered pieces that look expensive because they are good.',
  cover_image: '/images/collections/quiet-luxury.jpg',
  product_count: 4,
};

describe('lookbook card — server HTML carries everything', () => {
  it('renders the name, the description, the count and the destination', async () => {
    const { createElement } = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const CollectionCard = (await import('@/components/public/CollectionCard')).default;
    const html = renderToStaticMarkup(createElement(CollectionCard, { collection, index: 0 }));

    expect(html).toContain('Quiet Luxury');
    expect(html).toContain('Considered pieces');
    expect(html).toContain('4 products');
    expect(html).toContain('href="/collections/quiet-luxury"');
    expect(html).toContain('lookbook-card');
    expect(html).toContain('Curated collection');
    expect(html).not.toContain('Collection 01');
    expect(html).toContain('data-reveal');
  });

  it('formats product count grammatically as "1 product"', async () => {
    const { createElement } = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const CollectionCard = (await import('@/components/public/CollectionCard')).default;
    const html = renderToStaticMarkup(
      createElement(CollectionCard, { collection: { ...collection, product_count: 1 }, index: 2 }),
    );
    expect(html).not.toContain('Collection 03');
    expect(html).toContain('1 product');
    expect(html).not.toContain('1 products');
  });

  it('falls back to the typographic plate when a collection has no art', async () => {
    const { createElement } = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const CollectionCard = (await import('@/components/public/CollectionCard')).default;
    const html = renderToStaticMarkup(
      createElement(CollectionCard, { collection: { ...collection, cover_image: null, cover_fallback: null } }),
    );
    expect(html).not.toContain('<img');
    expect(html).toContain('Quiet Luxury'); // the name still renders
  });
});

describe('lookbook card — wired on both surfaces', () => {
  it('the collections index uses the shared card, not hand-rolled markup', () => {
    const page = read('src/app/(public)/collections/(index)/page.tsx');
    expect(page).toContain("import CollectionCard from '@/components/public/CollectionCard'");
    expect(page).toContain('<CollectionCard');
    expect(page).toContain('headingLevel="h2"'); // the index owns the h1; cards are h2
  });

  it('the homepage row uses the same card', () => {
    const home = read('src/app/(public)/page.tsx');
    expect(home).toContain("import CollectionCard from '@/components/public/CollectionCard'");
    expect(home).toContain('<CollectionCard');
  });

  it('a collection page opens with a real header, not a bare h1', () => {
    const page = read('src/app/(public)/collections/[slug]/page.tsx');
    expect(page).toContain('The collection');
    expect(page).not.toContain('headingLevel'); // header is inline; the card is not used here
    expect(page).toContain('font-display');
  });
});

describe('lookbook card — the styling contract', () => {
  const css = read('src/app/globals.css');

  it('animates transform and colour only, with a focus ring', () => {
    expect(css).toContain('.lookbook-media img');
    expect(css).toContain('transition: transform 900ms var(--ease-out-expo);');
    expect(css).toContain('.lookbook-card:focus-visible');
    expect(css).toContain('.lookbook-card:hover .lookbook-cta svg');
  });

  it('never puts body text on the photograph — only the index pill', () => {
    const media = css
      .slice(css.indexOf('.lookbook-media {'), css.indexOf('.lookbook-body {'))
      .replace(/\/\*[\s\S]*?\*\//g, ''); // the comment explains why there is no backdrop-filter
    expect(media).toContain('.lookbook-index');
    expect(media).not.toContain('backdrop-filter');
  });
});

describe('rows-rise — the spec-row rhythm', () => {
  const css = read('src/app/globals.css');
  const block = css.slice(css.indexOf('.rows-rise'));

  it('is opt-in twice: needs a view timeline AND permission to move', () => {
    const supports = css.slice(css.indexOf('@supports (animation-timeline: view())', css.indexOf('.lookbook-card:focus-visible')));
    expect(supports).toContain('.rows-rise > *');
    expect(supports).toContain('prefers-reduced-motion: no-preference');
    expect(block).toContain('reveal-rise'); // reuses the existing keyframes
  });

  it('is applied to the product spec table', () => {
    const page = read('src/app/(public)/product/[slug]/page.tsx');
    expect(page).toContain('className="rows-rise mt-5 divide-y');
  });
});

describe('editorial voice — one display face across the storefront', () => {
  it('the product name is set in the house display face', () => {
    const page = read('src/app/(public)/product/[slug]/page.tsx');
    expect(page).toContain('font-display text-[clamp(1.55rem');
    // the commerce sans is still used for labels; only the name moved
    expect(page).toContain('Why we recommend it');
  });

  it('the catalogue results settle as a grid, not one animation per card', () => {
    const page = read('src/app/(public)/products/page.tsx');
    expect(page).toContain('fade-in-up grid grid-cols-1 gap-5');
    expect(page).toContain('fade-in-up mb-6 flex flex-wrap');
  });

  it('the Alaya Edit avoids internal labels and carries the display headline', () => {
    const home = read('src/app/(public)/page.tsx');
    expect(home).not.toContain('Edit 01');
    expect(home).toContain('font-display text-[clamp(1.4rem');
  });
});

describe('one voice — the page-title token', () => {
  const css = read('src/app/globals.css');
  const h1 = css.slice(css.indexOf('.shop-h1 {'), css.indexOf('.shop-h1 {') + 400);

  it('every page title that already used .shop-h1 now inherits the display face', () => {
    expect(h1).toContain('font-family: var(--font-display)');
    expect(h1).toContain('font-weight: 600');
    // and it is still one token, not 12 per-page overrides
    expect((read('src/app/globals.css').match(/\.shop-h1\s*\{/g) || []).length).toBe(1);
  });

  it('the article title is set at magazine scale in the same face', () => {
    const page = read('src/app/(public)/journal/[slug]/page.tsx');
    expect(page).toContain('font-display text-[clamp(1.85rem');
    expect(page).toContain('section-eyebrow');
  });

  it('the article body is a reading surface: lead paragraph, blockquote, hairline', () => {
    expect(css).toContain('.article-content > p:first-of-type');
    expect(css).toContain('.article-content blockquote');
    expect(css).toContain('.article-content hr');
    expect(css).toContain('text-wrap: pretty');
  });

  it('the brand page opens like the collection page', () => {
    const page = read('src/app/(public)/brand/[slug]/page.tsx');
    expect(page).toContain('The brand');
    expect(page).toContain('font-display text-[clamp(1.75rem');
  });

  it('the filter rail speaks the same eyebrow language', () => {
    const controls = read('src/app/(public)/products/ProductsControls.tsx');
    expect(controls).toContain('uppercase tracking-[0.16em] text-warm">Refine');
  });
});
