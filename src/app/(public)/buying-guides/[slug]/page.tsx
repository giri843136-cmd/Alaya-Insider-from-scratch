import {notFound} from 'next/navigation';
import Link from 'next/link';
import {buyingNotes} from '@/lib/buying-notes';
import {canonicalMeta,ogMeta} from '@/lib/seo';
import {headers} from 'next/headers';
import {resolveVisitorStore} from '@/lib/geo';
import {detectedCountry} from '@/lib/global-market-scope';
import {guideSets} from '@/lib/shopping-guides';
import {ensureDbReady} from '@/lib/init';
import ProductRail from '@/components/public/ProductRail';
import NewsletterBox from '@/components/public/NewsletterBox';
import Measure from './Measure';
export const dynamic='force-dynamic';
type Props={params:Promise<{slug:string}>};
async function note({params}:Props){
  const {slug}=await params;
  return buyingNotes.find(g=>g.slug===slug)??notFound();
}
export async function generateMetadata(props:Props){
  const g=await note(props);
  const path='/buying-guides/'+g.slug;
  return {title:g.seoTitle,description:g.intro,...canonicalMeta(path),...ogMeta({path,title:g.seoTitle,description:g.intro,type:'article'})};
}
export default async function Guide(props:Props){
  const g=await note(props);
  ensureDbReady();
  const set=guideSets(g.term,detectedCountry(resolveVisitorStore(await headers())))[0];
  return <div className="container-page py-10">
    <article className="mx-auto max-w-3xl text-ink">
      <Link href="/collections" className="section-eyebrow">Buying guides / {g.label}</Link>
      <h1 className="shop-h1 mt-5">{g.title}</h1>
      <p className="my-6 font-display text-2xl leading-snug">{g.intro}</p>
      <p className="mb-8 border-b border-line pb-4 text-sm">Alaya Insider editorial team · Measurement guide · <Link href="/affiliate-disclosure" className="underline">We may earn a commission on purchases</Link></p>
      <h2 className="font-display text-3xl">What to measure</h2>
      <p className="my-4 leading-7">{g.method}</p><p className="leading-7">{g.example}</p>
      <Measure key={g.slug} labels={g.dimensions} unit={g.unit} result={g.result} slug={g.slug} direction={'difference' in g?g.difference:undefined}/>
      <p className="text-sm leading-6">{g.caution}</p>
      <h2 className="mb-4 mt-10 font-display text-3xl">Which detail matters most?</h2>
      {g.choices.map(([use,feature,test])=><section className="grid gap-2 border-t border-line py-5 sm:grid-cols-3" key={use}>
        <h3 className="font-medium">{use}</h3><div className="sm:col-span-2"><strong>{feature}</strong><p>{test}</p></div>
      </section>)}
      <h2 className="mt-8 font-display text-3xl">Before you order</h2>
      <p className="my-5 leading-7">{g.closing}</p>
      <p className="mb-6 text-sm">Examples use illustrative measurements. Catalogue matches are based on listing details. Confirm the selected variant and current price with the retailer.</p>
    </article>
    {set&&<section className="shop-window guide-edit"><ProductRail title={set.title} products={set.products} href={set.href} linkLabel="Browse all"/>
      <Link href={set.compare} className="btn btn-outline">Compare {Math.min(3,set.products.length)} items</Link></section>}
    <section className="mx-auto mt-10 max-w-3xl rounded-xl border border-line bg-paper p-5 sm:p-7" aria-label="Continue your shopping research">
      {!set && <div className="mb-5 text-center">
        <h2 className="font-display text-2xl text-ink">No curated comparison yet</h2>
        <p className="mt-2 text-sm text-ink-muted">We do not currently have enough suitable catalogue matches for a meaningful comparison in this guide. Keep your measurements rather than settling for an unrelated product.</p>
      </div>}
      <NewsletterBox compact source={'guide-'+g.slug} title="Get the Insider Letter"
        subtitle="Free weekly shopping edits and practical buying guides, sent only after you confirm your email." ctaText="Join the free letter" />
    </section>
    <nav className="mx-auto mt-10 grid max-w-3xl gap-4 border-t border-line py-6" aria-label="More buying guides">{buyingNotes.filter(x=>x!==g).map(x=><Link key={x.slug} className="underline" href={'/buying-guides/'+x.slug}>{x.title} →</Link>)}</nav>
  </div>;
}
