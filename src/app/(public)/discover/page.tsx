import type { Metadata } from 'next';
import { canonicalMeta, ogMeta } from '@/lib/seo';
import DiscoverClient from './DiscoverClient';

export const metadata: Metadata = {
  title: 'Find a product from a photo — Alaya Insider',
  description:
    'Upload a photo or describe what you are looking for, and we will find the closest matches in the Alaya Insider catalogue.',
  ...canonicalMeta('/discover'),
  ...ogMeta({ path: '/discover', title: 'Find a product from a photo — Alaya Insider', allowSiteDefault: true }),
  // A utility surface with no unique copy of its own: not worth a crawler's
  // budget, but the products it links to are, so follow stays on.
  robots: { index: false, follow: true },
};

// Results are per-visitor and must never be cached or prerendered.
export const dynamic = 'force-dynamic';

export default function DiscoverPage() {
  return (
    <main className="mx-auto max-w-[1180px] px-4 py-14 md:px-8 md:py-20">
      <header className="mx-auto mb-10 max-w-2xl text-center">
        <p className="section-eyebrow mb-3">Discovery</p>
        <h1 className="font-serif text-[34px] leading-[1.1] tracking-tight text-[#1f2b33] md:text-[46px]">
          Find it from a photo
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-[14.5px] leading-relaxed text-[#1f2b33]/70">
          Show us a picture of something you like — or describe it in plain words — and we will
          find the closest products in our catalogue. Every result is a real, published product
          with its own retailer link.
        </p>
      </header>
      <DiscoverClient />
    </main>
  );
}
