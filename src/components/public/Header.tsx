'use client';

import Link from 'next/link';
import { useState, useEffect, useRef } from 'react';
import SavedBadge from './SavedBadge';
import CompareBadge from './CompareBadge';
import { HEADER_RAIL_SEED, visibleLinks, type ChromeLink } from '@/lib/chrome-defaults';
import SearchSuggest from './SearchSuggest';

// UNIT L (owner ruling, 2026-09-26): category links in the nav are PROMOTED
// by the ONE shared predicate — a category appears here only while it holds
// at least one live published product (direct or via children). UNIT W
// (2026-09-28): the LINKS themselves come from the DB (featured ∩
// promotable, labels = the owner's own category names).
//
// 2026-11-19 COMMERCE CHROME (owner: "front design in same this screenshot …
// each major and minor detail same as amazon.com"): the two-tier storefront
// bar a mass-market retailer runs —
//   row 1 (orange): menu · wordmark · where you are shopping from · search
//                   scoped by department · saved · compare · saved count
//   row 2 (dark)  : "All" + the promoted departments + the store's other
//                   real destinations, scrolling sideways when they overflow
//   panel         : the full department list, unchanged in content
// 2026-11-20: the rail's fixed links and the department list both arrive from
// the layout — chrome from the `menus` table (admin-owned, seeded with the
// exact chrome that shipped), departments from getNavDepartments() (all of
// them, not only the promoted ones). The wording is still the site's own.
export default function Header({
  navDepartments = [] as Array<{ slug: string; name: string; is_live?: boolean }>,
  railLinks = HEADER_RAIL_SEED,
}: {
  navDepartments?: Array<{ slug: string; name: string; is_live?: boolean }>;
  railLinks?: ChromeLink[];
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // OWNER RULING (2026-11-26): exactly ONE search box on the site, and it is the
  // header bar below. There is no second field to open — not on /search, not in a
  // palette — so the keyboard shortcut moves focus into the bar instead.
  // Two renderings of the bar exist (the desktop row and the mobile row); only
  // one of them is ever displayed, so focus the visible one.
  const focusHeaderSearch = () => {
    for (const id of ['hdr-q', 'mob-q']) {
      const el = document.getElementById(id) as HTMLInputElement | null;
      if (el && el.offsetParent !== null) {
        el.focus({ preventScroll: true });
        el.scrollIntoView({ block: 'nearest' });
        return true;
      }
    }
    return false;
  };
  const rail = useRef<HTMLDivElement>(null);
  function moveRail(direction: number) {
    const row = rail.current;
    if (!row) return;
    const end = row.scrollWidth - row.clientWidth;
    const atEdge = direction > 0 ? row.scrollLeft >= end - 1 : row.scrollLeft < 1;
    row.scrollTo({
      left: atEdge ? (direction > 0 ? 0 : end) : row.scrollLeft + direction * row.clientWidth * 0.7,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }

  const [scrolled, setScrolled] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Compact-on-scroll.
  useEffect(() => {
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        setScrolled(window.scrollY > 12);
        frame = 0;
      });
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  // Body scroll lock for the mobile drawer.
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setMobileOpen(false); };
    window.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; window.removeEventListener('keydown', onKey); };
  }, [mobileOpen]);

  // ⌘K / Ctrl+K puts the cursor in the header search bar from anywhere. It is a
  // shortcut into the one box, not a second search surface.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        focusHeaderSearch();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);


  // Escape or a click outside closes the department panel.
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (target && !target.closest('#department-panel') && !target.closest('#department-trigger')) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointer);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointer);
    };
  }, [menuOpen]);

  const openMenu = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setMenuOpen(true);
  };
  const scheduleClose = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setMenuOpen(false), 140);
  };

  /** The scoped search field — one markup path, rendered in both rows. */
  const searchField = (idPrefix: string) => (
    <form
      action="/search"
      method="get"
      role="search"
      // Two of these exist in the DOM (desktop row + mobile row) and only one
      // is ever displayed, but two identically-named `search` landmarks is
      // still an accessibility defect (axe: landmark-unique), so each is named.
      aria-label={idPrefix === 'mob' ? 'Site search (mobile)' : 'Site search'}
      // Declarative WebMCP (2026-11-26): an in-browser agent can drive this
      // form directly without a registered tool, because the tool name and the
      // description travel with the markup. React passes lowercase unknown
      // attributes straight through to the DOM.
      {...({
        toolname: 'search_alaya_catalogue',
        tooldescription: 'Search Alaya Insider products, brands, departments and buying guides by keyword.',
      } as Record<string, string>)}
      // ── NO `overflow-hidden` HERE. EVER. (owner, 2026-11-27) ─────────────
      // It was here to round the three children into one pill, and it silently
      // deleted the entire autocomplete: the suggestion panel is `absolute`
      // inside a wrapper INSIDE this form, so the form's overflow clipped it to
      // its own 40-pixel band. The list was rendered, the live region announced
      // "8 suggestions for B", the API answered, the DOM tests passed — and the
      // visitor saw nothing, because it was painted nowhere. jsdom cannot see
      // clipping; a browser can. The rounding is done on the first and last
      // child instead, which cannot clip anything.
      className="flex min-w-0 flex-1 items-stretch rounded-md bg-white focus-within:ring-2 focus-within:ring-forest/60"
    >
      <label htmlFor={`${idPrefix}-dept`} className="sr-only">Search department</label>
      <select
        id={`${idPrefix}-dept`}
        name="dept"
        defaultValue=""
        className="hidden max-w-[128px] shrink-0 cursor-pointer rounded-l-md border-r border-[#d5d5d5] bg-[#f3f3f3] px-2.5 text-[12px] text-[#0f1111] outline-none sm:block"
      >
        <option value="">All</option>
        {navDepartments.map((c) => (
          <option key={c.slug} value={c.slug}>{c.name}{c.is_live === false ? ' (Coming soon)' : ''}</option>
        ))}
      </select>
      {/* 2026-11-26 (owner request): the input is now the live autocomplete.
          The form, the department scope and the GET /search submission are
          untouched — SearchSuggest renders the same <input name="q"> inside
          them and only adds the suggestion list underneath. */}
      <SearchSuggest idPrefix={idPrefix} name="q" placeholder={idPrefix === 'mob' ? 'Search the catalogue' : 'Search products, brands, guides'} />
      {/* Discovery entry point (2026-12-09). Deliberately a LINK, not a second
          text field: the owner ruling is that this site has exactly ONE search
          box, and this is not one — it navigates to the photo/description
          surface, which owns its own input. Sits before the submit button so
          the input keeps its rounded-right join with the search button. */}
      <Link
        href="/discover"
        aria-label="Find a product from a photo"
        title="Find a product from a photo"
        className="flex w-10 shrink-0 items-center justify-center border-l border-[#d5d5d5] bg-white text-[#1f2b33] transition-colors hover:bg-[#f3f3f3]"
      >
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
          <circle cx="12" cy="13" r="4" />
        </svg>
      </Link>
      <button
        type="submit"
        aria-label="Search"
        className="flex w-11 shrink-0 items-center justify-center rounded-r-md bg-[#1f2b33] text-[#f6f2ec] transition-colors hover:bg-[#2c3b45]"
      >
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" />
        </svg>
      </button>
    </form>
  );

  return (
    <header className={`sticky top-0 z-50 transition-shadow duration-200 ease-out ${scrolled ? 'shadow-[0_10px_24px_-18px_rgba(15,17,17,0.7)]' : ''}`}>
      {/* ── Row 1 — storefront masthead ─────────────────────────────── */}
      <div className="chrome-bar">
        <div className="container-page flex h-[58px] items-center gap-1.5 sm:gap-3">
          <Link href="/" aria-label="Alaya Insider — home" className="studio-logo">
            ALAYA<span>INSIDER</span>
          </Link>

          {/* 2026-11-20 (owner): the "Shopping in <country>" block is gone.
              The buy panel already states which Amazon store each link opens,
              and the block was crowding the search field on tablets. */}

          {/* Scoped search — desktop */}
          <div className="mx-auto hidden min-w-[220px] max-w-[640px] flex-1 sm:flex">
            {searchField('hdr')}
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-0.5 sm:ml-0">
            {/* Owner, 2026-11-30: comparing is the shopper's own choice, so the
                chrome carries the count of what is already in their tray. */}
            <CompareBadge className="inline-flex" />
            <SavedBadge />
          </div>
        </div>

        {/* Scoped search — mobile, its own row exactly like the reference */}
        <div className="container-page pb-2.5 sm:hidden">{searchField('mob')}</div>
      </div>

      {/* ── Row 2 — department navigation ─────────────────────────────── */}
      <div className="chrome-nav">
        <button type="button" className="nav-shift" aria-label="Previous shopping links" onClick={() => moveRail(-1)}>‹</button>
        <div ref={rail} className="container-page flex h-10 items-center gap-0.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            id="department-trigger"
            onClick={() => {
              if (window.matchMedia('(min-width: 1024px)').matches) setMenuOpen((v) => !v);
              else setMobileOpen(true);
            }}
            onMouseEnter={openMenu}
            onMouseLeave={scheduleClose}
            onFocus={openMenu}
            aria-expanded={menuOpen || mobileOpen}
            aria-controls="department-panel"
            className="chrome-link shrink-0 font-semibold"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
            All
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`transition-transform duration-300 ${menuOpen ? 'rotate-180' : ''}`}>
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>

          <Link href="/showroom" className="chrome-link shrink-0 font-semibold">Style gallery</Link>
          <Link href="/looks" prefetch={false} className="chrome-link shrink-0">Outfit builder</Link>
          <Link href="/products" className="chrome-link shrink-0">Catalogue</Link>
          {navDepartments.map((category) => (
            <Link key={category.slug} href={`/category/${category.slug}`} className="chrome-link shrink-0">
              {category.name}{category.is_live === false && <span className="ml-1 text-xs font-normal text-ink-muted"> (Coming soon)</span>}
            </Link>
          ))}

          {/* JOB B (owner, 2026-11-20): labels, hrefs, order and visibility
              come from the `menus` table via the admin; the seed array is the
              fallback so a fresh database renders the same rail. */}
          {visibleLinks(railLinks).map((link) => (
            <Link key={`${link.href}-${link.label}`} href={link.href} className="chrome-link shrink-0">
              {link.label}
            </Link>
          ))}
        </div>
        <button type="button" className="nav-shift" aria-label="More shopping links" onClick={() => moveRail(1)}>›</button>
      </div>

      {/* Department panel — the full list behind "All". */}
      {menuOpen && (
        <div
          id="department-panel"
          onMouseEnter={openMenu}
          onMouseLeave={scheduleClose}
          className="panel-in absolute left-0 right-0 top-full z-40 hidden max-h-[calc(100vh-104px)] overflow-y-auto border-b border-cardline bg-white shadow-[0_40px_60px_-40px_rgba(15,17,17,0.5)] lg:block"
        >
          <div className="container-page grid grid-cols-[1.7fr_1fr] gap-12 py-8">
            <div>
              <p className="mb-3 text-[13px] font-bold text-[#0f1111]">Departments</p>
              <ul className="grid grid-cols-3 gap-x-5 gap-y-0.5">
                {navDepartments.map((category) => (
                  <li key={category.slug}>
                    <Link
                      href={`/category/${category.slug}`}
                      onClick={() => setMenuOpen(false)}
                      className="block rounded px-1.5 py-1.5 text-[13px] text-[#0f1111] hover:bg-cream hover:underline"
                    >
                      {category.name}{category.is_live === false && <span className="ml-1 text-xs font-normal text-ink-muted"> (Coming soon)</span>}
                    </Link>
                  </li>
                ))}
                {navDepartments.length === 0 && (
                  <li className="py-2 text-[13px] text-ink-muted">Departments open as products are curated.</li>
                )}
              </ul>
              <Link href="/categories" onClick={() => setMenuOpen(false)} className="mt-4 inline-flex items-center gap-1 text-[12.5px] font-semibold text-[#0f1111] underline underline-offset-4">
                All departments
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
              </Link>
            </div>

            <div className="border-l border-cardline pl-10">
              <p className="mb-3 text-[13px] font-bold text-[#0f1111]">Start here</p>
              <ul className="space-y-1.5">
                <li><Link href="/products?sort=popular" onClick={() => setMenuOpen(false)} className="text-[13px] text-ink-muted hover:text-[#0f1111] hover:underline">Trending products</Link></li>
                <li><Link href="/products?editors_pick=true" onClick={() => setMenuOpen(false)} className="text-[13px] text-ink-muted hover:text-[#0f1111] hover:underline">Editor&apos;s picks</Link></li>
                <li><Link href="/looks" prefetch={false} onClick={() => setMenuOpen(false)} className="text-[13px] text-ink-muted hover:underline">Outfit builder</Link></li>
                <li><Link href="/collections" onClick={() => setMenuOpen(false)} className="text-[13px] text-ink-muted hover:text-[#0f1111] hover:underline">Collections</Link></li>
                <li><Link href="/brands" onClick={() => setMenuOpen(false)} className="text-[13px] text-ink-muted hover:text-[#0f1111] hover:underline">Brands</Link></li>
                <li><Link href="/journal" onClick={() => setMenuOpen(false)} className="text-[13px] text-ink-muted hover:text-[#0f1111] hover:underline">Buying guides</Link></li>
                <li><Link href="/saved" onClick={() => setMenuOpen(false)} className="text-[13px] text-ink-muted hover:text-[#0f1111] hover:underline">Saved items</Link></li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-[75] lg:hidden">
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setMobileOpen(false)}
            className="scrim-in absolute inset-0 bg-ink/50"
          />
          <div className="drawer-in absolute inset-y-0 left-0 flex w-[86%] max-w-sm flex-col bg-white shadow-float">
            <div className="flex items-center justify-between bg-forest px-5 py-4 text-white">
              <p className="text-[15px] font-bold">All</p>
              <button type="button" onClick={() => setMobileOpen(false)} aria-label="Close menu" className="flex h-9 w-9 items-center justify-center rounded text-white hover:bg-white/15">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-4">
              <p className="mb-1.5 text-[13px] font-bold text-[#0f1111]">Departments</p>
              <nav aria-label="Mobile departments" className="mb-5 divide-y divide-cardline border-y border-cardline">
                {navDepartments.map((category) => (
                  <Link key={category.slug} href={`/category/${category.slug}`} onClick={() => setMobileOpen(false)} className="flex items-center justify-between py-3 text-[14px] text-[#0f1111]">
                    {category.name}{category.is_live === false && <span className="ml-1 text-xs font-normal text-ink-muted"> (Coming soon)</span>}
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
                  </Link>
                ))}
                {navDepartments.length === 0 && (
                  <p className="py-3 text-[13px] text-ink-muted">Departments open as products are curated.</p>
                )}
              </nav>

              <p className="mb-1.5 text-[13px] font-bold text-[#0f1111]">Shop</p>
              <nav aria-label="Mobile shop" className="mb-5 space-y-0.5">
                {[
                  { href: '/showroom', label: 'Style gallery' },
                  { href: '/looks', label: 'Outfit builder' },
                  { href: '/products', label: 'Shop all' },
                  { href: '/products?sort=popular', label: 'Trending products' },
                  { href: '/products?editors_pick=true', label: "Editor's picks" },
                  { href: '/collections', label: 'Collections' },
                  { href: '/brands', label: 'Brands' },
                  { href: '/categories', label: 'All departments' },
                  { href: '/journal', label: 'Guides' },
                  { href: '/compare', label: 'Compare' },
                  { href: '/saved', label: 'Saved items' },
                  { href: '/about', label: 'About' },
                  { href: '/contact', label: 'Contact' },
                ].map((link) => (
                  <Link key={link.href} href={link.href} onClick={() => setMobileOpen(false)} className="block rounded px-1 py-2.5 text-[14px] text-ink-muted hover:bg-cream hover:text-[#0f1111]">
                    {link.label}
                  </Link>
                ))}
              </nav>
            </div>

            <div className="border-t border-cardline px-5 py-4">
              <p className="text-[10.5px] leading-relaxed text-ink-muted/80">
                Curated picks · every affiliate link disclosed · prices live on Amazon.
              </p>
            </div>
          </div>
        </div>
      )}

    </header>
  );
}
