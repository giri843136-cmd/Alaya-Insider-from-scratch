import { Suspense } from 'react';
import type { Metadata } from 'next';
import { getNavDepartments } from '@/lib/category-promotion';
import { canonicalMeta, ogMeta } from '@/lib/seo';
import SearchClient from './SearchClient';

// TASK 7 (2026-09-23): /search self-canonicalizes. It lived in search/layout
// while the page was a client component; the page is now a server component
// (JOB A, 2026-11-20 — it resolves the department scope from the DB), so the
// metadata moved here and the copy in the layout stays identical.
export const metadata: Metadata = {
  title: 'Search — Alaya Insider',
  description: 'Search the Alaya Insider catalogue, brands and guides.',
  ...canonicalMeta('/search'),
  ...ogMeta({
    path: '/search',
    title: 'Search — Alaya Insider',
    description: 'Search the Alaya Insider catalogue, brands and guides.',
    allowSiteDefault: true,
  }),
};

// JOB A (owner, 2026-11-20): the search scope lists EVERY published
// department. It is resolved here from the same DB read the header and
// footer use (getNavDepartments) and handed to the client component, so the
// three surfaces cannot drift apart.
export const dynamic = 'force-dynamic';

export default function SearchPage() {
  const departments = getNavDepartments();
  return (
    <Suspense fallback={<div className="container-page py-10"><div className="skeleton h-40 w-full rounded-[18px]" /></div>}>
      <SearchClient departments={departments} />
    </Suspense>
  );
}
