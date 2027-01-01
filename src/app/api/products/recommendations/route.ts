import { listingPhoto } from '@/lib/supplier-photo-lookup';
import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { rateLimit, getClientIP } from '@/lib/rate-limit';
import { productTypeFilter, SEARCH_PHOTO_ORDER } from '@/lib/product-search-relevance';
import { recommendationAudience, recommendationClass, sameRecommendationAudience } from '@/lib/recommendation-relevance';
import {detectedCountry,regionalCatalogueSql} from '@/lib/global-market-scope';
import {resolveVisitorStore} from '@/lib/geo';
import { railLabel } from '@/lib/rail-product';

type Candidate = {
  slug: string; name: string; primary_image: string|null; gallery_images: string|null;
  brand_name: string|null; category_name: string|null;global_market_scope?:string;
};
type Anchor = { slug: string; name: string; brand_name: string|null; category_id: string|null; subcategory_id: string|null };

// Recently viewed items stay on-device; the request carries at most twelve
// public slugs. Return related product classes, never purchase claims.
export async function GET(req: NextRequest) {
  if (!rateLimit(`recommendations:${getClientIP(req)}`, 60, 60000).allowed) return NextResponse.json({ products: [] }, { status: 429 });
  const slugs = Array.from(new Set((new URL(req.url).searchParams.get('slugs') || '').split(',').filter(s => /^[a-z0-9-]{1,220}$/.test(s)))).slice(0, 12);
  if (!slugs.length) return NextResponse.json({ products: [] });
  ensureDbReady();
  const db = getDb();
  const region=regionalCatalogueSql(detectedCountry(resolveVisitorStore(req.headers)));
  const marks = slugs.map(() => '?').join(',');
  const anchors = db.prepare(`SELECT p.slug,p.name,p.category_id,p.subcategory_id,b.name AS brand_name
    FROM products p LEFT JOIN brands b ON b.id=p.brand_id
    WHERE p.status='published' AND p.deleted_at IS NULL${region} AND p.slug IN (${marks}) AND p.category_id IS NOT NULL`).all(...slugs) as Anchor[];
  const bySlug = new Map(anchors.map(a=>[a.slug,a]));
  const photo = listingPhoto(db);
  const queues: Candidate[][] = [];
  for (const slug of slugs) {
    const anchor = bySlug.get(slug);
    if (!anchor) continue;
    const audience = recommendationAudience(anchor.name);
    const kind = recommendationClass(anchor.name,anchor.brand_name);
    const guard = kind ? productTypeFilter(kind) : null;
    // If we cannot establish a product class, use only the known leaf.
    // Otherwise allow same-class alternatives from the parent category.
    const leafOnly = !guard && !!anchor.subcategory_id;
    const rows = db.prepare(`SELECT p.slug,p.name,p.primary_image,p.gallery_images,p.global_market_scope,b.name AS brand_name,c.name AS category_name
      FROM products p LEFT JOIN brands b ON b.id=p.brand_id LEFT JOIN categories c ON c.id=p.category_id
      WHERE p.status='published' AND p.deleted_at IS NULL${region} AND COALESCE(p.availability,'')<>'out_of_stock'
      AND p.slug NOT IN (${marks}) AND p.category_id=?
      ${leafOnly?'AND p.subcategory_id=?':''} ${guard?'AND '+guard.sql:''}
      ORDER BY CASE WHEN p.subcategory_id=? THEN 0 ELSE 1 END, ${SEARCH_PHOTO_ORDER}, p.is_editors_pick DESC,p.created_at DESC,p.id ASC LIMIT 40`)
      .all(...slugs,anchor.category_id,...(leafOnly?[anchor.subcategory_id]:[]),...(guard?.params||[]),anchor.subcategory_id) as Candidate[];
    const eligible = rows.filter(p=>sameRecommendationAudience(audience,recommendationAudience(p.name))).map(photo);
    // Correct photos and an explicit matching audience are stronger than a
    // newly created listing. Unknown audience is not a competing audience.
    eligible.sort((a,b)=>Number(Boolean(b.primary_image))-Number(Boolean(a.primary_image))
      || Number(!!audience && recommendationAudience(b.name)===audience)-Number(!!audience && recommendationAudience(a.name)===audience));
    queues.push(eligible);
  }
  const seen = new Set(slugs);
  const labels = new Set<string>();
  const products: Candidate[] = [];
  // Each recently viewed product gets a fair chance, without repeated variants.
  for (let i=0; i<40 && products.length<8; i++) {
    for (const queue of queues) {
      const item = queue[i];
      if (!item || seen.has(item.slug)) continue;
      const label = railLabel(item.name).toLocaleLowerCase();
      if (labels.has(label)) continue;
      seen.add(item.slug);labels.add(label);products.push(item);
      if (products.length===8) break;
    }
  }
  const publicRows=products.map(({slug,name,primary_image,brand_name,category_name,global_market_scope})=>({slug,name,primary_image,brand_name,category_name,...(global_market_scope==='us_only'?{global_market_scope}:{})}));
  return NextResponse.json({ products: publicRows }, { headers: {'Cache-Control':'private, no-store'} });
}
