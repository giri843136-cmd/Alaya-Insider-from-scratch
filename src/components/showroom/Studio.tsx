'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useState, useRef } from 'react';
import { availableRooms, exhibits, type Department } from './departments';

const slides = [
  [
    'Curated Living, Beautifully Chosen',
    'Find your',
    'next favourite.',
    'Explore in 3D',
    '#showroom',
    'Browse products',
    '/products',
  ],
  ['The fashion studio', 'One look.', 'Your way.', 'Style her look', '#women', 'Style his look', '#men'],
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
  [48, 33, 'Style an outfit', '#women'],
  [60, 57, 'Shop handbags', '/products?category=fashion&search=handbag&atelier=handbag-cognac'],
  [77, 43, 'Explore home', '#showroom/home-kitchen'],
  [74, 77, 'Headphones', '#showroom/electronics'],
  [82, 80, 'Beauty', '#showroom/beauty'],
  [93, 54, 'Travel', '#showroom/travel'],
] as const;
function Portraits() {
  return (
    <div className="studio-portraits">
      {['m0', 'm4'].map((id, i) => (
        <Image
          key={id}
          unoptimized
          width={362}
          height={538}
          src={'/studio/' + id + '.webp'}
          alt={i ? 'Ivory shirt and chocolate trousers' : 'Belted ivory dress and tan handbag'}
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
              src="/studio/cover.webp"
              width={1960}
              height={802}
              fetchPriority="high"
              loading="eager"
              alt="A sunlit showroom with fashion, furniture, fragrance, headphones and luggage"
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
              <path d="M12 2 2.8 7v10L12 22l9.2-5V7L12 2Zm0 20V12M2.8 7l9.2 5 9.2-5" />
            </svg>
            {action}
          </a>
          <a href={destination} className="studio-action studio-outline">
            {second}
          </a>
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
          const id = exhibits.findIndex(([slug]) => slug === r.slug);
          return (
            <article key={r.slug}>
              <a href={r.is_live ? '/category/' + r.slug : '#showroom/' + r.slug}>
                <div>
                  <Image
                    unoptimized
                    src={id >= 0 ? '/studio/r' + id + '.webp' : '/studio/cover.webp'}
                    alt=""
                    loading="lazy"
                    width={623}
                    height={414}
                  />
                </div>
                <h3>{r.name}</h3>
              </a>
              <a href={'#showroom/' + r.slug} aria-label={'Explore ' + r.name + ' in 3D'}>
                {r.is_live ? 'View in 3D' : '3D preview'} →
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
        <p>Start with a look. Turn the model, change the colours and save your favourite combination.</p>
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
