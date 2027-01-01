import { listingPhoto } from '@/lib/supplier-photo-lookup';
import { shopperText, listingNotes, publicFacts, specificationConflict } from '@/lib/shopper-copy';
import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { parseStringList, parseContentObject } from '@/lib/json-lists';
import { rateLimit, getClientIP } from '@/lib/rate-limit';
import {detectedCountry,regionalCatalogueSql} from '@/lib/global-market-scope';
import {resolveVisitorStore} from '@/lib/geo';
import { COMPARE_MAX_PRODUCTS } from '@/lib/compare-fields';

/**
 * The shopper's side of comparing (owner, 2026-11-30: "comparison that should be
 * completely user choice whatever the user want to compare the product he can
 * compare side by side").
 *
 * The tray lives in the visitor's browser (src/lib/compare-basket.ts) and holds
 * only slugs. This endpoint turns those slugs into the rows the table needs —
 * nothing else. It answers for ANY published product, in the order asked, and it
 * never reads or writes a `comparisons` row: editorial comparisons stay the
 * admin's, this is the shopper's own.
 *
 * FIELD ALLOW-LIST (explicit, like every other public read): name, slug, image
 * and the editorial copy the product page already prints — brand, category,
 * best-for, why-we-recommend, short description, pros, cons, specifications.
 * Commercial fields never leave the server here: no current_price, no
 * previous_price, no rating/review_count, no tracking ids, no affiliate URLs.
 * The comparison's call to action is a link to the product page, where the
 * geo-resolved, tracked button already lives.
 */
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  ensureDbReady();
  const rl = rateLimit(`compare:${getClientIP(req)}`, 60, 60000);
  if (!rl.allowed) {
    return NextResponse.json({ products: [] }, { status: 429 });
  }

  const raw = new URL(req.url).searchParams.get('slugs') || '';
  const slugs = raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^[a-z0-9-]{1,220}$/i.test(s))
    .filter((s, i, all) => all.indexOf(s) === i)
    .slice(0, COMPARE_MAX_PRODUCTS);

  if (slugs.length === 0) return NextResponse.json({ products: [] });

  const db = getDb();
  const region=regionalCatalogueSql(detectedCountry(resolveVisitorStore(req.headers)));
  const rows = db
    .prepare(
      `SELECT p.slug, p.name,p.global_market_scope, p.primary_image, p.gallery_images, p.image_alt, p.short_description,
              p.why_we_recommend, p.best_for, p.pros, p.cons, p.specifications,
              b.name AS brand_name, c.name AS category_name, c.slug AS category_slug,sc.name AS subcategory_name
         FROM products p
         LEFT JOIN brands b ON p.brand_id = b.id
         LEFT JOIN categories c ON p.category_id = c.id LEFT JOIN categories sc ON p.subcategory_id = sc.id
        WHERE p.slug IN (${slugs.map(() => '?').join(',')})
          AND p.status = 'published' AND p.deleted_at IS NULL${region}`,
    )
    .all(...slugs) as any[];

  // The tray's own order, never the scan order: a comparison whose columns swap
  // between requests is a defect, not a quirk.
  const bySlug = new Map(rows.map(listingPhoto(db)).map((r) => [r.slug, r]));
  const products = slugs
    .map((slug) => bySlug.get(slug))
    .filter(Boolean)
    .map((p: any) => ({
      slug: p.slug,
      ...(p.global_market_scope==='us_only'?{global_market_scope:'us_only'}:{}),
      name: listingNotes(p).name,
      brand: p.brand_name || '',
      category: p.category_name || '',
      category_slug: p.category_slug || '',
      image: p.primary_image || '',
      image_alt: p.image_alt || p.name,
      summary: specificationConflict(p)?'Conflicting wattages. Confirm the model with the retailer.':shopperText(p.short_description),
      best_for: shopperText(p.best_for),
      why: listingNotes(p).why_we_recommend,
      pros: parseStringList(p.pros).map(shopperText).filter(Boolean).slice(0, 4),
      cons: parseStringList(p.cons).map(shopperText).filter(Boolean).slice(0, 4),
      specs: publicFacts(parseContentObject<Record<string, unknown>>(p.specifications),p),
    }));

  return NextResponse.json({products},{headers:{'Cache-Control':'private, no-store'}});
}
