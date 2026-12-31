import {fittingInventory} from '@/lib/atelier-assets';
import FashionSearch from '@/components/looks/FashionSearch';
import Link from 'next/link';
import {headers} from 'next/headers';
import {ensureDbReady} from '@/lib/init';
import getDb from '@/lib/db';
import {resolveVisitorStore} from '@/lib/geo';
import {outfit} from '@/lib/outfits';
import {occasionOf,parseLookPicks} from '@/lib/wardrobe';
import LookBoard from '@/components/looks/LookBoard';
import SavedLooks from '@/components/looks/SavedLooks';
import css from '@/components/looks/Looks.module.css';
import {canonicalMeta} from '@/lib/seo';

export const dynamic='force-dynamic';
export const metadata={title:'Build an outfit | Alaya Insider',description:'Start with a favourite piece. Try everyday, work, evening and festive pairings, swap accessories and save your look.',...canonicalMeta('/looks')};
export default async function LooksPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  ensureDbReady();
  const params=await searchParams;
  const first=(key:string)=>typeof params[key]==='string'?params[key]:'';
  // Photo-first: keep the legacy explicit preview URL, never start a model for a normal shopping visit.
  const studio=first('view')==='studio';
  const mode=occasionOf(first('occasion'));
  const slug=first('piece');
  const picks=parseLookPicks(first('picks'));
  const data=outfit(getDb(),slug,mode,picks,resolveVisitorStore(await headers()).store==='in');

  const available=data?fittingInventory([...new Set([data.anchor.slug,...data.ensembles.flatMap(e=>e.slots.flatMap(s=>s.options.map(p=>p.slug)))])],data.male):[];
  return <div className={css.page}>
    {data?<LookBoard studio={studio} key={[slug,mode,studio,...picks].join('|')} data={data} initial={mode} available={available}/>:<div className={css.empty}>
      <h1>{slug?'This piece can’t be styled right now':'Find your starting piece'}</h1>
      <p>Choose an available fashion listing with a photo and a retailer link to build a look.</p>
      <FashionSearch mode={mode}/>
      {slug&&<Link href="/looks" prefetch={false}>Start another look</Link>}
      <Link href="/products?category=fashion">Browse fashion</Link>
      <Link target="_blank" rel="noopener" prefetch={false} href="/looks/maison-edit">Try on 81 looks in the Maison Edit demo</Link>
      <Link href="/showroom#atelier">Browse style references</Link>
    </div>}
    <SavedLooks/>
  </div>;
}
