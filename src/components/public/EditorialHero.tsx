import Link from 'next/link';

/**
 * The storefront hero, 2026 editorial pass — ONE composed frame, no autoplay.
 * The carousel it replaces asked the eye to wait; a single frame reads like a
 * magazine cover and keeps the LCP element stable.
 *
 * Content is still the owner's first published hero slide (gateHeroSlides has
 * already applied the promotion predicate), so nothing here invents copy. The
 * remaining admitted slides stay on the page as a numbered index — text, not
 * a second slide — so the gate's render proof survives the composition.
 *
 * When the lead slide carries no art (the seeded catalogue), the frame turns
 * typographic: display line left, the index right. No stock imagery is ever
 * substituted for an owner asset.
 */
export default function EditorialHero({ slide, others = [] }: { slide?: any; others?: any[] }) {
  const image = slide?.desktop_image || slide?.tablet_image || slide?.mobile_image || '';
  const onImage = !!image;
  const eyebrow = slide?.eyebrow || '';
  const headline = slide?.headline || '';
  const description = slide?.description || '';
  const primaryLabel = slide?.primary_cta_label || '';
  const primaryHref = slide?.primary_cta_url || '';
  const secondaryLabel = slide?.secondary_cta_label || '';
  const secondaryHref = slide?.secondary_cta_url || '';

  const index = others.length > 0 && (
    <div className="lg:border-l lg:border-line lg:pl-8">
      <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-warm">
        Also in this edit
      </p>
      <ul className="mt-3 flex gap-x-5 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] lg:mt-4 lg:block lg:space-y-3 lg:overflow-visible lg:pb-0">
        {others.map((s: any, i: number) => (
          <li key={s.id} className="shrink-0 lg:shrink">
            <Link
              href={s.primary_cta_url || s.secondary_cta_url || '/products'}
              className="group flex items-baseline gap-3 text-ink-muted transition-colors hover:text-ink"
            >
              <span aria-hidden="true" className="text-[10px] tabular-nums text-warm/70">
                {String(i + 2).padStart(2, '0')}
              </span>
              <span className="font-display text-[17px] leading-snug text-ink group-hover:text-accent">
                {s.headline}
              </span>
              <svg
                width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
                className="ml-auto shrink-0 transition-transform duration-300 ease-out-expo group-hover:translate-x-0.5"
              >
                <path d="M5 12h14M12 5l7 7-7 7" />
              </svg>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );

  const copy = (
    <>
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
          className={`mt-4 font-display leading-[0.98] tracking-[-0.035em] ${
            onImage
              ? 'max-w-[19ch] text-[clamp(2.1rem,4.4vw,3.8rem)] text-white'
              : 'max-w-[21ch] text-[clamp(1.6rem,3vw,2.5rem)] text-accent'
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
        <div className="mt-5 flex flex-wrap items-center gap-3">
          {primaryHref && primaryLabel && (
            <Link href={primaryHref} className={`btn ${onImage ? 'btn-light' : 'btn-primary'}`}>
              {primaryLabel}
            </Link>
          )}
          {secondaryHref && secondaryLabel && (
            <Link
              href={secondaryHref}
              className={`btn ${
                onImage ? 'border border-white/35 text-white hover:bg-white/10' : 'btn-outline'
              }`}
            >
              {secondaryLabel}
            </Link>
          )}
        </div>
      )}
    </>
  );

  if (!onImage) {
    return (
      <section aria-label="Featured" className="relative isolate w-full border-b border-line bg-ivory">
        <div className="container-page grid gap-7 py-7 sm:gap-8 sm:py-9 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,0.4fr)] lg:items-end lg:py-10">
          <div>{copy}</div>
          {index}
        </div>
      </section>
    );
  }

  return (
    <section aria-label="Featured" className="relative isolate w-full overflow-hidden bg-ivory">
      <div className="relative flex min-h-[42vh] items-end sm:min-h-[46vh] lg:min-h-[54vh]">
        <img
          src={image}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 h-full w-full object-cover"
          fetchPriority="high"
          decoding="async"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-ink/80 via-ink/35 to-ink/5"
        />
        <div className="container-page relative z-10 pb-10 pt-24 sm:pb-12 lg:pb-14">{copy}</div>
        <span
          aria-hidden="true"
          className="absolute bottom-6 right-6 hidden h-10 w-px bg-white/30 sm:block"
        />
      </div>

      {others.length > 0 && (
        <div className="container-page">
          <ul className="flex flex-wrap items-center gap-x-8 gap-y-3 border-b border-line py-5">
            <li className="text-[10px] font-semibold uppercase tracking-[0.18em] text-warm">
              Also in this edit
            </li>
            {others.map((s: any) => (
              <li key={s.id}>
                <Link
                  href={s.primary_cta_url || s.secondary_cta_url || '/products'}
                  className="group inline-flex items-center gap-2 text-[12.5px] text-ink-muted transition-colors hover:text-ink"
                >
                  <span className="font-display text-[15px] leading-none text-ink">
                    {s.headline}
                  </span>
                  <svg
                    width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                    strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
                    className="transition-transform duration-300 ease-out-expo group-hover:translate-x-0.5"
                  >
                    <path d="M5 12h14M12 5l7 7-7 7" />
                  </svg>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
