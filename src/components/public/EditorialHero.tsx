import Link from 'next/link';
import Image from 'next/image';

/**
 * The storefront banner — commerce-first (owner ruling 2026-11-19).
 *
 * WHAT CHANGED AND WHY: the top of the page used to be a typographic editorial
 * block (eyebrow, display headline, lede, two CTAs and an "Also in this edit"
 * rail). On a 20-product catalogue it consumed the entire fold to say nothing
 * a visitor could act on, and no large retailer opens that way — they open
 * with merchandise. The owner's instruction: keep only what a top e-commerce
 * front end keeps.
 *
 * THE RULE NOW:
 *   - a slide WITH art renders as a compact banner: the photograph, one short
 *     headline over a scrim, one primary action. Nothing else.
 *   - a slide WITHOUT art renders NOTHING. The page begins with the
 *     departments, which is where the shopping starts anyway. No empty ivory
 *     band, no placeholder, no stock imagery.
 *
 * The owner's copy is still the source: headline and CTA come from the slide
 * row (gateHeroSlides has already applied the promotion predicate). This
 * component renders; it never invents.
 */
export default function EditorialHero({ slide }: { slide?: any }) {
  const image = slide?.desktop_image || slide?.tablet_image || slide?.mobile_image || '';
  if (!image) return null;

  const headline = slide?.headline || '';
  const primaryLabel = slide?.primary_cta_label || '';
  const primaryHref = slide?.primary_cta_url || '';

  return (
    <section aria-label="Featured" className="relative isolate w-full overflow-hidden bg-ivory">
      <div className="relative flex min-h-[26vh] items-end sm:min-h-[30vh] lg:min-h-[34vh]">
        {/* IMPORTANT: this <img> is the LCP element on the homepage
            (`fetchPriority="high"`, no lazy loading). It is therefore the one
            element on the site that must not be hidden, clipped or covered by
            an entrance animation — Chromium can defer the LCP candidate while
            an image is clipped to nothing or occluded, which is exactly how a
            "tasteful mask reveal" costs a second of LCP. The `.hero-media`
            class gives it a settle instead: scale 1.04 → 1.0 with opacity
            pinned at 1, compositor-only, 620ms. The editorial copy over it
            carries the mask wipe (`.hero-copy`), because text is not the LCP. */}
        <div className="hero-media absolute inset-0">
          <Image
            src={image}
            alt=""
            aria-hidden="true"
            fill
            sizes="100vw"
            priority
            className="h-full w-full object-cover"
          />
        </div>
        <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-ink/70 via-ink/20 to-transparent" />
        <div className="hero-copy container-page relative z-10 flex flex-wrap items-end justify-between gap-4 pb-7 pt-16 sm:pb-8">
          {headline && (
            <h2 className="max-w-[22ch] font-display text-[clamp(1.4rem,2.2vw,2.1rem)] leading-[1.05] tracking-[-0.02em] text-white">
              {headline}
            </h2>
          )}
          {primaryHref && primaryLabel && (
            <Link href={primaryHref} className="btn btn-light">
              {primaryLabel}
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
