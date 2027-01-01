import './editorial.css';
import Link from 'next/link';
import AdRailShell from '@/components/public/AdRailShell';
import {getAdConfiguration} from '@/lib/adsense-server';
import {headers} from 'next/headers';
import Header from '@/components/public/Header';
import Footer from '@/components/public/Footer';
import RevealObserver from '@/components/motion/RevealObserver';
import {detectedCountry} from '@/lib/global-market-scope';
import {resolveVisitorStore} from '@/lib/geo';
import { getLiveCategoryIndex,getNavDepartments } from '@/lib/category-promotion';
import { getChrome } from '@/lib/chrome';

// UNIT L (owner ruling, 2026-09-26): the header and footer read the ONE
// department list, evaluated PER REQUEST so the auto-reveal contract holds —
// the moment an empty category receives its first published product it appears
// here with no rebuild and no flag. This makes every public page dynamic;
// with the hcdn edge forcing no-store on all responses (TASK 11 verdict)
// nothing was edge-cacheable before this change either.
export const dynamic = 'force-dynamic';

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  // UNIT W (owner ruling, 2026-09-28): nav links come from the DB — all
  // parentless categories, not just promotable ones. The promotable predicate
  // still controls ordering/badging, never visibility.
  // JOB B (owner, 2026-11-20): the owner's `show_in_nav` switch filters here;
  // the chrome links, footer columns and announcement come from the same
  // per-request read, with the shipped defaults as the fallback.
  const navDepartments = getNavDepartments(getLiveCategoryIndex(detectedCountry(resolveVisitorStore(await headers()))));
  const chrome = getChrome();

  const ads=getAdConfiguration();
  const nonce=(await headers()).get('x-nonce')||undefined;
  return (
    <AdRailShell config={ads} nonce={nonce}>
        <div className="storefront">
        {/* One observer for the whole page: marks `[data-reveal]` elements visible
            as they enter the viewport. Renders nothing; no box, no layout. */}
        <RevealObserver />
        <a href="#main" className="skip-link">Skip to content</a>
        <div className="store-disclosure">Reader-supported. We may earn a commission when you buy through our links, at no extra cost to you. <Link href="/affiliate-disclosure">Learn more</Link></div>
        <Header navDepartments={navDepartments} railLinks={chrome.headerRail} />
        <main id="main" className="min-h-[60vh]">{children}</main>
        <Footer navDepartments={navDepartments} chrome={chrome} />
      </div>
    </AdRailShell>
  );
}
