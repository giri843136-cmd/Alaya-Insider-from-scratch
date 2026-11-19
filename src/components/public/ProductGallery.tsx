'use client';

import { useState } from 'react';

/**
 * The PDP media block, 2026 editorial pass: one large frame, a numbered thumb
 * rail, no arrows. Images are the row's own listing art (never generated) and
 * the frame is white on purpose — Amazon-style product shots are already
 * cut out, so `object-contain` keeps every edge the owner shipped.
 *
 * With a single image the rail disappears and the block degrades to exactly
 * what it was: one framed photograph.
 */
export default function ProductGallery({
  images,
  alt,
  badge,
}: {
  images: string[];
  alt: string;
  badge?: React.ReactNode;
}) {
  const list = images.filter(Boolean);
  const [active, setActive] = useState(0);
  const current = list[active] || list[0] || '';

  return (
    <div>
      <div className="group relative overflow-hidden rounded-[28px] border border-line bg-white">
        {current ? (
          <div className="aspect-square w-full p-4 sm:p-6">
            <img
              key={current}
              src={current}
              alt={alt}
              className="h-full w-full object-contain transition-transform duration-700 ease-out-expo group-hover:scale-[1.02]"
              fetchPriority="high"
            />
          </div>
        ) : (
          <div className="flex aspect-square w-full items-center justify-center text-line-strong">
            <svg className="h-20 w-20" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
          </div>
        )}
        {badge}
      </div>

      {list.length > 1 && (
        <ul className="mt-3 flex gap-2.5" aria-label="Product images">
          {list.slice(0, 6).map((src, i) => (
            <li key={`${src}-${i}`}>
              <button
                type="button"
                onClick={() => setActive(i)}
                aria-label={`Show image ${i + 1} of ${Math.min(list.length, 6)}`}
                aria-current={i === active ? 'true' : undefined}
                className={`block h-16 w-16 overflow-hidden rounded-[14px] border bg-white p-1 transition-colors ${
                  i === active ? 'border-accent' : 'border-line hover:border-line-strong'
                }`}
              >
                <img src={src} alt="" className="h-full w-full object-contain" loading="lazy" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
