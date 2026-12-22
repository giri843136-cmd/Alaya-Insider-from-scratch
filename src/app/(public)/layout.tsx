import './editorial.css';
import Link from 'next/link';
import AdRail from '@/components/public/AdRail';
import Header from '@/components/public/Header';
import Footer from '@/components/public/Footer';
import RevealObserver from '@/components/motion/RevealObserver';
import { getNavDepartments } from '@/lib/category-promotion';
import { getChrome } from '@/lib/chrome';
import { ADSENSE_CLIENT, RAIL_LEFT_SLOT, RAIL_PREVIEW, RAIL_RIGHT_SLOT, RAILS_ENABLED } from '@/lib/adsense';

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
  const navDepartments = getNavDepartments();
  const chrome = getChrome();

  // GUTTER ADS (owner, 2026-12-02): ads only in the left and right margins.
  // The shell only narrows when there is something to show there — with no
  // slot ids and no preview flag this renders exactly the markup it did before
  // (see src/lib/adsense.ts).
  return (
    <div id="top" className={RAILS_ENABLED ? 'ad-shell ad-shell--rails' : undefined}>
      {RAILS_ENABLED && (
        <AdRail side="left" client={ADSENSE_CLIENT} slot={RAIL_LEFT_SLOT} preview={RAIL_PREVIEW} />
      )}
      <div className="ad-main">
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
      </div>
      {RAILS_ENABLED && (
        <AdRail side="right" client={ADSENSE_CLIENT} slot={RAIL_RIGHT_SLOT} preview={RAIL_PREVIEW} />
      )}
      {/* APPROVAL BUILD ONLY (NEXT_PUBLIC_ADS_RAIL_PREVIEW=1). Two things the
          owner needs to judge this layout in a hosted preview pane, which is
          usually narrower than his own screen:
            1. the same shell from 900px, so the rails are visible at all;
            2. a one-line ribbon stating that the real breakpoint is 1440px.
          Neither exists in a production build: RAIL_PREVIEW is false there and
          this whole block is compiled out of the render. */}
      {RAIL_PREVIEW && (
        <>
          <style
            dangerouslySetInnerHTML={{
              __html: `@media (min-width: 900px){
                .ad-shell--rails{grid-template-columns:172px minmax(0,1200px) 172px;column-gap:24px;justify-content:center;align-items:start}
                .ad-shell--rails .ad-rail{display:block}
                .ad-shell--rails .ad-rail__sticky{position:sticky;top:calc(var(--header-h) + 20px)}
                .ad-shell--rails .ad-rail__placeholder,.ad-shell--rails .ad-rail__unit{display:block;width:160px;height:600px;margin-inline:auto}
              }`,
            }}
          />
          <div className="ad-preview-ribbon" role="note">
            Ad layout preview · live site shows the rails from 1440px wide — forced from 900px here so you can see them
          </div>
        </>
      )}
    </div>
  );
}
