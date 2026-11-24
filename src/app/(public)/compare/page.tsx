import { ensureDbReady } from '@/lib/init';
import type { CSSProperties } from 'react';
import getDb from '@/lib/db';
import Breadcrumbs from '@/components/public/Breadcrumbs';
import Link from 'next/link';
import { canonicalMeta, ogMeta } from '@/lib/seo';
import type { Metadata } from 'next';

// Always-current listing: the [slug] page is force-dynamic for geo reasons;
// the index stays dynamic so newly published comparisons appear on the next
// request without waiting for an ISR window.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Comparisons — Alaya Insider',
  description: 'Every side-by-side product comparison published on Alaya Insider.',
  ...canonicalMeta('/compare'),
  ...ogMeta({ path: '/compare', title: 'Comparisons — Alaya Insider', description: 'Every side-by-side product comparison published on Alaya Insider.', allowSiteDefault: true }),
};

export default function CompareIndexPage() {
  ensureDbReady();
  // Explicit column list (allow-list habit): only public-safe fields are read.
  const comparisons = getDb()
    .prepare(
      `SELECT title, slug, description FROM comparisons WHERE status = 'published' ORDER BY created_at DESC`,
    )
    .all() as { title: string; slug: string; description: string }[];

  return (
    <div className="container-page py-6 sm:py-10">
      <Breadcrumbs items={[{ label: 'Comparisons' }]} />

      <header className="mb-8 max-w-2xl border-b border-line pb-6">
        <h1 className="shop-h1">Comparisons</h1>
        <p className="section-subtitle">Side-by-side looks at the products worth weighing against each other.</p>
      </header>

      {comparisons.length === 0 ? (
        <p className="text-ink-muted">No comparisons published yet.</p>
      ) : (
        /* Same white card grammar as the catalogue: the index had been left on
           the pre-redesign skin (grey hairlines, purple links) while every
           surface around it moved. */
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {comparisons.map((c, cmpIndex) => (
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
