import Header from '@/components/public/Header';
import Footer from '@/components/public/Footer';
import { getPromotableCategorySlugs } from '@/lib/category-promotion';

// UNIT L (owner ruling, 2026-09-26): the header and footer read the ONE
// promotable-category predicate, evaluated PER REQUEST so the auto-reveal
// contract holds — the moment an empty category receives its first published
// product it appears here with no rebuild and no flag. This makes every
// public page dynamic; with the hcdn edge forcing no-store on all responses
// (TASK 11 verdict) nothing was edge-cacheable before this change either.
export const dynamic = 'force-dynamic';

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const promotedSlugs = [...getPromotableCategorySlugs()];
  return (
    <>
      <Header promotedSlugs={promotedSlugs} />
      <main className="min-h-[60vh]">{children}</main>
      <Footer promotedSlugs={promotedSlugs} />
    </>
  );
}
