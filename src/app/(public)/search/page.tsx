import type { Metadata } from 'next';
import { canonicalMeta, ogMeta } from '@/lib/seo';
import { SearchShell } from './SearchClient';

// TASK 7 (2026-09-23): /search self-canonicalizes.
export const metadata: Metadata = {
  title: 'Search — Alaya Insider',
  description: 'Search the Alaya Insider catalogue, brands and guides.',
  ...canonicalMeta('/search'),
  ...ogMeta({ path: '/search', title: 'Search — Alaya Insider', allowSiteDefault: true }),
};

// OWNER RULING (2026-11-26): one search box, and it lives in the header. This
// page is a results view fed by the URL the header bar submits, so it no longer
// renders a department scope of its own — that select belongs to the header,
// which already resolves every department from getNavDepartments().
export const dynamic = 'force-dynamic';

export default function SearchPage() {
  return <SearchShell />;
}
