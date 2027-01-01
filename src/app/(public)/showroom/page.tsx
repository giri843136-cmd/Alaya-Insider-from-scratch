import { photoResolver } from '@/lib/supplier-photo-lookup';
import { fitting } from '@/lib/fitting';
import getDb from '@/lib/db';
import { railLabel } from '@/lib/rail-product';
import Showroom from '@/components/showroom/Showroom';
import {headers} from 'next/headers';
import {resolveVisitorStore} from '@/lib/geo';
import {detectedCountry} from '@/lib/global-market-scope';
import {getLiveCategoryIndex,getDepartmentsWithVisibility } from '@/lib/category-promotion';
import { ensureDbReady } from '@/lib/init';
import Link from 'next/link';

export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'Style Gallery | Alaya Insider',
  description: 'Browse outfit photographs and styling ideas across Alaya Insider departments.',
  alternates: { canonical: '/showroom' },
};
function getReference(slug?: string) {
  if (typeof slug !== "string" || !/^[a-z0-9-]{1,220}$/.test(slug)) return;
  const db = getDb();
  const row = db.prepare(`SELECT p.slug,p.name,p.primary_image,p.gallery_images,c.name AS category,sc.name AS subcategory
    FROM products p LEFT JOIN categories c ON c.id=p.category_id
    LEFT JOIN categories sc ON sc.id=p.subcategory_id
    WHERE p.slug=? AND p.status='published' AND p.deleted_at IS NULL AND COALESCE(p.global_market_scope,'worldwide')<>'us_only' AND COALESCE(p.availability,'')<>'out_of_stock'`).get(slug) as
    {slug:string;name:string;primary_image:string;gallery_images?:string;category:string|null;subcategory:string|null}|undefined;
  const look = row && fitting(row.name,row.category||'',row.subcategory||'');
  if (!row || !look) return;
  const image = photoResolver(db)(row);
  return {...look, slug, name:railLabel(row.name), image};
}

export default async function ShowroomPage({searchParams}:{searchParams:Promise<{piece?:string}>}) {
  ensureDbReady();
  const piece = getReference((await searchParams).piece);
  const departments = getDepartmentsWithVisibility(getLiveCategoryIndex(detectedCountry(resolveVisitorStore(await headers())))).map(({ name, slug, is_live }) => ({ name, slug, is_live }));
  return (
    <>
      <h1 className="sr-only">Alaya Insider Style Gallery</h1>
      <Showroom key={piece?.slug || 'studio'} departments={departments} piece={piece} />
      <nav className="container-page discovery-links" aria-label="Continue shopping">
        {departments
          .filter((d) => d.is_live)
          .map((d) => (
            <Link key={d.slug} href={'/category/' + d.slug}>
              <strong>{d.name}</strong>
              <span>Browse products →</span>
            </Link>
          ))}
      </nav>
    </>
  );
}
