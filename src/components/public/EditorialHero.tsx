import Link from 'next/link';

/**
 * The storefront hero, 2026 editorial pass — ONE composed image, one line of
 * type, no autoplay. The carousel it replaces asked the eye to wait; a single
 * full-bleed frame reads like a magazine cover and keeps the LCP image stable.
 *
 * Content is still the owner's first published hero slide (gateHeroSlides has
 * already applied the promotion predicate), so nothing here invents copy. The
 * remaining slides stay in the database for the admin preview; the storefront
 * shows the lead one.
 */
export default function EditorialHero({ slide }: { slide?: any }) {
  const image = slide?.desktop_image || slide?.tablet_image || slide?.mobile_image || '';
  const onImage = !!image;
  const eyebrow = slide?.eyebrow || '';
  const headline = slide?.headline || '';
  const description = slide?.description || '';
  const primaryLabel = slide?.primary_cta_label || '';
  const primaryHref = slide?.primary_cta_url || '';
  const secondaryLabel = slide?.secondary_cta_label || '';
  const secondaryHref = slide?.secondary_cta_url || '';

  return (
    <section aria-label="Featured" className="relative isolate w-full overflow-hidden bg-ivory">
      <div className="relative flex min-h-[62vh] items-end sm:min-h-[70vh] lg:min-h-[80vh]">
        {onImage && (
          <img
            src={image}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 h-full w-full object-cover"
            fetchPriority="high"
            decoding="async"
          />
        )}
        {/* Scrim only over art: from ink at the base to transparent at 55%. */}
        {onImage && (
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-ink/80 via-ink/35 to-ink/5"
          />
        )}
        <div className="container-page relative z-10 pb-12 pt-28 sm:pb-16 lg:pb-20">
          {eyebrow && (
            <span
              className={`text-[10px] font-semibold uppercase tracking-[0.22em] ${
                onImage ? 'text-white/70' : 'text-warm'
              }`}
            >
              {eyebrow}
            </span>
          )}
          {headline && (
            <h2
              className={`mt-5 max-w-[19ch] font-display text-[clamp(2.6rem,6.2vw,5.5rem)] leading-[0.98] tracking-[-0.035em] ${
                onImage ? 'text-white' : 'text-accent'
              }`}
            >
              {headline}
            </h2>
          )}
          {description && (
            <p
              className={`mt-5 max-w-[46ch] text-[14px] leading-relaxed sm:text-[15px] ${
                onImage ? 'text-white/70' : 'text-ink-muted'
              }`}
            >
              {description}
            </p>
          )}
          {(primaryHref || secondaryHref) && (
            <div className="mt-9 flex flex-wrap items-center gap-3">
              {primaryHref && primaryLabel && (
                <Link href={primaryHref} className={`btn ${onImage ? 'btn-light' : 'btn-primary'}`}>
                  {primaryLabel}
                </Link>
              )}
              {secondaryHref && secondaryLabel && (
                <Link
                  href={secondaryHref}
                  className={`btn ${
                    onImage
                      ? 'border border-white/35 text-white hover:bg-white/10'
                      : 'btn-outline'
                  }`}
                >
                  {secondaryLabel}
                </Link>
              )}
            </div>
          )}
        </div>
        {/* A single quiet scroll cue — no controls, no dots. */}
        <span
          aria-hidden="true"
          className={`absolute bottom-6 right-6 hidden h-10 w-px sm:block ${
            onImage ? 'bg-white/30' : 'bg-line-strong'
          }`}
        />
      </div>
    </section>
  );
}
