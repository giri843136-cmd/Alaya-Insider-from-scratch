'use client';
import RoomShelf from './RoomShelf';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import {cuts,tailoring,searchTerms,type Cut} from '@/lib/look-preview';
import { accessoryFor,referenceCut,type Reference } from '@/lib/fitting';
import { availableRooms, bags, fabrics, type Department, type Room } from './departments';
import ProductCard from '../public/ProductCard';
import css from './Showroom.module.css';

type Render = ReturnType<typeof import('./viewer').createViewer>;
const previewAdvice:Record<string,string> = {
  'toys-games':'For stacking toys, check the age label, the smallest loose piece and how the base sits on a flat surface.',
  'automotive-mobility':'Measure the outside diameter and grip circumference of your wheel. Check the vehicle fit list before choosing a cover.',
  'tools-home-improvement-industrial':'Compare the battery platform and chuck size. A bare tool usually needs a separate battery and charger.',
  'lawn-garden':'Measure the nursery pot across the rim. Leave space to lift it out of the planter for watering.',
  'arts-crafts-sewing':'For washes, look for a soft brush that holds water. For thick paint, compare stiffer bristles and a shorter tip.',
  'collectibles-art-handmade':'Mark the base footprint on your shelf with paper. Check the weight, finish and whether the base is padded.',
};
const shades = fabrics.map(([name]) => name.toLowerCase().replace(/[^a-z]+/g, '-'));
const trousers = [
  ['Brown', '#ffffff', '#543728'],
  ['Black', '#342b2c', '#211e1e'],
  ['Midnight', '#455687', '#222c47'],
] as const;
const saveKey = 'alaya.wardrobe.v1';
function subscribeWardrobe(refresh: () => void) {
  window.addEventListener('storage', refresh);
  window.addEventListener(saveKey, refresh);
  return () => {
    window.removeEventListener('storage', refresh);
    window.removeEventListener(saveKey, refresh);
  };
}
function savedSelection() {
  try {
    const raw = localStorage.getItem(saveKey);
    if (raw && raw.length < 100) {
      const [m, f, p, s, b, j, skin, cut, hem, sleeve] = JSON.parse(raw);
      if (
        (!sleeve||['short','long','none'].includes(sleeve)) && (cut===undefined || cuts.includes(cut)) && (hem===undefined || [0,.24,.44,.61].includes(hem)) &&
        typeof m === 'boolean' &&
        typeof s === 'boolean' &&
        typeof j === 'boolean' &&
        Number.isInteger(skin) && skin >= 0 && skin <= 3 &&
        [f, p, b].every(Number.isInteger) &&
        fabrics[f] &&
        trousers[p] &&
        bags[b]
      )
        return raw;
    }
  } catch {
    /* Private browsing or stale local preferences. */
  }
  return '';
}
type Look = import('@/lib/look-preview').StyleModel & { skinTone?: number };

