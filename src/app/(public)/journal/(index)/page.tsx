import Link from 'next/link';
import BuyingGuideLinks from '@/components/public/BuyingGuideLinks';
import type { CSSProperties } from 'react';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import Breadcrumbs from '@/components/public/Breadcrumbs';
import NewsletterBox from '@/components/public/NewsletterBox';
import EditorialCover from '@/components/public/EditorialCover';
import { notFound } from 'next/navigation';

// Query-aware (topic filter) → rendered per request, like the rest of the
// storefront. Canonical stays path-only (query variants are crawl variants).
export const dynamic = 'force-dynamic';
import { canonicalMeta, ogMeta, stripTitleClaims, hasArticleTestBasis, hasComparativeBasis, yearTitleIsRefreshed } from '@/lib/seo';
import Image from 'next/image';
import { isLinkedSupplierImage } from '@/lib/linked-supplier-images';

export const metadata = { title: 'Journal — Alaya Insider', description: 'Buying guides, reviews, and product recommendations.', ...canonicalMeta('/journal'), ...ogMeta({ path: '/journal', title: 'Journal — Alaya Insider', description: 'Buying guides, reviews, and product recommendations.', allowSiteDefault: true }) };

interface Props {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

export default async function JournalPage(props: Props) {
  ensureDbReady();
  const db = getDb();
  // Props may be absent when the suite renders the page directly (the guard's
  // render() calls the component with no arguments) — treat it as no filters.
  const sp = (await (props ?? ({} as Props)).searchParams) ?? {};
  const activeCategory = Array.isArray(sp.category) ? sp.category[0] : (sp.category || '');
  const searchQ = (Array.isArray(sp.q) ? sp.q[0] : (sp.q || '')).trim().slice(0, 80);
  const sort = Array.isArray(sp.sort) ? sp.sort[0] : (sp.sort || 'newest');
  const page = Math.max(1, parseInt(Array.isArray(sp.page) ? sp.page[0] : (sp.page || '1'), 10) || 1);
  const PER_PAGE = 12;

  const categories = db.prepare(
    `SELECT ac.*, COUNT(a.id) AS article_count FROM article_categories ac
     LEFT JOIN articles a ON a.category_id = ac.id AND a.status = 'published' AND a.deleted_at IS NULL
     GROUP BY ac.id ORDER BY ac.name`,
  ).all() as any[];
  // A bogus topic is a 404, not an empty-state dead end.
  if (activeCategory && !categories.some((c: any) => c.slug === activeCategory)) notFound();
  // Empty topics are hidden from the chips (like empty brands); they reappear
  // automatically when their first article is published.
  const nonEmpty = categories.filter((c: any) => Number(c.article_count) > 0);

  const total = (db.prepare(`
    SELECT COUNT(*) AS n FROM articles a LEFT JOIN article_categories ac ON a.category_id = ac.id
    WHERE a.status = 'published' AND a.deleted_at IS NULL
      AND (? = '' OR ac.slug = ?) AND (? = '' OR lower(a.title) LIKE ? OR lower(a.excerpt) LIKE ?)
  `).get(activeCategory, activeCategory, searchQ, `%${searchQ.toLowerCase()}%`, `%${searchQ.toLowerCase()}%`) as any).n;
  const totalPages = Math.max(1, Math.ceil(total / PER_PAGE));
  const articles = db.prepare(`
    SELECT a.*, ac.name as category_name, ac.slug as category_slug,
           u.first_name || ' ' || u.last_name as author_name
    FROM articles a
    LEFT JOIN article_categories ac ON a.category_id = ac.id
    LEFT JOIN users u ON a.author_id = u.id
    WHERE a.status = 'published' AND a.deleted_at IS NULL
      AND (? = '' OR ac.slug = ?)
      AND (? = '' OR lower(a.title) LIKE ? OR lower(a.excerpt) LIKE ?)
    ORDER BY ${sort === 'oldest' ? 'a.published_at ASC' : 'a.published_at DESC'}
    LIMIT ? OFFSET ?
  `).all(activeCategory, activeCategory, searchQ, `%${searchQ.toLowerCase()}%`, `%${searchQ.toLowerCase()}%`, PER_PAGE, (page - 1) * PER_PAGE) as any[];

  return (
    <div className="container-page py-8 sm:py-10">
      <Breadcrumbs items={[{ label: 'Journal' }]} />
      <header className="mb-8 max-w-2xl border-b border-line pb-8">
        <span className="section-eyebrow">The Journal</span>
        <h1 className="shop-h1">Guides &amp; notes</h1>
        <p className="section-subtitle">Buying guides and considered notes to help you choose well.</p>
      </header>

      {!activeCategory && !searchQ && page === 1 && <BuyingGuideLinks showJournalLink={false} />}

      {nonEmpty.length > 0 && (
        <div className="mb-9 flex flex-wrap gap-2">
          <Link href="/journal" className="chip" data-active={activeCategory === ''}>All topics</Link>
          {nonEmpty.map((c: any) => (
            <Link key={c.id} href={`/journal?category=${c.slug}`} className="chip" data-active={activeCategory === c.slug}>
              {c.name} <span className="opacity-70">({c.article_count})</span>
            </Link>
          ))}
        </div>
      )}
      <form method="get" className="mb-6 flex max-w-md gap-2">
        {activeCategory && <input type="hidden" name="category" value={activeCategory} />}
        <input name="q" defaultValue={searchQ} placeholder="Search guides…" aria-label="Search guides" className="flex-1 rounded-full border border-line px-4 py-2 text-sm" />
        <select name="sort" defaultValue={sort} aria-label="Sort guides" className="rounded-full border border-line px-3 py-2 text-sm">
          <option value="newest">Newest</option>
          <option value="oldest">Oldest</option>
        </select>
        <button type="submit" className="btn btn-outline">Search</button>
      </form>

      {articles.length === 0 ? (
        <div className="rounded-[28px] border border-line bg-paper px-6 py-20 text-center">
          <p className="font-display text-xl text-accent">No guides here yet</p>
          <p className="mt-2 text-sm text-ink-muted">
            {activeCategory ? 'Nothing published in this topic so far — try another topic.' : 'Check back soon for the first guides.'}
          </p>
          {activeCategory && <Link href="/journal" className="btn btn-outline mt-6">All topics</Link>}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
          {articles.map((a: any, i: number) => (
            <Link
              key={a.id}
              href={`/journal/${a.slug}`}
              className="group block"
              data-reveal
              style={{ '--reveal-delay': `${Math.min(i, 7) * 55}ms` } as CSSProperties}
            >
              <div className="media-zoom aspect-[16/10] overflow-hidden rounded-[18px] bg-ivory">
                {a.featured_image ? (
                  <Image unoptimized={isLinkedSupplierImage(a.featured_image)} referrerPolicy="no-referrer" src={a.featured_image} alt={a.title} width={800} height={500} sizes="(max-width: 768px) 100vw, 33vw" className="h-full w-full object-cover" loading="lazy" />
                ) : (
                  <EditorialCover label={a.category_name || 'The Journal'} index={i + 1} />
                )}
              </div>
              <div className="mt-4 flex items-center gap-2">
                {a.category_name && (
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-warm">{a.category_name}</p>
                )}
                {a.reading_time > 0 && <p className="text-[10.5px] text-ink-muted/70">· {a.reading_time} min read</p>}
              </div>
              {/* UNIT V1: card titles pass the SAME title gate as the detail
                  pages — one decision for every emitted title. */}
              <h2 className="mt-2 line-clamp-2 font-display text-[21px] leading-snug tracking-[-0.01em] text-ink transition-colors group-hover:text-accent">
                {stripTitleClaims(a.title || '', {
                  judgmentBasis: hasArticleTestBasis(a),
                  testBasis: hasArticleTestBasis(a),
                  comparativeBasis: hasComparativeBasis(a.test_method),
                  editorialRefresh: yearTitleIsRefreshed(a.title || '', a.updated_at),
                }).title}
              </h2>
              {a.subtitle && <p className="mt-2 line-clamp-2 text-[13px] leading-relaxed text-ink-muted">{a.subtitle}</p>}
              <div className="mt-3 flex items-center gap-3 text-[11px] text-ink-muted/70">
                {a.author_name && <span>{a.author_name}</span>}
                <span className="link-arrow text-[11px] text-ink-muted group-hover:text-accent">Read <span aria-hidden="true">→</span></span>
              </div>
            </Link>
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <nav aria-label="Journal pagination" className="mt-10 flex items-center justify-center gap-2">
          {page > 1 && (
            <Link className="btn btn-outline" href={`/journal?${new URLSearchParams({ ...(activeCategory ? { category: activeCategory } : {}), ...(searchQ ? { q: searchQ } : {}), ...(sort !== 'newest' ? { sort } : {}), page: String(page - 1) })}`}>
              ← Newer
            </Link>
          )}
          <span className="text-sm text-ink-muted">Page {page} of {totalPages}</span>
          {page < totalPages && (
            <Link className="btn btn-outline" href={`/journal?${new URLSearchParams({ ...(activeCategory ? { category: activeCategory } : {}), ...(searchQ ? { q: searchQ } : {}), ...(sort !== 'newest' ? { sort } : {}), page: String(page + 1) })}`}>
              Older →
            </Link>
          )}
        </nav>
      )}

      <div className="mt-16 border-t border-line pt-4">
        <NewsletterBox source="journal" compact />
      </div>
    </div>
  );
}
