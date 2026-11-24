'use client';

import { placeholderFor } from '@/lib/product-placeholder';

/**
 * Generated product artwork — see src/lib/product-placeholder.ts for why this
 * exists (original work, not borrowing an Amazon asset).
 *
 * Six compositions, each a plain geometric arrangement in the palette picked for
 * the product. Kept as inline SVG rather than raster files: it costs one small
 * component instead of 86 JPEGs, stays sharp at any size, and cannot 404.
 */
export default function ProductPlaceholder({
  name,
  category,
  seed,
  className = '',
}: {
  name: string;
  category?: string | null;
  /** ASIN preferred — stable even if the title is edited later. */
  seed?: string | null;
  className?: string;
}) {
  const { initials, palette, variant, angle, spread, ariaLabel } = placeholderFor({ name, category, seed });

  return (
    <svg
      role="img"
      aria-label={ariaLabel}
      viewBox="0 0 100 100"
      preserveAspectRatio="xMidYMid slice"
      className={className}
      style={{ display: 'block', width: '100%', height: '100%' }}
    >
      <defs>
        <linearGradient id={`g-${hashId(seed || name)}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={palette.from} />
          <stop offset="100%" stopColor={palette.to} />
        </linearGradient>
      </defs>

      <rect width="100" height="100" fill={`url(#g-${hashId(seed || name)})`} />

      {variant === 0 && (
        <>
          <circle cx={50} cy={50} r={spread / 2} fill="none" stroke={palette.ink} strokeOpacity="0.16" strokeWidth="0.6" />
          <circle cx={50} cy={50} r={spread / 3.2} fill="none" stroke={palette.ink} strokeOpacity="0.1" strokeWidth="0.6" />
        </>
      )}
      {variant === 1 && (
        <>
          <rect
            x={50 - spread / 2}
            y={50 - spread / 2}
            width={spread}
            height={spread}
            fill="none"
            stroke={palette.ink}
            strokeOpacity="0.14"
            strokeWidth="0.6"
            transform={`rotate(${angle} 50 50)`}
          />
          <rect
            x={50 - spread / 3}
            y={50 - spread / 3}
            width={spread / 1.5}
            height={spread / 1.5}
            fill="none"
            stroke={palette.ink}
            strokeOpacity="0.09"
            strokeWidth="0.6"
            transform={`rotate(${-angle} 50 50)`}
          />
        </>
      )}
      {variant === 2 && (
        <>
          {Array.from({ length: 5 }).map((_, i) => (
            <line
              key={i}
              x1={12 + i * (76 / 4)}
              y1={100}
              x2={50}
              y2={100 - spread}
              stroke={palette.ink}
              strokeOpacity={0.06 + i * 0.012}
              strokeWidth="0.5"
            />
          ))}
        </>
      )}
      {variant === 3 && (
        <>
          <path
            d={`M 8 72 Q 50 ${100 - spread} 92 72`}
            fill="none"
            stroke={palette.ink}
            strokeOpacity="0.16"
            strokeWidth="0.7"
          />
          <path
            d={`M 8 84 Q 50 ${112 - spread} 92 84`}
            fill="none"
            stroke={palette.ink}
            strokeOpacity="0.09"
            strokeWidth="0.7"
          />
        </>
      )}
      {variant === 4 && (
        <>
          <circle cx={50} cy={50} r={spread / 2} fill={palette.ink} fillOpacity="0.05" />
          <circle cx={50} cy={50} r={spread / 3.4} fill="none" stroke={palette.ink} strokeOpacity="0.12" strokeWidth="0.6" />
        </>
      )}
      {variant === 5 && (
        <>
          <circle cx={50} cy={50} r={spread / 2.2} fill="none" stroke={palette.ink} strokeOpacity="0.13" strokeWidth="0.6" />
          <line x1={8} y1={50} x2={92} y2={50} stroke={palette.ink} strokeOpacity="0.08" strokeWidth="0.5" />
          <line x1={50} y1={8} x2={50} y2={92} stroke={palette.ink} strokeOpacity="0.08" strokeWidth="0.5" />
        </>
      )}

      <text
        x={50}
        y={50}
        textAnchor="middle"
        dominantBaseline="central"
        fill={palette.ink}
        fillOpacity="0.5"
        fontSize="13"
        fontFamily="var(--font-display, Georgia, serif)"
        letterSpacing="1.5"
      >
        {initials}
      </text>
    </svg>
  );
}

/** Small stable id so multiple tiles on one page never share a gradient. */
function hashId(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
