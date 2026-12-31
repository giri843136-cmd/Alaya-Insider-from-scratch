/**
 * IMAGE DELIVERY — the performance contract (2026-11-26).
 *
 * The audit that started this work found the homepage's LCP element shipping as
 * a 461 KB file into a slot that renders a few hundred CSS pixels wide, and card
 * art at 240 px wide costing up to 392 KB. Every one of those photographs is now
 * served through Next's image optimiser, which re-encodes a *derivative* at the
 * slot's own width: the original file is untouched on disk, the picture, crop and
 * aspect ratio are identical, and the bytes fall by one to two orders of
 * magnitude.
 *
 * What this file pins, so the work cannot quietly regress:
 *   1. no public surface renders a raw <img> — every photograph goes through
 *      next/image, with a single documented exception (the product gallery stage,
 *      whose images have no fixed intrinsic ratio);
 *   2. the LCP image on the homepage is prioritised — never lazy, never buried;
 *   3. below-the-fold art is still lazy, so the optimiser cannot turn into a
 *      100-image stampede;
 *   4. the optimiser itself is configured (webp/avif, sane sizes).
 */
import fs from 'fs';
import path from 'path';

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');

/** Source with prose removed, so a comment that says "<img>" is not mistaken for one. */
const code = (p: string) => read(p).replace(/\{\/\*[\s\S]*?\*\/\}|\/\/[^\n]*/g, '');

const PUBLIC_SURFACES = [
  'src/app/(public)/page.tsx',
  'src/app/(public)/categories/page.tsx',
  'src/app/(public)/category/[...slug]/page.tsx',
  'src/app/(public)/journal/(index)/page.tsx',
  'src/app/(public)/journal/[slug]/page.tsx',
  'src/app/(public)/search/SearchClient.tsx',
  'src/components/public/ProductCard.tsx',
  'src/components/public/CollectionCard.tsx',
  'src/components/public/ProductRail.tsx',
  'src/components/public/CategoryShowcase.tsx',
  'src/components/public/EditorialHero.tsx',
  'src/components/public/HeroCarousel.tsx',
  'src/components/public/ProductGallery.tsx',
];

/**
 * Where a raw <img> is allowed, and WHY — each entry is a case the optimizer
 * genuinely cannot serve, not a preference.
 *
 *  - the gallery stage has no fixed intrinsic ratio;
 *  - a LINKED supplier photograph (2026-12-09) must not travel through this
 *    server's optimizer at all: the optimizer's fetch comes from this server's
 *    address, which is precisely what the supplier's hotlink-protected CDN
 *    refuses with HTTP 403. The visitor's browser is the client that gets served,
 *    so those images are plain <img> — and ONLY those: the branch is gated on
 *    `isLinkedSupplierImage`, which is asserted below so the exception cannot
 *    silently widen to every picture on the card.
 */
const RAW_IMG_ALLOWED = new Map([
  ['src/components/public/ProductGallery.tsx', 'gallery stage: intrinsic ratio varies per upload'],
  ['src/components/public/ProductRail.tsx', 'linked supplier CDN image (isLinkedSupplierImage)'],
  ['src/components/public/SupplierImg.tsx', 'linked supplier CDN image (isLinkedSupplierImage); also fallbacks broken hotlinks to the placeholder'],
]);

/** Files whose raw <img> must be gated on the linked-supplier predicate. */
const RAW_IMG_NEEDS_LINK_GUARD = ['src/components/public/ProductRail.tsx'];

describe('image delivery', () => {
  it('every public surface sends its photographs through next/image', () => {
    const offenders: string[] = [];
    for (const file of PUBLIC_SURFACES) {
      const source = read(file);
      const usesRawImg = /<img[\s>]/.test(code(file));
      const allowed = RAW_IMG_ALLOWED.get(file);
      if (usesRawImg && !allowed) offenders.push(file);
      if (!allowed) expect(source).toContain("from 'next/image'");
    }
    expect(offenders).toEqual([]);
  });

  it('the raw <img> exceptions are exactly the documented kinds', () => {
    const withRaw = [
      ...PUBLIC_SURFACES.filter((f) => /<img[\s>]/.test(code(f))),
      ...( /<img[\s>]/.test(code('src/components/public/SupplierImg.tsx')) ? ['src/components/public/SupplierImg.tsx'] : []),
    ];
    expect(withRaw.sort()).toEqual(
      [
        'src/components/public/ProductGallery.tsx',
        'src/components/public/ProductRail.tsx',
        'src/components/public/SupplierImg.tsx',
      ].sort(),
    );
  });

  it('a raw <img> on a product card is only the linked-supplier branch', () => {
    for (const file of RAW_IMG_NEEDS_LINK_GUARD) {
      const source = read(file);
      // The predicate must be present, and every raw <img> must sit after the
      // branch that asks it.
      expect(source).toContain('isLinkedSupplierImage');
      const firstImg = code(file).indexOf('<img');
      expect(firstImg).toBeGreaterThan(-1);
      expect(code(file).indexOf('isLinkedSupplierImage')).toBeLessThan(firstImg);
    }
  });

  it('the homepage LCP image is prioritised, not lazy', () => {
    const home = read('src/app/(public)/page.tsx');
    const studio = read('src/components/showroom/Studio.tsx');
    expect(home).toContain('<StudioCover');
    expect(studio).toMatch(/<Image[^>]*cover-cinematic\.webp[^>]*fetchPriority="high"[^>]*loading="eager"/);
    expect(home).toMatch(/<Image[^>]*bandArt\(c\)[^>]*loading="lazy"/);
  });

  it('below-the-fold art stays lazy — the optimiser must not become a stampede', () => {
    for (const file of [
      'src/components/public/ProductCard.tsx',
      'src/components/public/CollectionCard.tsx',
      'src/components/public/ProductRail.tsx',
      'src/components/public/CategoryShowcase.tsx',
    ]) {
      expect(read(file)).toContain("loading=\"lazy\"");
    }
  });

  it('the optimiser is configured for modern formats and sensible widths', () => {
    const config = read('next.config.mjs');
    expect(config).toContain("formats: ['image/webp', 'image/avif']");
    expect(config).toContain('deviceSizes');
    expect(config).toContain('imageSizes');
  });

  it('nobody re-introduces an unbounded width hunt: every fill image declares sizes', () => {
    // `fill` without `sizes` makes the browser download a full-width candidate —
    // exactly the failure this work removed. Every fill in the converted surfaces
    // must state its sizes.
    for (const file of PUBLIC_SURFACES) {
      const fills = code(file).match(/<Image[\s\S]*?\/>/g) || [];
      for (const tag of fills) {
        if (!/\bfill\b/.test(tag)) continue;
        expect(`${file}: ${/\bsizes=/.test(tag)}`).toBe(`${file}: true`);
      }
    }
  });
});
