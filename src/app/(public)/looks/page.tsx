import {existsSync} from 'node:fs';
import {join} from 'node:path';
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
  const mode=occasionOf(first('occasion'));
  const slug=first('piece');
  const picks=parseLookPicks(first('picks'));
  const data=outfit(getDb(),slug,mode,picks,resolveVisitorStore(await headers()).store==='in');
  const rig=join(process.cwd(),'public/studio/fitting',data?.male?'men':'women');
  const fitted=data&&existsSync(join(rig,'body.glb'))?
    [...new Set([data.anchor,...data.ensembles.flatMap(e=>e.slots.flatMap(s=>s.options))].map(p=>p.slug))]
      .filter(id=>existsSync(join(rig,'items',id+'.glb'))):[];
  return <div className={css.page}>
    {data?<LookBoard available={fitted} initialFocus={first('focus')} key={[slug,mode,first('focus'),...picks].join('|')} data={data} initial={mode}/>:<div className={css.empty}>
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
