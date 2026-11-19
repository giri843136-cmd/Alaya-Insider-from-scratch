import { headers } from 'next/headers';
import Header from '@/components/public/Header';
import Footer from '@/components/public/Footer';
import { getPromotedNavCategories } from '@/lib/category-promotion';
import { resolveVisitorStore } from '@/lib/geo';

// UNIT L (owner ruling, 2026-09-26): the header and footer read the ONE
// promotable-category predicate, evaluated PER REQUEST so the auto-reveal
// contract holds — the moment an empty category receives its first published
// product it appears here with no rebuild and no flag. This makes every
// public page dynamic; with the hcdn edge forcing no-store on all responses
// (TASK 11 verdict) nothing was edge-cacheable before this change either.
export const dynamic = 'force-dynamic';

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  // UNIT W (owner ruling, 2026-09-28): nav links come from the DB (featured ∩
  // promotable), not hard-coded legacy slugs — after the 15-main
  // reconciliation the old hard-coded slugs are demoted children and would
  // render an empty nav.
  const navCategories = getPromotedNavCategories();
  // The commerce bar states where the visitor's affiliate links open — the
  // honest analogue of a retailer's "Deliver to" block. Same per-request
  // resolver the price/CTA layer already uses, so the label and the links can
  // never disagree.
  const visitor = resolveVisitorStore(await headers());
  const storeLabel = visitor.store === 'us' ? 'the United States' : 'India';
  return (
    <div id="top">
      <a href="#main" className="skip-link">Skip to content</a>
      <Header navCategories={navCategories} storeLabel={storeLabel} />
      <main id="main" className="min-h-[60vh]">{children}</main>
      <Footer navCategories={navCategories} />
    </div>
  );
}
