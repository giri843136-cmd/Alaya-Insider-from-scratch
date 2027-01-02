import type { Metadata } from 'next';
import { NextRequest } from 'next/server';
import { headers } from 'next/headers';
import { canonicalMeta, ogMeta } from '@/lib/seo';
import { SITE_URL } from '@/lib/structured-data';
import { normalizeSearchInput } from '@/lib/search-input';
import { isSearchResponse } from '@/lib/search-response';
import { GET as getSearchResults } from '@/app/api/search/route';
import { getNavDepartments } from '@/lib/category-promotion';
import { SearchShell } from './SearchClient';

// TASK 7 (2026-09-23): /search self-canonicalizes.
export const metadata: Metadata = {
  title: 'Search — Alaya Insider',
  description: 'Search the Alaya Insider catalogue, brands and guides.',
  ...canonicalMeta('/search'),
  ...ogMeta({ path: '/search', title: 'Search — Alaya Insider', allowSiteDefault: true }),
  // A results page is a query echo: infinite URLs, thin content, nothing a
  // crawler should keep. follow stays on so the products it links are still
  // discovered from here. (Owner question, 2026-12-01: "is every page sane?")
  robots: { index: false, follow: true },
};

// Geo-aware rendering and URL-driven search require per-request evaluation.
export const dynamic = 'force-dynamic';

type SearchParams = Promise<{
  q?: string | string[];
  dept?: string | string[];
}>;

function first(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] || '' : value || '';
}

export default async function SearchPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const query = normalizeSearchInput(first(params.q)).query;
  const dept = first(params.dept).trim();
  const initialAttempted = query.length >= 2;

  let initialResults: unknown = null;
  let initialError = false;

  if (initialAttempted) {
    try {
      // Call the same server handler used by browser refinements. This avoids
      // a network hop back into the site and keeps the API's validation,
      // fuzzy matching, privacy logging, rate limiting and geo-price logic
      // exactly the same for direct URLs and client-side navigation.
      const incomingHeaders = new Headers(await headers());
      const url = new URL('/api/search', SITE_URL);
      url.searchParams.set('q', query);
      if (dept) url.searchParams.set('dept', dept);
      const response = await getSearchResults(new NextRequest(url, { headers: incomingHeaders }));
      if (!response.ok) {
        initialError = true;
      } else {
        const payload: unknown = await response.json();
        if (isSearchResponse(payload)) initialResults = payload;
        else initialError = true;
      }
    } catch {
      initialError = true;
    }
  }

  // A search that finds nothing offers departments that hold products now.
  const found = initialResults as { products?: unknown[] } | null;
  const departments = found && !found.products?.length
    ? getNavDepartments().filter((d) => d.is_live).map(({ slug, name }) => ({ slug, name }))
    : [];

  return (
    <SearchShell
      departments={departments}
      initialResults={initialResults}
      initialQuery={query}
      initialDept={dept}
      initialAttempted={initialAttempted}
      initialError={initialError}
    />
  );
}
