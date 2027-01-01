import { listingPhoto } from '@/lib/supplier-photo-lookup';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { canonicalMeta, ogMeta, hasArticleTestBasis, hasComparativeBasis, yearTitleIsRefreshed, stripTitleClaims, stripExcerptClaims, safeArticleDisplay } from '@/lib/seo';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { renderArticleMarkers, parseRelatedProducts } from '@/lib/article-product-references';
import ReadingProgress from '@/components/public/ReadingProgress';
import { sanitizeEditorialHtml } from '@/lib/sanitize-editorial-html';
import type { CSSProperties } from 'react';
import Breadcrumbs from '@/components/public/Breadcrumbs';
import { breadcrumbNode, getSiteIdentity, isoDateTime, jsonLdGraph, safeJsonLd, SITE_URL } from '@/lib/structured-data';
import NewsletterBox from '@/components/public/NewsletterBox';
import type { Metadata } from 'next';
import Image from 'next/image';
import { isLinkedSupplierImage } from '@/lib/linked-supplier-images';
import {headers} from 'next/headers';
import {resolveVisitorStore} from '@/lib/geo';
import {detectedCountry,regionalCatalogueSql} from '@/lib/global-market-scope';
import { getCspNonce } from '@/lib/csp-nonce';

export const revalidate = 300; // Cache articles 5 minutes

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  ensureDbReady();
  const { slug } = await params;
  const article = getDb().prepare("SELECT * FROM articles WHERE slug = ? AND status = 'published' AND deleted_at IS NULL").get(slug) as any;
  if (!article) return { title: 'Article Not Found' };
  // UNIT P2 (owner ruling 2026-09-26): the SECOND net behind the publish
  // gate. An article title or excerpt may not emit a claim the row cannot
  // support — without the five test fields the claim phrases are stripped
  // from what renders (title, description, og mirrors). With basis, the
  // row's own copy emits verbatim. Nothing is invented; removal only.
  const basis = hasArticleTestBasis(article);
  // UNIT V1: the article title follows the SAME basis rule as products —
  // one gate shape. The five fields restore experiential/judgment wording;
  // a comparative test_method restores superlatives; a year survives only a
  // real editorial refresh (updated_at after the advertised year).
  const titleBasis = {
    testBasis: basis,
    comparativeBasis: hasComparativeBasis(article.test_method),
    editorialRefresh: yearTitleIsRefreshed(article.title || '', article.updated_at),
  };
  const rawTitle = article.seo_title || `${article.title} — Alaya Insider`;
  const { title: safeTitle } = stripTitleClaims(rawTitle, {
    ...titleBasis,
    judgmentBasis: basis, // V2a: the five fields restore judgment wording
  });
  const rawDescription = article.seo_description || article.excerpt || '';
  const safeDescription = basis ? rawDescription : stripExcerptClaims(rawDescription).excerpt;
  // UNIT P2: the DISPLAY title/excerpt (h1, breadcrumb, JSON-LD headline,
  // page copy) pass through the same ONE gate — a claim with no basis is
  // not emitted anywhere, not only in the <head>.
  const display = safeArticleDisplay(article);
  return {
    title: safeTitle,
    description: safeDescription || undefined,
    ...canonicalMeta(`/journal/${slug}`),
    ...ogMeta({
      path: `/journal/${slug}`,
      title: safeTitle,
      description: safeDescription || undefined,
      type: 'article',
      rowImage: article.featured_image,
    }),
  };
}

