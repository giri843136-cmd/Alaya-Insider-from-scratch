import Link from 'next/link';

interface Props {
  title: string;
  eyebrow?: string;
  subtitle?: string;
  href?: string;
  linkLabel?: string;
  align?: 'left' | 'center';
  className?: string;
  id?: string;
  /** Editorial section number ("01", "02"…) — a hairline index, not copy. */
  index?: string;
}

/**
 * One section-header composition for the whole storefront: eyebrow, editorial
 * serif headline, optional lede, optional "view all" action. Copy always comes
 * from the owner's CMS rows — this component never invents a line.
 */
export default function SectionHeading({
  title,
  eyebrow,
  subtitle,
  href,
  linkLabel = 'View all',
  align = 'left',
  className = '',
  id,
  index,
}: Props) {
  if (!title && !subtitle) return null;
  const centered = align === 'center';
  return (
    <div
      className={`flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between ${
        centered ? 'sm:flex-col sm:items-center sm:text-center' : ''
      } ${className}`}
    >
      <div className={centered ? 'max-w-2xl' : 'max-w-2xl'}>
        {index && (
          <div className="mb-4 flex items-center gap-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-warm">
            <span>{index}</span>
            <span aria-hidden="true" className="h-px w-10 bg-line-strong" />
          </div>
        )}
        {eyebrow && <span className="section-eyebrow">{eyebrow}</span>}
        <h2 id={id} className="section-title">{title}</h2>
        {subtitle && <p className={`section-subtitle ${centered ? 'sm:mx-auto' : ''}`}>{subtitle}</p>}
      </div>
      {href && (
        <Link href={href} className="link-arrow shrink-0 pb-1">
          {linkLabel}
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 12h14M12 5l7 7-7 7" />
          </svg>
        </Link>
      )}
    </div>
  );
}
