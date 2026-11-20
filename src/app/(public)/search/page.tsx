import { Suspense } from 'react';
import type { Metadata } from 'next';
import { getNavDepartments } from '@/lib/category-promotion';
import { canonicalMeta, ogMeta } from '@/lib/seo';
import { SearchShell } from './SearchClient';

// TASK 7 (2026-09-23): /search self-canonicalizes.
export const metadata: Metadata = {
  title: 'Search — Alaya Insider',
  description: 'Search the Alaya Insider catalogue, brands and guides.',
  ...canonicalMeta('/search'),
  ...ogMeta({ path: '/search', title: 'Search — Alaya Insider', allowSiteDefault: true }),
};

// JOB A (owner, 2026-11-20): the scope lists EVERY published department,
// resolved from the same DB read the header and footer use, so the three
// surfaces cannot drift apart.
export const dynamic = 'force-dynamic';

export default function SearchPage() {
  const departments = getNavDepartments();
  return (
    <Suspense fallback={<div className="container-page py-10"><div className="skeleton h-40 w-full rounded-[18px]" /></div>}>
      <SearchShell departments={departments} />
    </Suspense>
  );
}