export default async function ArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const nonce = await getCspNonce();
  const region=regionalCatalogueSql(detectedCountry(resolveVisitorStore(await headers())));
  ensureDbReady();
  const { slug } = await params;
  const db = getDb();

  const article = db.prepare(`
    SELECT a.*, ac.name as category_name, ac.slug as category_slug,
           u.first_name || ' ' || u.last_name as author_name
    FROM articles a
    LEFT JOIN article_categories ac ON a.category_id = ac.id
    LEFT JOIN users u ON a.author_id = u.id
    WHERE a.slug = ? AND a.status = 'published' AND a.deleted_at IS NULL
  `).get(slug) as any;

  // A draft is not a page (audit 2026-12-01). The index already filtered on
  // status, so an unpublished guide was invisible in the list while being
  // readable by anyone who knew — or guessed — its slug. Same rule as products:
  // published and not deleted, or 404.
  if (!article) notFound();

  // UNIT P2: the display-side gate — h1, breadcrumb and JSON-LD headline
  // emit the SAME gated title/excerpt as the <head> (one decision).
  const display = safeArticleDisplay(article);

  // Same category first; fill with the newest other articles so single-
  // article categories still show a related section.
  const relatedArticles = db.prepare(`
    SELECT a.id, a.title, a.slug, a.excerpt, a.featured_image, ac.name as category_name, a.updated_at, a.test_method,
           a.test_period, a.reviewer_name, a.reviewer_date, a.verdict
    FROM articles a LEFT JOIN article_categories ac ON a.category_id = ac.id
    WHERE a.id != ? AND a.status = 'published' AND a.deleted_at IS NULL
    ORDER BY CASE WHEN a.category_id = ? THEN 0 ELSE 1 END, a.published_at DESC
    LIMIT 3
  `).all(article.id, article.category_id);

  const disclosure = (db.prepare("SELECT value FROM site_settings WHERE key = 'affiliate_disclosure'").get() as any)?.value || '';
  const publishedDate = article.published_at ? new Date(article.published_at).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : '';

  return (
    <article className="max-w-narrow mx-auto px-4 sm:px-6 py-8">
      {/* 3px progress line, fixed at the top. It measures the body below, not
          the page, so 100% lands on the last line of prose rather than in the
          footer. Nothing is hidden if it never mounts. */}
      <ReadingProgress />
      <Breadcrumbs items={[
        { label: 'Journal', href: '/journal' },
        ...(article.category_name ? [{ label: article.category_name, href: `/journal?category=${article.category_slug}` }] : []),
        { label: display.title },
      ]} />

      <header className="mb-10" data-reveal>
        {article.category_name && (
          <p className="section-eyebrow">{article.category_name}</p>
        )}
        {/* The article title is the one headline a reader actually chooses by,
            so it gets the display face at magazine scale rather than a bold
            3xl sans — the same voice the collection plates and page titles use. */}
        <h1 className="mt-2 font-display text-[clamp(1.85rem,1.8vw+1.15rem,3rem)] font-semibold leading-[1.08] tracking-[-0.025em] text-accent text-balance">
          {display.title}
        </h1>
        {article.subtitle && (
          <p className="mt-3 text-[1.05rem] leading-relaxed text-ink-muted">{article.subtitle}</p>
        )}
        {/* UNIT P2: the gated excerpt renders under the h1 when the body
            itself is too thin to describe — removal only, never invention. */}
        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-4 text-[12px] text-ink-muted/80">
          {article.author_name && <span>By {article.author_name}</span>}
          {publishedDate && <span>{publishedDate}</span>}
          {article.reading_time > 0 && <span>{article.reading_time} min read</span>}
        </div>
      </header>

      {article.featured_image && (
        <div className="aspect-[16/9] bg-gray-100 rounded-lg overflow-hidden mb-10" data-reveal>
          <Image unoptimized={isLinkedSupplierImage(article.featured_image)} referrerPolicy="no-referrer" src={article.featured_image} alt={article.title} width={1200} height={675} sizes="(max-width: 1024px) 100vw, 900px" priority className="h-full w-full object-cover" />
        </div>
      )}

      {disclosure && (
        <div className="bg-gray-50 rounded-md p-4 mb-8">
          <p className="text-xs text-gray-400">{disclosure}</p>
        </div>
      )}

      {/* P9: [product:slug] markers (inserted via the editor's product picker)
          transform server-side into inline product links. Unresolvable markers
          render verbatim — never silently dropped — while the publish gate
          (the primary control) keeps them out of published articles. */}
      <div
        className="article-content"
        data-reading-range
        dangerouslySetInnerHTML={{ __html: sanitizeEditorialHtml(renderArticleMarkers(article.content).html) }}
      />

      {(() => {
        // P9: the explicit "Products referenced in this article" block —
        // related_products chosen in the editor, resolved to live rows.
        const slugs = parseRelatedProducts(article.related_products);
        if (slugs.length === 0) return null;
        const bySlug = getDb().prepare(
          `SELECT p.name, p.slug,p.global_market_scope, p.primary_image, p.gallery_images, b.name AS brand_name
           FROM products p LEFT JOIN brands b ON b.id = p.brand_id
           WHERE p.slug = ? AND p.status = 'published' AND p.deleted_at IS NULL${region}`
        );
        const rows = slugs.map((s: string) => bySlug.get(s.toLowerCase()) as any).filter(Boolean).map(listingPhoto(getDb()));
        if (rows.length === 0) return null;
        return (
          <div className="mt-10 border border-gray-100 rounded-lg p-5 bg-gray-50">
            <h2 className="text-sm font-semibold text-accent mb-3">Products referenced in this article</h2>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              {rows.map((p: any) => (
                <Link key={p.slug} href={`/product/${p.slug}`} className="group block overflow-hidden rounded-[14px] border border-line bg-white">
                  {p.primary_image && (
                    <Image unoptimized={isLinkedSupplierImage(p.primary_image)} src={p.primary_image} alt={p.name} width={420} height={530} sizes="(max-width: 768px) 50vw, 280px" className="aspect-[42/53] w-full object-cover" referrerPolicy="no-referrer" loading="lazy" />
                  )}
                  <div className="p-3">
                    {p.brand_name && <p className="text-[10px] uppercase tracking-[0.12em] text-ink-muted">{p.brand_name}</p>}
                    <h3 className="mt-1 line-clamp-2 text-[13px] font-medium leading-snug group-hover:text-accent">{p.name}{p.global_market_scope==='us_only'?' · United States only':''}</h3>
                    <p className="mt-2 text-[11px] text-ink-muted">View details →</p>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        );
      })()}

      <div className="border-t border-gray-100 mt-12 pt-12">
        <NewsletterBox source="article" />
      </div>

      {relatedArticles.length > 0 && (
        <div className="mt-12">
          <h2 className="text-lg font-semibold text-accent mb-6">Related Articles</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
            {(relatedArticles as any[]).map((a: any, relatedIndex: number) => (
              <Link
                key={a.id}
                href={`/journal/${a.slug}`}
                className="group"
                data-reveal
                style={{ '--reveal-delay': `${relatedIndex * 60}ms` } as CSSProperties}
              >
                <div className="aspect-[16/9] bg-gray-100 rounded-lg mb-3 overflow-hidden">
                  {a.featured_image && <Image unoptimized={isLinkedSupplierImage(a.featured_image)} referrerPolicy="no-referrer" src={a.featured_image} alt={a.title} width={800} height={450} sizes="(max-width: 768px) 100vw, 33vw" className="h-full w-full object-cover" loading="lazy" />}
                </div>
                {/* UNIT V1: related-article card titles pass the SAME title
                    gate as the detail pages and index cards — one decision
                    for every emitted title. */}
                <h3 className="break-words text-sm font-medium text-gray-800 group-hover:text-accent line-clamp-2">{
                  stripTitleClaims(a.title || '', {
                    judgmentBasis: hasArticleTestBasis(a),
                    testBasis: hasArticleTestBasis(a),
                    comparativeBasis: hasComparativeBasis(a.test_method),
                    editorialRefresh: yearTitleIsRefreshed(a.title || '', a.updated_at),
                  }).title
                }</h3>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Article & BreadcrumbList schema (escaped via safeJsonLd). */}
      <script
        nonce={nonce}
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd(
            jsonLdGraph([
              breadcrumbNode(`/journal/${slug}`, [
                { label: 'Home', href: '/' },
                { label: 'Journal', href: '/journal' },
                ...(article.category_name ? [{ label: article.category_name, href: `/journal?category=${article.category_slug}` }] : []),
                { label: display.title },
              ]),
              (() => {
                const identity = getSiteIdentity();
                const origin = (process.env.NEXT_PUBLIC_SITE_URL || SITE_URL).replace(/\/+$/, '');
                const rawImg = article.featured_image ? String(article.featured_image).trim() : '';
                const imgUrl = rawImg && rawImg.startsWith('/') && !rawImg.startsWith('//')
                  ? `${origin}${rawImg}`
                  : /^https?:\/\//i.test(rawImg)
                    ? rawImg
                    : undefined;
                return {
                  "@type": "Article",
                  headline: display.title,
                  description: display.excerpt,
                  ...(imgUrl ? { image: imgUrl } : {}),
                  author: article.author_name
                    ? { "@type": "Person", "name": article.author_name }
                    : { "@type": "Organization", "name": identity.name, "url": identity.url },
                  publisher: { "@type": "Organization", "name": identity.name, "url": identity.url },
                  datePublished: isoDateTime(article.published_at),
                  dateModified: isoDateTime(article.updated_at),
                };
              })(),
            ]),
          ),
        }}
      />
    </article>
  );
}
