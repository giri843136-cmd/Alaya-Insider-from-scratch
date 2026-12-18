/**
 * JOB B (owner, 2026-11-20): the chrome's DEFAULT links, client-safe.
 *
 * This module holds the seed arrays and types only — no database import — so
 * the client Header/Footer can fall back to the exact chrome that shipped
 * before the admin took ownership, and every existing test fixture still
 * renders the same storefront.
 */
export interface ChromeLink {
  label: string;
  href: string;
  visible: boolean;
  /** Normalised to the array index on write; read order is `sort`. */
  sort: number;
}

export type MenuLocation =
  | 'header_rail'
  | 'footer_shop'
  | 'footer_company'
  | 'footer_legal'
  | 'footer_discover';

export const MENU_LOCATIONS: MenuLocation[] = [
  'header_rail',
  'footer_shop',
  'footer_company',
  'footer_legal',
  'footer_discover',
];

export function isMenuLocation(value: unknown): value is MenuLocation {
  return typeof value === 'string' && (MENU_LOCATIONS as string[]).includes(value);
}

export interface MenuMeta {
  source?: 'departments';
  limit?: number;
}

export interface MenuRead {
  location: MenuLocation;
  title: string;
  items: ChromeLink[];
  meta: MenuMeta;
}

/** The two fixed links the header rail renders after the departments today. */
export const HEADER_RAIL_SEED: ChromeLink[] = [
  { label: 'Guides', href: '/journal', visible: true, sort: 0 },
  { label: 'Collections', href: '/collections', visible: true, sort: 1 },
];

export const FOOTER_SHOP_SEED: ChromeLink[] = [
  { label: 'All Products', href: '/products', visible: true, sort: 0 },
  { label: 'Collections', href: '/collections', visible: true, sort: 1 },
  { label: 'Brands', href: '/brands', visible: true, sort: 2 },
  { label: 'Categories', href: '/categories', visible: true, sort: 3 },
  { label: 'Saved Items', href: '/saved', visible: true, sort: 4 },
];

export const FOOTER_COMPANY_SEED: ChromeLink[] = [
  { label: 'About', href: '/about', visible: true, sort: 0 },
  { label: 'Contact', href: '/contact', visible: true, sort: 1 },
  { label: 'Compare', href: '/compare', visible: true, sort: 2 },
  { label: 'Affiliate Disclosure', href: '/affiliate-disclosure', visible: true, sort: 3 },
];

export const FOOTER_LEGAL_SEED: ChromeLink[] = [
  { label: 'Privacy', href: '/privacy-policy', visible: true, sort: 0 },
  { label: 'Terms', href: '/terms', visible: true, sort: 1 },
  { label: 'Cookies', href: '/cookie-policy', visible: true, sort: 2 },
];

/** The Discover column: fixed lead links, then departments, bounded. */
export const FOOTER_DISCOVER_SEED: ChromeLink[] = [
  { label: 'Guides', href: '/journal', visible: true, sort: 0 },
];

export const DISCOVER_DEFAULT_LIMIT = 8;

export interface MenuSeed {
  location: MenuLocation;
  title: string;
  items: ChromeLink[];
  meta: MenuMeta;
}

export const MENU_SEEDS: MenuSeed[] = [
  { location: 'header_rail', title: 'Header rail', items: HEADER_RAIL_SEED, meta: {} },
  { location: 'footer_shop', title: 'Shop', items: FOOTER_SHOP_SEED, meta: {} },
  { location: 'footer_company', title: 'Company', items: FOOTER_COMPANY_SEED, meta: {} },
  { location: 'footer_legal', title: 'Legal', items: FOOTER_LEGAL_SEED, meta: {} },
  {
    location: 'footer_discover',
    title: 'Discover',
    items: FOOTER_DISCOVER_SEED,
    meta: { source: 'departments', limit: DISCOVER_DEFAULT_LIMIT },
  },
];

/** The announcement strip copy, byte-identical to the shipped homepage row. */
export const ANNOUNCEMENT_SEED = {
  text: 'Curated living across every department — discover verified picks worldwide',
  href: '/collections',
  visible: 'true',
};

export interface AnnouncementChrome {
  text: string;
  href: string;
  visible: boolean;
}

export interface SocialLinkChrome {
  label: string;
  href: string;
  key: 'social_instagram' | 'social_pinterest' | 'social_twitter';
}

export interface ChromeData {
  headerRail: ChromeLink[];
  footerShop: MenuRead;
  footerCompany: MenuRead;
  footerLegal: MenuRead;
  footerDiscover: MenuRead;
  announcement: AnnouncementChrome;
  socials?: SocialLinkChrome[];
}

/** The seed for one location, shaped exactly like a DB read. */
export function menuDefault(location: MenuLocation): MenuRead {
  const seed = MENU_SEEDS.find((s) => s.location === location)!;
  return { location, title: seed.title, items: seed.items, meta: seed.meta };
}

/** Visible-only projection used by the storefront renderers. */
export function visibleLinks(links: ChromeLink[]): Array<{ label: string; href: string }> {
  return links.filter((l) => l.visible).map((l) => ({ label: l.label, href: l.href }));
}
