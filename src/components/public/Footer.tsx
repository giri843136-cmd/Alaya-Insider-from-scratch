import Link from 'next/link';
import { menuDefault, visibleLinks, DISCOVER_DEFAULT_LIMIT, type ChromeData } from '@/lib/chrome-defaults';

// UNIT L (owner ruling, 2026-09-26): footer category links are PROMOTED by
// the ONE shared predicate (a live published product, direct or via
// children), supplied per request by the public layout. UNIT W (2026-09-28):
// the LINKS come from the DB (featured ∩ promotable, labels = the owner's
// own category names) — the hard-coded legacy slugs are demoted children
// under the 15-main taxonomy and would render an empty nav.
//
// 2026 storefront refresh: same links, new composition — an ink ground, an
// editorial brand block and a single compliance floor at the base. The
// Amazon Associate sentence keeps its pinned classes (text-[14px] font-medium
// text-white) — disclosure-compliance.test.ts owns that contract.
export default function Footer({
  navDepartments = [] as Array<{ slug: string; name: string; is_live: boolean }>,
  chrome,
}: {
  navDepartments?: Array<{ slug: string; name: string; is_live: boolean }>;
  chrome?: ChromeData;
}) {
  // JOB B (owner, 2026-11-20): column titles, links and order come from the
  // `menus` table; a missing row falls back to the exact chrome that shipped
  // before the admin owned it.
  const shop = chrome?.footerShop ?? menuDefault('footer_shop');
  const discover = chrome?.footerDiscover ?? menuDefault('footer_discover');
  const company = chrome?.footerCompany ?? menuDefault('footer_company');
  const legal = chrome?.footerLegal ?? menuDefault('footer_legal');

  // JOB A: the Discover column is bounded — every department is reachable
  // through "All departments", but 15 rows in a mobile column is a wall.
  const discoverLimit = discover.meta.limit ?? DISCOVER_DEFAULT_LIMIT;
  const discoverDepartments = navDepartments.slice(0, discoverLimit).map((c) => ({
    href: `/category/${c.slug}`,
    label: c.name,
  }));

  const columns = [
    { title: shop.title, links: visibleLinks(shop.items) },
    {
      title: discover.title,
      links: [
        ...visibleLinks(discover.items),
        ...discoverDepartments,
        { href: '/categories', label: 'All departments' },
      ],
    },
    { title: company.title, links: visibleLinks(company.items) },
    { title: legal.title, links: visibleLinks(legal.items) },
  ];

  return (
    <footer className="on-dark mt-24 bg-ink text-white/60">
      <div className="container-page py-16 sm:py-20">
        <div className="grid grid-cols-2 gap-x-8 gap-y-12 md:grid-cols-6">
          {/* Brand */}
          <div className="col-span-2 pr-2 md:col-span-2">
            <Link href="/" aria-label="Alaya Insider — home" className="inline-flex items-center gap-3">
              <span aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/5 font-display text-lg text-white">A</span>
              <span className="flex flex-col leading-none">
                <span className="font-display text-[24px] tracking-[-0.02em] text-white">Alaya</span>
                <span className="mt-1.5 text-[8px] font-semibold uppercase tracking-[0.38em] text-white/45">Insider</span>
              </span>
            </Link>
            <p className="mt-5 max-w-[27ch] text-[13px] leading-relaxed text-white/55">
              Curated products worth discovering. Honest recommendations for everyday life.
            </p>
            <div className="mt-6 flex items-center gap-2">
              {[
                {
                  href: 'https://instagram.com/alayainsider',
                  label: 'Instagram',
                  path: 'M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z',
                },
                {
                  href: 'https://pinterest.com/alayainsider',
                  label: 'Pinterest',
                  path: 'M12.017 0C5.396 0 .029 5.367.029 11.987c0 5.079 3.158 9.417 7.618 11.162-.105-.949-.199-2.403.041-3.439.219-.937 1.406-5.957 1.406-5.957s-.359-.72-.359-1.781c0-1.668.967-2.914 2.171-2.914 1.023 0 1.518.769 1.518 1.69 0 1.029-.655 2.568-.994 3.995-.283 1.194.599 2.169 1.777 2.169 2.133 0 3.772-2.249 3.772-5.495 0-2.873-2.064-4.882-5.012-4.882-3.414 0-5.418 2.561-5.418 5.207 0 1.031.397 2.138.893 2.738a.36.36 0 01.083.345l-.333 1.36c-.053.22-.174.267-.402.161-1.499-.698-2.436-2.889-2.436-4.649 0-3.785 2.75-7.262 7.929-7.262 4.163 0 7.398 2.967 7.398 6.931 0 4.136-2.607 7.464-6.227 7.464-1.216 0-2.359-.631-2.75-1.378l-.748 2.853c-.271 1.043-1.002 2.35-1.492 3.146C9.57 23.812 10.763 24 12.017 24c6.624 0 11.99-5.367 11.99-11.988C24.007 5.367 18.641 0 12.017 0z',
                },
                {
                  href: 'https://twitter.com/alayainsider',
                  label: 'X',
                  path: 'M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z',
                },
              ].map((social) => (
                <a
                  key={social.href}
                  href={social.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={social.label}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 text-white/45 transition hover:border-white/25 hover:bg-white/5 hover:text-white"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={social.path} /></svg>
                </a>
              ))}
            </div>
          </div>

          {columns.map((col) => (
            <div key={col.title}>
              <h4 className="mb-4 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/45">{col.title}</h4>
              <ul className="space-y-2.5">
                {col.links.map((l) => (
                  <li key={l.href}>
                    <Link href={l.href} className="text-[12.5px] text-white/60 transition-colors hover:text-white">{l.label}</Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-14 flex flex-col gap-6 border-t border-white/10 pt-8">
          <div className="flex flex-col gap-4 text-[11px] text-white/50 sm:flex-row sm:items-center sm:justify-between">
            <p>© {new Date().getFullYear()} Alaya Insider. All rights reserved.</p>
            <div className="flex items-center gap-5">
              <p>We may earn commissions from affiliate links. <Link href="/affiliate-disclosure" className="underline underline-offset-2 transition hover:text-white/60">Learn more</Link></p>
              <a href="#top" className="hidden items-center gap-1.5 transition hover:text-white/70 sm:inline-flex">
                Back to top
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
              </a>
            </div>
          </div>
          {/* TASK 27: compliance floor — the Associate sentence must be
              readable wherever it renders. On the accent footer (#2d2b3d)
              white is ~13.8:1; text-white/25 was ~1.4:1 and is BANNED for
              this sentence (asserted in disclosure-compliance.test.ts). */}
          <p className="text-[14px] font-medium text-white">As an Amazon Associate I earn from qualifying purchases.</p>

          {/* The house mark — one oversized line, cropped by the page edge. */}
          <div aria-hidden="true" className="pointer-events-none select-none overflow-hidden pt-10">
            <span className="-mb-[0.16em] block font-display text-[clamp(2.75rem,14vw,12rem)] leading-[0.8] tracking-[-0.045em] text-white/[0.07]">
              Alaya Insider
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