/** Accessible fabric names — never announce a raw hex in aria-live text. */
const hexNames: Record<string, string> = {};
for (const [name, hex] of fabrics) hexNames[hex.toLowerCase()] = name;
hexNames['#fffcf4'] = 'White';
hexNames['#f2e5cc'] = 'Ivory';
hexNames['#ddc7a4'] = 'Beige';
hexNames['#b78050'] = 'Tan';
hexNames['#c9a357'] = 'Gold';
hexNames['#b5b7ba'] = 'Silver';
hexNames['#273956'] = 'Navy';
hexNames['#206765'] = 'Teal';
hexNames['#816095'] = 'Purple';
hexNames['#78213b'] = 'Wine';
hexNames['#f7e6c5'] = 'Ivory';
hexNames['#151319'] = 'Black';
hexNames['#53221b'] = 'Cognac';
hexNames['#ffffff'] = 'Ivory';
export function fabricNameFor(hex: string): string {
  return hexNames[hex.toLowerCase()] || 'a soft tone';
}
type SceneProps = { kind: number; title: string; look: Look };
function Enlarged({ scene, close }: { scene: SceneProps; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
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
  return (
    <dialog ref={dialog} className={css.large} aria-label={scene.title + ' expanded view'} onCancel={close}>
      <Stage {...scene} dismiss={close} />
    </dialog>
  );
}
export function Stage({ kind, title, look, dismiss }: SceneProps & { dismiss?: () => void }) {
  const [expanded, setExpanded] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<Render | null>(null);
  const pointer = useRef<{ id: number; x: number; y: number } | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const { male } = look;
  const signature=JSON.stringify(look);
  useEffect(() => {
    let alive = true;
    function failed() {
      if (alive) setState('error');
    }
    const load = () =>
      import('./viewer')
        .then(({ createViewer }) => {
          if (!alive || !canvas.current) return;
          view.current = createViewer(canvas.current, failed, setBusy);
          setState('ready');
        })
        .catch(failed);
    let observer: IntersectionObserver | undefined;
    if (canvas.current && typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        ([entry]) => {
          if (!entry?.isIntersecting) return;
          observer?.disconnect();
          void load();
        },
        { rootMargin: '440px' },
      );
      observer.observe(canvas.current);
    } else void load();
    return () => {
      observer?.disconnect();
      alive = false;
      view.current?.dispose();
      view.current = null;
    };
  }, [retry]);
  useEffect(() => {
    if (state === 'ready') view.current?.update(kind, JSON.parse(signature));
  }, [kind, signature, state, retry]);
  const rotate = (x: number) => view.current?.rotate(x);
  const zoom = (amount: number) => view.current?.zoom(amount);
  const reset = () => view.current?.reset();
  return (
    <div className={css.stage} data-model={kind} data-renderer={state}>
      <button
        className={css.expand}
        onClick={() => (dismiss ? dismiss() : setExpanded(true))}
        aria-label={dismiss ? 'Close expanded view' : 'Expand 3D model'}
      >
        {dismiss ? (
          '×'
        ) : (
          <svg
            aria-hidden="true"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
          >
            <path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6" />
          </svg>
        )}
      </button>
      {expanded && <Enlarged scene={{ kind, title, look }} close={() => setExpanded(false)} />}
      <div className={css.arch} />
      <div className={css.dais} />
      {state !== 'ready' && kind === 0 && male && (
        <img
          alt=""
          className={css.poster}
          src="/studio/m4.webp"
          width="362"
          height="538"
          loading="lazy"
        />
      )}
      {(state==='loading'||(busy&&state!=='error'))&&<span className={css.loading} role="status">Loading 3D view…</span>}
      <p className={css.srOnly} aria-live="polite">
        {kind === 0
          ? `Model wearing ${male ? 'a shirt' : 'a dress'} in ${fabricNameFor(look.color)}. ${look.short ? 'Midi hemline.' : 'Maxi hemline.'} ${look.bag ? 'With a handbag.' : 'No handbag.'}`
          : `${title} scene.`}
      </p>
      <canvas
        ref={canvas}
        key={retry}
        tabIndex={0}
        className={css.canvas}
        role="img"
        aria-label={
          title +
          '. Interactive 3D model. Drag or use arrow keys to turn, plus or minus to zoom and Home to reset.'
        }
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          pointer.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
        }}
        onPointerMove={(e) => {
          const p = pointer.current;
          if (!p || p.id !== e.pointerId) return;
          view.current?.rotate((e.clientX - p.x) * 0.014, (e.clientY - p.y) * 0.005);
          p.x = e.clientX;
          p.y = e.clientY;
        }}
        onLostPointerCapture={() => {
          pointer.current = null;
        }}
        onKeyDown={(e) => {
          const keys: Record<string, () => void> = {
            ArrowLeft: () => rotate(-0.28),
            ArrowRight: () => rotate(0.28),
            ArrowUp: () => view.current?.rotate(0, -0.1),
            ArrowDown: () => view.current?.rotate(0, 0.1),
            '+': () => zoom(0.25),
            '=': () => zoom(0.25),
            '-': () => zoom(-0.25),
            Home: reset,
          };
          if (Object.hasOwn(keys, e.key)) {
            e.preventDefault();
            keys[e.key]();
          }
        }}
      />
      {state === 'ready' && <select aria-label="View angle" className={css.angle} value="" onChange={event=>view.current?.inspect(Number(event.target.value))}>
        <option disabled value="">View</option><option value="0">Front</option><option value="1">Side</option>
        <option value="2">Back</option><option value="-1">Other side</option>
      </select>}
      {state === 'error' ? (
        <button
          className={css.retry}
          onClick={() => {
            setState('loading');
            setRetry((i) => i + 1);
          }}
        >
          Reload 3D view
        </button>
      ) : (
        <div className={css.controls} role="group" aria-label="3D controls">
          <button aria-label="Turn left" onClick={() => rotate(-Math.PI / 4)}>
            ↶
          </button>
          <button aria-label="Zoom out" onClick={() => zoom(-0.28)}>
            −
          </button>
          <button aria-label="Reset view" title="Reset view" onClick={reset}>
            360°
          </button>
          <button aria-label="Zoom in" onClick={() => zoom(0.28)}>
            +
          </button>
          <button aria-label="Turn right" onClick={() => rotate(Math.PI / 4)}>
            ↷
          </button>
        </div>
      )}
    </div>
  );
}

