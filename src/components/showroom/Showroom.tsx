'use client';
import RoomShelf from './RoomShelf';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import type { Reference } from '@/lib/fitting';
import { availableRooms, type Department, type Room } from './departments';
import { looks, galleryChoices, forMen, referenceFor, roomPhoto, type Look } from './catalogue-photos';
import ReferencePhoto from './ReferencePhoto';
import SetupChecklist, {setupPlans} from './SetupChecklist';
import ProductCard from '../public/ProductCard';
import css from './Showroom.module.css';
import styles from './Photo.module.css';

const sceneSearch: Record<number, string[]> = {
  50: ['headphones', 'earbuds', 'speaker'],
  14: ['smartphone', 'charger', 'power bank'],
  51: ['washing machine', 'dryer'],
  25: ['perfume', 'fragrance'],
  30: ['chair', 'lamp'],
  48: ['suitcase', 'trolley', 'backpack'],
  28: ['yoga mat', 'fitness'],
  35: ['stacking', 'puzzle'],
  39: ['backpack', 'bottle'],
  44: ['drill', 'tool kit'],
  47: ['planter', 'pot'],
  54: ['gift', 'wrapping'],
  40: ['car organiser', 'car cover'],
  42: ["artist's table", 'paint', 'brush'],
  53: ['sculpture', 'statue'],
};
function Products({
  handset,
  washer,
  room,
  close,
  dress,
  garment,
  handbag,
  male,
}: {
  male: boolean;
  handset: boolean;
  washer: boolean;
  room: Room;
  close: () => void;
  dress: string;
  garment: string;
  handbag: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const suggestions = handset ? ['smartphone',...setupPlans.phone.items.map(item=>item[1])] : washer ? ['washing machine',...setupPlans.washer.items.map(item=>item[1])] : sceneSearch[room.kind] ?? [];
  const [term, setTerm] = useState(room.kind === 0 ? garment : suggestions[0] || '');
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{ key: string; products: any[]; failed: boolean }>();
  const query = new URLSearchParams(handset||washer ? {} : { category: room.slug });
  if (term) {
    query.set('search', term);
    if (room.kind !== 0 || (term === garment && !['dress', 'shirt'].includes(garment)))
      query.set('sort', 'relevance');
    else
      query.set(
        'atelier',
        term === 'dress' || term === 'shirt'
          ? dress
          : term === 'handbag' || term === 'trousers'
            ? handbag
            : term,
      );
  }
  const params = query.toString();
  const key = params + '-' + retry;
  useEffect(() => {
    const target = dialog.current!;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    target.showModal();
    return () => {
      document.body.style.overflow = previous;
      target.close();
    };
  }, []);
  useEffect(() => {
    const abort = new AbortController();
    fetch('/api/products?' + params + '&limit=6', { signal: abort.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Catalogue unavailable');
        const data = await response.json();
        if (!Array.isArray(data.products)) throw new Error('Unexpected catalogue response');
        if (!abort.signal.aborted) setResult({ key, products: data.products, failed: false });
      })
      .catch(() => {
        if (!abort.signal.aborted) setResult({ key, products: [], failed: true });
      });
    return () => abort.abort();
  }, [key, params]);
  return (
    <dialog
      ref={dialog}
      aria-label={room.name + ' catalogue'}
      className={css.drawer}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div>
        <div className={css.drawerHead}>
          <h2>{room.kind === 0 ? 'Complete the look' : room.name}</h2>
          <button aria-label="Close catalogue" onClick={close}>
            ×
          </button>
        </div>
        <p>The style reference is illustrative. Check the product photos for the exact style and colour.</p>
        {room.kind === 0 && (
          <div className={css.tabs}>
            {(male
              ? [garment, 'trousers', 'loafers', 'watch', 'belt', 'socks', '']
              : [garment, 'handbag', 'earrings', 'sunglasses', 'necklace', 'bracelet', 'sandals', 'socks', '']
            ).map((t) => (
              <button key={t} aria-pressed={term === t} onClick={() => setTerm(t)}>
                {t || 'All fashion'}
              </button>
            ))}
          </div>
        )}
        {room.kind !== 0 && suggestions.length > 0 && (
          <div className={css.tabs}>
            {[...suggestions, ''].map((t) => (
              <button key={t} aria-pressed={term === t} onClick={() => setTerm(t)}>
                {t || 'All products'}
              </button>
            ))}
          </div>
        )}
        {result?.key !== key ? (
          <p role="status">Loading products…</p>
        ) : result.failed ? (
          <button className={css.primary} onClick={() => setRetry((i) => i + 1)}>
            Try loading products again
          </button>
        ) : !result.products.length ? (
          <p>
            No matches for this selection.{' '}
            {term && (
              <button className="underline" onClick={() => setTerm('')}>
                See the whole department
              </button>
            )}
          </p>
        ) : (
          <div className={css.cards}>
            {result.products.map((p) => (
              <ProductCard key={p.slug} product={p} />
            ))}
          </div>
        )}
        <Link
          className={css.primary}
          href={
            result?.key === key && !result.products.length ? '/category/' + room.slug : '/products?' + params
          }
        >
          {result?.key === key && !result.products.length ? 'Browse department' : 'Browse full results'} →
        </Link>
      </div>
    </dialog>
  );
}

export default function Showroom({ departments, piece }: { departments: Department[]; piece?: Reference }) {
  const rooms = availableRooms(departments).sort((a, b) => Number(b.is_live) - Number(a.is_live));
  const [slug, setSlug] = useState('fashion');
  const [phone, setPhone] = useState(false);
  const [washer,setWasher]=useState(false);

  const [look, setLook] = useState<Look>(() => referenceFor(piece?.garment, piece?.male, piece?.name));
  const [shopping, setShopping] = useState(false);
  const idx = Math.max(
    0,
    rooms.findIndex((r) => r.slug === slug),
  );
  const room = rooms[idx];
  useEffect(() => {
    const restore = () => {
      const hash = window.location.hash.slice(1);
      const route =
        hash === 'setup/14'
          ? 'electronics'
          : hash === 'setup/51'
            ? 'home-appliances'
            : ['atelier', 'look', 'women', 'men'].includes(hash)
              ? 'fashion'
              : hash.replace(/^showroom\//, '');
      if (hash === 'showroom') setShopping(false);
      if (departments.some((d) => d.slug === route)) {
        setSlug(route);
        setPhone(hash === 'setup/14');
        setWasher(hash === 'setup/51');
        if (hash === 'men' || hash === 'women' || hash === 'atelier')
          setLook(hash === 'men' ? 'mens' : 'merlot');
        setShopping(hash === 'look');
        if (
          hash !== 'fashion' &&
          (hash.startsWith('showroom/') ||
            hash.startsWith('setup/') ||
            ['atelier', 'look', 'women', 'men'].includes(hash))
        ) {
          document.getElementById('showroom')?.scrollIntoView({ block: 'start' });
        }
      }
    };
    // A second click on an already-active fragment emits no hashchange.
    const repeat = (e: MouseEvent) => {
      const link = e.target instanceof Element ? e.target.closest('a') : null;
      if (
        link &&
        !e.defaultPrevented &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.shiftKey &&
        !e.altKey &&
        link.hash &&
        link.href === window.location.href
      )
        restore();
    };
    restore();
    document.addEventListener('click', repeat);
    window.addEventListener('hashchange', restore);
    window.addEventListener('popstate', restore);
    return () => {
      document.removeEventListener('click', repeat);
      window.removeEventListener('hashchange', restore);
      window.removeEventListener('popstate', restore);
    };
  }, [departments]);
  if (!room) return null;

  const fashion = room.slug === 'fashion';
  const photo = looks[look];
  const title = fashion ? photo.title : phone?'Smartphone setup':washer?'Laundry setup':room.title;
  function choose(next: string) {
    setSlug(next);
    setPhone(false);
    setWasher(false);
    setShopping(false);
    window.history.pushState(null, '', '#showroom/' + next);
  }
  return (
    <section className={css.showroom + ' ' + styles.gallery} id="showroom" aria-label="Style gallery">
      <div className={styles.top}>
        <span>Style gallery</span>
        <div>
          <button
            aria-label="Previous department"
            onClick={() => choose(rooms[(idx + rooms.length - 1) % rooms.length].slug)}
          >
            ←
          </button>
          <select aria-label="Choose department" value={room.slug} onChange={(e) => choose(e.target.value)}>
            {rooms.map((r) => (
              <option key={r.slug} value={r.slug}>
                {r.name}
              </option>
            ))}
          </select>
          <button aria-label="Next department" onClick={() => choose(rooms[(idx + 1) % rooms.length].slug)}>
            →
          </button>
        </div>
      </div>
      <div className={styles.layout} data-fashion={fashion}>
        <ReferencePhoto src={fashion ? photo.image : roomPhoto(room.slug)} title={title} portrait={fashion} />
        <div className={styles.info}>
          <div aria-live="polite">
            <small>{fashion ? 'Alaya Insider  /  Outfit ideas' : room.name}</small>
            <h2>{title}</h2>
            <p>{fashion ? photo.tip : phone?'Choose accessories based on your exact phone model and charging specifications.':washer?'Start with your machine’s manual and available installation space.':room.detail}</p>
          </div>
          {fashion && (
            <div className={styles.thumbs} aria-label="Choose a look" role="group">
              {galleryChoices(referenceFor(piece?.garment, piece?.male, piece?.name)).map((id) => (
                <button
                  key={id}
                  aria-pressed={look === id}
                  aria-label={looks[id].title}
                  onClick={() => setLook(id)}
                >
                  <Image unoptimized src={looks[id].image} alt="" width={80} height={120} loading="lazy" />
                </button>
              ))}
            </div>
          )}
          <p className={styles.disclosure}>
            AI style reference · See the original product photos for exact details.
          </p>
          {fashion && piece && (
            <Link href={'/product/' + piece.slug} className={styles.back}>
              {piece.image && (
                <img
                  src={piece.image}
                  width="48"
                  height="62"
                  alt=""
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    e.currentTarget.hidden = true;
                  }}
                />
              )}
              <span>
                Back to product
                <br />
                {piece.name}
              </span>
            </Link>
          )}
          {room.is_live && (
            <div className={styles.actions}>
              <button className={css.primary} onClick={() => setShopping(true)}>
                {fashion ? 'Find similar pieces' : 'Browse products'} →
              </button>
              {!fashion&&!phone&&room.slug==='electronics'&&<a href="#setup/14">Plan a smartphone setup ↗</a>}
              {!fashion&&!washer&&room.slug==='home-appliances'&&<a href="#setup/51">Plan a laundry setup ↗</a>}
              {fashion && (
                <Link prefetch={false} href={piece ? '/looks?piece=' + piece.slug : '/looks'}>
                  Build an outfit ↗
                </Link>
              )}
            </div>
          )}
        </div>
      </div>
      {phone&&room.slug==='electronics'&&<SetupChecklist key="phone" kind="phone"/>}
      {washer&&room.slug==='home-appliances'&&<SetupChecklist key="washer" kind="washer"/>}
      {!fashion && room.is_live && !phone && !washer && <RoomShelf room={room.slug} key={room.slug} />}
      {shopping && room.is_live && (
        <Products
          key={room.slug+(phone?'phone':washer?'washer':'')}
          handset={phone}
          washer={washer}
          room={room}
          close={() => setShopping(false)}
          garment={photo.term}
          dress={
            forMen(look)
              ? look === 'navy'
                ? 'shirt-midnight'
                : 'shirt-ivory'
              : look === 'merlot'
                ? 'dress-merlot'
                : 'dress'
          }
          handbag={forMen(look) ? (look === 'navy' ? 'trousers-stone-grey' : 'trousers-brown') : 'handbag'}
          male={forMen(look)}
        />
      )}
    </section>
  );
}
