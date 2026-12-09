import { countLiveComparisonProducts } from '@/lib/comparison-liveness';
import { ensureDbReady } from '@/lib/init';
import type { CSSProperties } from 'react';
import getDb from '@/lib/db';
import Breadcrumbs from '@/components/public/Breadcrumbs';
import CompareBoard from '@/components/public/CompareBoard';
import Link from 'next/link';
import { canonicalMeta, ogMeta } from '@/lib/seo';
import type { Metadata } from 'next';

// Always-current listing: the [slug] page is force-dynamic for geo reasons;
// the index stays dynamic so newly published comparisons appear on the next
// request without waiting for an ISR window.
export const dynamic = 'force-dynamic';

/**
 * TWO PAGES LIVE AT /compare (owner question, 2026-12-01):
 *
 *   /compare                 — the published comparisons. Real content, index it.
 *   /compare?slugs=a,b,c…    — the shopper's own board. A query echo with a
 *                              combinatorial URL space; nothing to index. It
 *                              stays reachable, followable and shareable — the
 *                              robots tag is the only thing that changes.
 */
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  // Next requires the props argument. The guard tests call this through the
  // helper in og-meta.guard.test.ts, which supplies an empty searchParams.
  const sp = (await searchParams) || {};
  const board = typeof sp.slugs === 'string' ? sp.slugs.trim() : Array.isArray(sp.slugs) ? sp.slugs.join(',') : '';
  return {
    title: 'Compare products — Alaya Insider',
    description: 'Compare any products side by side, or read the comparisons we have already published.',
    ...(board ? { robots: { index: false, follow: true } } : {}),
    ...canonicalMeta('/compare'),
    ...ogMeta({ path: '/compare', title: 'Comparisons — Alaya Insider', description: 'Every side-by-side product comparison published on Alaya Insider.', allowSiteDefault: true }),
  };
}

export default function CompareIndexPage() {
  ensureDbReady();
  // Explicit column list (allow-list habit): only public-safe fields are read.
  const db = getDb();
  const comparisons = db
    .prepare(
      `SELECT title, slug, description, product_ids FROM comparisons WHERE status = 'published' ORDER BY created_at DESC`,
    )
    .all() as { title: string; slug: string; description: string; product_ids: string }[];
  const live = db.prepare("SELECT 1 FROM products WHERE id = ? AND status = 'published' AND deleted_at IS NULL");
  const availableComparisons = comparisons.filter(c => countLiveComparisonProducts(c.product_ids, id => Boolean(live.get(id))) >= 2);

  return (
    <div className="container-page py-6 sm:py-10">
      <Breadcrumbs items={[{ label: 'Comparisons' }]} />

      <header className="mb-8 max-w-2xl border-b border-line pb-6">
        <h1 className="shop-h1">Compare</h1>
        <p className="section-subtitle">
          Put any products side by side yourself — or read the comparisons we have already published.
        </p>
      </header>

      {/* Owner, 2026-11-30: "comparison that should be completely user choice."
          The board is the shopper's own tray; the published comparisons below are
          the editorial ones and keep their own pages. */}
      <CompareBoard />

      <div className="mb-5 border-b border-line pb-4">
        <h2 className="font-display text-[clamp(1.35rem,2.2vw,1.9rem)] leading-tight tracking-[-0.02em] text-ink">
          Published comparisons
        </h2>
        <p className="mt-1.5 text-[13px] leading-relaxed text-ink-muted">
          The ones written up, with the reasoning behind each pick.
        </p>
      </div>

      {availableComparisons.length === 0 ? (
        <p className="text-ink-muted">No comparisons published yet.</p>
      ) : (
        /* Same white card grammar as the catalogue: the index had been left on
           the pre-redesign skin (grey hairlines, purple links) while every
           surface around it moved. */
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {availableComparisons.map((c, cmpIndex) => (
            <li
              key={c.slug}
              className="shop-card group flex flex-col !p-5"
              data-reveal
              style={{ '--reveal-delay': `${Math.min(cmpIndex, 5) * 60}ms` } as CSSProperties}
            >
              <Link href={`/compare/${c.slug}`} className="text-[13.5px] font-semibold leading-snug text-[#0f1111] group-hover:underline">
                {c.title}
              </Link>
              {c.description ? (
                <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-muted">{c.description}</p>
              ) : null}
              <span className="mt-auto flex items-center gap-1 pt-4 text-[11.5px] font-semibold text-[#0f1111]">
                Read the comparison <span aria-hidden="true">›</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