const sceneSearch: Record<number,string[]> = {
  50:['headphones','earbuds','speaker'],14:['smartphone','charger','power bank'],
  51:['washing machine','dryer'],25:['perfume','fragrance'],30:['chair','lamp'],
  48:['suitcase','trolley','backpack'],28:['yoga mat','fitness'],35:['stacking','puzzle'],
  39:['backpack','bottle'],44:['drill','tool kit'],47:['planter','pot'],54:['gift','wrapping'],
  40:['steering wheel','car cover'],42:["artist's table",'paint','brush'],53:['sculpture','statue'],
};
function Products({
  handset,
  room,
  close,
  dress,
  garment,
  handbag,
  male,
}: {
  male: boolean;
  handset:boolean;
  room: Room;
  close: () => void;
  dress: string;
  garment: string;
  handbag: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const suggestions=sceneSearch[handset?14:room.kind] ?? [];
  const [term, setTerm] = useState(room.kind === 0 ? (male ? 'shirt' : garment) : suggestions[0] || '');
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{ key: string; products: any[]; failed: boolean }>();
  const query = new URLSearchParams({ category: room.slug });
  if (term) {
    query.set('search', term);
    if(room.kind !== 0 || (!male && term===garment && garment!=='dress')) query.set('sort','relevance');
    else query.set(
      'atelier',
      term === 'dress' || term === 'shirt' ? dress : term === 'handbag' || term === 'trousers' ? handbag : term,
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
        <p>The model is illustrative. Check the product photos for the exact style and colour.</p>
        {room.kind === 0 && (
          <div className={css.tabs}>
            {(male
              ? ['shirt', 'trousers', 'loafers', 'watch', 'belt', 'socks', '']
              : [garment, 'handbag', 'earrings', 'sunglasses', 'necklace', 'bracelet', 'sandals', 'socks', '']
            ).map((t) => (
              <button key={t} aria-pressed={term === t} onClick={() => setTerm(t)}>
                {t || 'All fashion'}
              </button>
            ))}
          </div>
        )}
        {room.kind!==0 && suggestions.length>0 && <div className={css.tabs}>
          {[...suggestions,''].map(t=><button key={t} aria-pressed={term===t} onClick={()=>setTerm(t)}>{t||'All products'}</button>)}
        </div>}
        {result?.key !== key ? (
          <p role="status">Loading products…</p>
        ) : result.failed ? (
          <button className={css.primary} onClick={() => setRetry((i) => i + 1)}>
            Try loading products again
          </button>
        ) : !result.products.length ? (
          <p>No matches for this selection. {term && <button className="underline" onClick={()=>setTerm('')}>See the whole department</button>}</p>
        ) : (
          <div className={css.cards}>
            {result.products.map((p) => (
              <ProductCard key={p.slug} product={p} />
            ))}
          </div>
        )}
        <Link className={css.primary} href={result?.key===key && !result.products.length ? '/category/'+room.slug : '/products?' + params}>
          {result?.key===key && !result.products.length ? 'Browse department' : 'Browse full results'} →
        </Link>
      </div>
    </dialog>
  );
}

export default function Showroom({ departments, piece }: { departments: Department[]; piece?: Reference }) {
  const rooms = availableRooms(departments).sort((a,b)=>Number(b.is_live)-Number(a.is_live));
  const [slug, setSlug] = useState('fashion');
  const [phone, setPhone] = useState(false);
  const initialCut=piece?.garment ? referenceCut(piece.garment,piece.name):'Dress';
  const accessory=piece?.garment==='accessory'?accessoryFor(piece.name):undefined;
  const [cut,setCut]=useState<Cut>(initialCut);
  const [fabric, setFabric] = useState(piece?.male&&['trousers','jeans'].includes(piece.garment||'')?2:piece?.fabric??2);
  const [male, setMale] = useState(piece?.male ?? false);
  const [jewels, setJewels] = useState(!!accessory && ['watch','bracelet','earrings','pendant'].includes(accessory));
  const isLower=piece?.garment==='trousers'||piece?.garment==='jeans';
  const [pant, setPant] = useState(piece?.male&&isLower?(piece.fabric===14?1:[3,13].includes(piece.fabric)?2:0):0);
  const [saveStatus, setSaveStatus] = useState('');
  const stored = useSyncExternalStore(subscribeWardrobe, savedSelection, () => '');
  const bagIndex=piece?.fabric===14?1:piece?.fabric===2?2:piece?.fabric===10?3:bags.findIndex(([,c])=>c===fabrics[piece?.fabric??2][1]);
  const [bag, setBag] = useState(accessory==='bag'||accessory==='clutch'?Math.max(0,bagIndex):piece?bags.length-1:0);
  const [skinTone, setSkinTone] = useState(0);
  const [sleeve,setSleeve]=useState<Look['sleeve']>();
  const [hem,setHem]=useState(tailoring(initialCut,piece?.name||'','').hem??0);
  const short=hem>0;
  const [shopping, setShopping] = useState(false);
  const selection = JSON.stringify([male, fabric, pant, short, bag, jewels, skinTone, cut, hem, sleeve]);
  function save() {
    try {
      localStorage.setItem(saveKey, selection);
      window.dispatchEvent(new Event(saveKey));
      setSaveStatus('Look saved on this device.');
    } catch {
      setSaveStatus('Storage unavailable');
    }
  }
  function recall() {
    const [m, f, p, s, b, j, skin, savedCut, savedHem, savedSleeve] = JSON.parse(stored);
    setSleeve(savedSleeve||undefined);
    if (typeof skin === 'number') setSkinTone(skin);
    setJewels(j === true);
    setMale(m);
    setFabric(f);
    setPant(p);
    setCut(savedCut??'Dress');
    setHem(savedHem??(s?.24:0));
    setBag(b);
  }
  const idx = Math.max(
    0,
    rooms.findIndex((d) => d.slug === slug),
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
      if (departments.some((d) => d.slug === route)) {
        setSlug(route);
        setPhone(hash === 'setup/14');
        if (hash === 'men' || hash === 'women' || hash === 'atelier') setMale(hash === 'men');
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
  const choose = (next: string, mobile = false) => {
    setSlug(next);
    setPhone(mobile);
    window.history.pushState(null, '', '#' + (mobile ? 'setup/14' : 'showroom/' + next));
  };
  const turn = (by: number) => {
    const current = rooms.findIndex(item => item.slug === room.slug);
    choose(rooms[(current + by + rooms.length) % rooms.length].slug);
  };
  const fashion = room.kind === 0;
  const handset = room.kind === 50 && phone;
  const colour=fabrics[fabric][1];
  const spec=tailoring(cut,initialCut===cut?piece?.name||'':'',colour);
  const showHem=['Dress','Skirt'].includes(cut);
  const model:Look={
    jewels,male,skinTone,trouser:trousers[pant][2],color:colour,short,bag:bags[bag][1],
    ...(!male?{...spec,sleeve:sleeve??spec.sleeve,hem:showHem?hem:0,earrings:jewels,bracelet:jewels}:{}),
      watch:jewels,trainers:accessory==='trainer',
      shades:accessory==='shades',socks:accessory==='socks'?colour:undefined,
      belt:accessory==='belt'?colour:undefined,
      shoe:accessory&&['heel','sandal','trainer','loafer','flat','jutti'].includes(accessory)?colour:undefined,
  };
  const title = handset ? 'Smartphone studio' : room.title;
  return (
    <section id="showroom" className={css.showroom} aria-label="3D Showroom" data-showroom="atelier">
      <div className={css.scene} data-styling={fashion ? 'yes' : 'no'}>
        <div className={css.intro}>
          <span className={css.kicker}>Curated Living, Beautifully Chosen</span>
          <h2>
            The 3D <em>Showroom</em>
          </h2>
          <p>{handset ? 'Examine the lenses, buttons and ports in a full rotation.' : room.detail}</p>
          <div className={css.ctas}>
            {room.is_live ? (
              <button className={css.primary} onClick={() => setShopping(true)}>
                {fashion ? 'Shop the look' : 'Shop this department'} <span aria-hidden="true">→</span>
              </button>
            ) : (
              <span className={css.preview}>Preview · Explore the scene</span>
            )}
            {fashion && room.is_live && <Link prefetch={false} href={piece?'/looks?piece='+piece.slug:'/looks'}>Build an outfit ↗</Link>}
            <Link href={room.is_live ? '/category/' + room.slug : '/products'}>
              {room.is_live ? 'Browse ' + room.name : 'Browse all products'} →
            </Link>
          </div>
        </div>
        <Stage
          kind={handset ? 14 : room.kind}
          title={fashion?(male?'Shirt and trousers':cut):title}
          look={model}
        />
        <div className={css.panel}>
          <span className={css.counter}>
            Scene {String(idx + 1).padStart(2, '0')} / {String(rooms.length).padStart(2, '0')}
          </span>
          <h3 aria-live="polite">{title}</h3>
          {fashion && piece && <Link href={'/product/'+piece.slug} className={css.reference}>
            {piece.image && <img src={piece.image} width="48" height="62" alt="" referrerPolicy="no-referrer" onError={e=>{e.currentTarget.hidden=true;}}/>}
            <span>Back to product<small>{piece.name}</small></span>
          </Link>}
          {fashion && <p className={css.styling}>{piece ? 'Style preview only. Check the original for fit, print and sizing.' : 'Explore silhouettes in 3D. Check fit and sizing with the retailer.'}</p>}
          {fashion ? (
            <div className={css.options}>
              <div className={css.tabs}>
                <button aria-pressed={!male} onClick={() => setMale(false)}>
                  Women
                </button>
                <button aria-pressed={male} onClick={() => setMale(true)}>
                  Men
                </button>
              </div>
              {!male&&<label className={css.cut}>Outfit
                <select value={cut} onChange={e=>{setCut(e.target.value as Cut);setSleeve(undefined);}}>
                  {cuts.map(c=><option key={c}>{c}</option>)}
                </select>
              </label>}
              <div>
                <span>
                  {male ? 'Shirt' : 'Colour'} <b>{fabrics[fabric][0]}</b>
                </span>
                <div className={css.swatches}>
                  {fabrics.map(([name, color], i) => (
                    <button
                      key={name}
                      title={name}
                      aria-label={name + ' ' + (male ? 'shirt' : cut.toLowerCase())}
                      aria-pressed={i === fabric}
                      style={{ backgroundColor: color }}
                      onClick={() => setFabric(i)}
                    />
                  ))}
                </div>
              </div>
              {male ? (
                <div>
                  <span>
                    Trousers <b>{trousers[pant][0]}</b>
                  </span>
                  <div className={css.swatches}>
                    {trousers.map(([name, , color], i) => (
                      <button
                        key={name}
                        aria-pressed={i === pant}
                        onClick={() => setPant(i)}
                        style={{ backgroundColor: color }}
                        aria-label={name + ' trousers'}
                      />
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  <label className={css.cut}>Sleeve
                    <select value={sleeve??spec.sleeve} onChange={e=>setSleeve(e.target.value as Look['sleeve'])}>
                      <option value="none">Sleeveless</option><option value="short">Short</option><option value="long">Long</option>
                    </select>
                  </label>
                  {showHem&&<label className={css.cut}>Hemline
                    <select value={hem} onChange={e=>setHem(Number(e.target.value))}>
                      <option value={0}>Maxi</option><option value={0.24}>Midi</option>
                      <option value={0.44}>Knee length</option><option value={0.61}>Mini</option>
                    </select>
                  </label>}
                  <div>
                    <span>
                      Handbag <b>{bags[bag][0]}</b>
                    </span>
                    <div className={css.swatches}>
                      {bags.map(([name, color], i) => (
                        <button
                          key={name}
                          title={name}
                          aria-label={color ? name + ' handbag' : name}
                          aria-pressed={bag === i}
                          style={{ backgroundColor: color || 'transparent' }}
                          onClick={() => setBag(i)}
                        >
                          {color ? '' : '×'}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
              <div className={css.tabs}>
                <button aria-pressed={jewels} onClick={()=>setJewels(!jewels)}>{jewels ? 'Remove jewellery & watch' : 'Add jewellery & watch'}</button>
              </div>
              <div>
                <span>Skin tone</span>
                <div className={css.swatches} role="group" aria-label="Skin tone">
                  {['#f2c9a4', '#c98a5e', '#a06a42', '#7d4f30'].map((tone, i) => (
                    <button key={tone} aria-pressed={skinTone === i} onClick={() => setSkinTone(i)} style={{ backgroundColor: tone }} aria-label={'Skin tone ' + (i + 1)} />
                  ))}
                </div>
              </div>
              <div className={css.save}>
                <button onClick={save} disabled={stored === selection}>
                  {stored === selection ? 'Saved on device' : 'Save look'}
                </button>
                {stored && stored !== selection && <button onClick={recall}>Restore</button>}
                {(stored===selection||saveStatus==='Storage unavailable')&&saveStatus}
              </div>
            </div>
          ) : (
            <>
              {room.kind === 50 && (
                <div className={css.tabs}>
                  <button aria-pressed={!phone} onClick={() => choose(room.slug)}>
                    Audio
                  </button>
                  <button aria-pressed={phone} onClick={() => choose(room.slug, true)}>
                    Phone
                  </button>
                </div>
              )}
              <p>{room.name}</p>
              {!room.is_live && <p className={css.previewGuide}>{previewAdvice[room.slug]}</p>}
              <button className={css.turn} onClick={() => turn(1)}>
                Next scene →
              </button>
            </>
          )}
          <small>Drag to rotate · Illustrative model</small>
        </div>
        <div className={css.chooser}>
          <button aria-label="Previous department" onClick={() => turn(-1)}>
            ←
          </button>
          <select aria-label="Showroom department" value={room.slug} onChange={(e) => choose(e.target.value)}>
            {rooms.map((d) => (
              <option value={d.slug} key={d.slug}>
                {d.name}{d.is_live ? '' : ' (preview)'}
              </option>
            ))}
          </select>
          <button aria-label="Next department" onClick={() => turn(1)}>
            →
          </button>
        </div>
      </div>
      {!fashion&&!handset&&<RoomShelf room={room.slug} key={room.slug}/>}
      {shopping && room.is_live && (
        <Products
          room={room}
          handset={handset}
          close={() => setShopping(false)}
          male={male}
          garment={searchTerms[cut]}
          dress={male ? 'shirt-' + shades[fabric] : ['dress', shades[fabric], hem===.61?'mini':hem===.44?'knee':short?'midi':'maxi'].join('-')}
          handbag={
            male
              ? 'trousers-' + trousers[pant][0].toLowerCase()
              : 'handbag-' + bags[bag][0].toLowerCase().replace(/\s+/g, '-')
          }
        />
      )}
    </section>
  );
}
