import type { Metadata } from 'next';
import { canonicalMeta, ogMeta } from '@/lib/seo';

/**
 * TASK 7 (2026-09-23): metadata carrier for /search. The page is a client
 * component (search state), so its metadata lives in this server layout.
 */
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

export default function SearchLayout({ children }: { children: React.ReactNode }) {
  return children;
}
