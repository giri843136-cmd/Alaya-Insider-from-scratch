'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useState, useRef } from 'react';
import {roomPhoto} from './catalogue-photos';
import { availableRooms, type Department } from './departments';

const slides = [
  [
    'Curated Living, Beautifully Chosen',
    'Discover Better.',
    'Shop Smarter.',
    'Explore the ALAYA Universe',
    '#universe',
    'Build an outfit',
    '/looks',
  ],
  ['The fashion studio', 'One look.', 'Your way.', 'Women’s looks', '#women', 'Men’s looks', '#men'],
  [
    'The listening room',
    'Find your',
    'everyday tech.',
    'Explore audio',
    '#showroom/electronics',
    'Explore phones',
    '#setup/14',
  ],
];
const pins = [
  [57, 54, 'Explore handbags', '/products?category=fashion&search=handbag'],
  [76, 76, 'Explore headphones', '#showroom/electronics'],
  [76, 50, 'Explore home furniture', '#showroom/home-kitchen'],
  [94, 58, 'Explore travel', '#showroom/travel'],
  [47.5, 39, 'Style an outfit', '#women'],
  [82, 78, 'Explore fragrance', '#showroom/beauty'],
] as const;
function Portraits() {
  return (
    <div className="studio-portraits">
      {['looks/merlot', 'm4'].map((id, i) => (
        <Image
          key={id}
          unoptimized
          width={362}
          height={538}
          src={'/studio/' + id + '.webp'}
          alt={i ? 'Ivory shirt and chocolate trousers' : 'Alaya in a merlot dress'}
          loading="lazy"
        />
      ))}
    </div>
  );
}

export function StudioCover() {
  const [page, setPage] = useState(0);
  const [label, line, italic, action, url, second, destination] = slides[page];
  return (
    <section id="home" className="studio-cover" data-slide={page} aria-label="Explore Alaya">
      <div className="studio-art" key={page}>
        {page === 0 ? (
          <>
            <Image
              unoptimized
              src="/studio/cover-cinematic.webp"
              width={1983}
              height={793}
              fetchPriority="high"
              loading="eager"
              alt="Editorial concept of a sunlit showroom with women’s and men’s fashion, furniture, fragrance, headphones and luggage"
            />
            {pins.map(([x, y, title, to]) => (
              <a
                className="studio-pin"
                href={to}
                style={{ left: x + '%', top: y + '%' }}
                key={to}
                aria-label={title}
              >
                <span>{title}</span>
              </a>
            ))}
          </>
        ) : page === 1 ? (
          <Portraits />
        ) : (
          <Image
            unoptimized
            src="/studio/r1.webp"
            width={623}
            height={414}
            alt="Headphones and a smartphone in the listening room"
          />
        )}
      </div>
      <div className="studio-copy" aria-live="polite">
        <span className="studio-kicker">{label}</span>
        <h1>
          {line}{' '}
          <br />
          <em>{italic}</em>
        </h1>
        {page===0&&<p className="studio-tagline">Complete Outfits. Smarter Choices.</p>}
        <div className="studio-actions">
          <a href={url} className="studio-action">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.55"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M3 4h18v16H3z M3 16l5-5 4 4 4-5 5 6 M9 8a1 1 0 1 0 -2 0a1 1 0 1 0 2 0" />
            </svg>
            {action}
          </a>
          <a href={destination} className="studio-action studio-outline">
            {second}
          </a>
          {page===0&&<Link href="/products" prefetch={false} className="studio-text">Shop departments</Link>}
        </div>
      </div>
      <div className="studio-steps">
        <button aria-label="Previous feature" onClick={() => setPage((page + 2) % 3)}>
          ←
        </button>
        <button aria-label="Next feature" onClick={() => setPage((page + 1) % 3)}>
          →
        </button>
        <span aria-label={`Feature ${page + 1} of 3`}>0{page + 1} / 03</span>
        <i aria-hidden="true">
          <b style={{ width: ((page + 1) / 3) * 100 + '%' }} />
        </i>
      </div>
    </section>
  );
}

export function StudioRooms({ departments }: { departments: Department[] }) {
  const tracks = useRef<HTMLDivElement>(null);
  const indexed = availableRooms(departments);
  // Stable exhibits order: sorting by is_live reshuffled the homepage
  // whenever a department went live between visits.
  const rooms = departments.flatMap((d) => indexed.filter((room) => room.slug === d.slug));
  function move(dir: number) {
    const el = tracks.current;
    if (!el) return;
    const end = el.scrollWidth - el.clientWidth;
    const left =
      dir > 0 && el.scrollLeft >= end - 1
        ? 0
        : dir < 0 && el.scrollLeft < 1
          ? end
          : el.scrollLeft + dir * el.clientWidth * 0.86;
    el.scrollTo({ left, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  if (!rooms.length) return null;
  return (
    <section className="studio-rooms" id="universe">
      <div className="studio-head">
        <h2>Shop by department</h2>
        <Link href="/categories">View all</Link>
        <button onClick={() => move(-1)} aria-label="Scroll departments left">
          ←
        </button>
        <button onClick={() => move(1)} aria-label="Scroll departments right">
          →
        </button>
      </div>
      <div className="studio-track" ref={tracks}>
        {rooms.map((r) => {
          const src = roomPhoto(r.slug);
          return (
            <article key={r.slug}>
              <a href={r.is_live ? '/category/' + r.slug : '#showroom/' + r.slug}>
                <div>
                  <Image
                    unoptimized
                    src={src}
                    alt=""
                    loading="lazy"
                    width={623}
                    height={414}
                  />
                </div>
                <h3>{r.name}</h3>
              </a>
              <a href={'#showroom/' + r.slug} aria-label={'See style reference for ' + r.name}>
                Style reference →
              </a>
            </article>
          );
        })}
      </div>
    </section>
  );
}

export function StudioFashion() {
  return (
    <section className="studio-fashion" id="fashion-studio">
      <Portraits />
      <div>
        <span className="studio-kicker">The fashion studio</span>
        <h2>Outfit Atelier</h2>
        <p>Find inspiration in the studio photos, then build and save a look with pieces from the catalogue.</p>
        <div className="studio-actions">
          <a className="studio-action" href="#women">
            Women’s looks
          </a>
          <a className="studio-action studio-outline" href="#men">
            Men’s looks
          </a>
          <Link className="studio-text" href="/looks" prefetch={false}>Build an outfit ↗</Link>
        </div>
      </div>
    </section>
  );
}
