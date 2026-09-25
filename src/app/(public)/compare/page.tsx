import { ensureDbReady } from '@/lib/init';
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
    <div className="max-w-narrow mx-auto px-4 sm:px-6 py-8">
      <Breadcrumbs items={[{ label: 'Comparisons' }]} />
      <h1 className="text-3xl font-semibold text-accent mb-3">Comparisons</h1>
      <p className="text-gray-500 mb-8">
        Side-by-side looks at the products worth weighing against each other.
      </p>

      {comparisons.length === 0 ? (
        <p className="text-gray-400">No comparisons published yet.</p>
      ) : (
        <ul className="space-y-4">
          {comparisons.map((c) => (
            <li key={c.slug} className="bg-white border border-gray-100 rounded-lg p-5 hover:border-gray-200 transition-colors">
              <Link href={`/compare/${c.slug}`} className="text-lg font-medium text-accent hover:text-accent-light">
                {c.title}
              </Link>
              {c.description ? (
                <p className="text-sm text-gray-500 mt-1">{c.description}</p>
              ) : null}
              <span className="block text-xs text-gray-400 mt-2">Read the comparison →</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
