/**
 * STRUCTURED DATA — the one place the storefront builds JSON-LD.
 *
 * Owner brief (2026-11-24): "structured meaning 0/14 … implement appropriate,
 * valid JSON-LD, never fabricate ratings, reviews, prices or availability."
 *
 * Two rules this module exists to enforce:
 *
 * 1. NOTHING INVENTED. `sameAs` comes from the site's own settings, and an
 *    empty setting produces no link at all — a profile URL for an account that
 *    does not exist is a false claim about the business, and the old markup
 *    hardcoded three of them. The contact email comes from the same settings
 *    row that the admin panel edits, so the claim and the panel cannot drift.
 *
 * 2. NOTHING UNESCAPED. Every `<script type="application/ld+json">` here is
 *    written through `safeJsonLd`, which escapes `<`, `>` and `&`, so a
 *    description containing `</script>` can never break out of the element —
 *    the classic JSON-LD XSS hole. `JSON.stringify` alone is not enough.
 *
 * Page-level graph: each page emits ONE script holding a `@graph`, so the
 * entities can reference each other by `@id` and no page carries two
 * conflicting copies of the same thing.
 */
import getDb from './db';

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://alayainsider.com').replace(/\/+$/, '');

/** Absolute URL for a site-relative path. */
export function abs(path: string): string {
  return path.startsWith('http') ? path : `${SITE_URL}${path.startsWith('/') ? '' : '/'}${path}`;
}

/**
 * SQLite stores `created_at` / `published_at` as `YYYY-MM-DD HH:MM:SS` (UTC).
 * schema.org `Date`/`DateTime` — and `<lastmod>` in a sitemap — want
 * `YYYY-MM-DDTHH:MM:SSZ`. The space-separated form is not ISO 8601: Google
 * parses it leniently today, but the Rich Results Test flags `datePublished`
 * and Search Console silently drops an unparseable `lastmod`, so the one
 * place that formats dates for machines formats them properly.
 *
 * Anything already carrying a `T` (an ISO value written by a newer code path)
 * passes through untouched; an unparseable or empty value yields `undefined`
 * and the property is omitted, because a wrong date is worse than no date.
 */
export function isoDateTime(value: unknown): string | undefined {
  // Strings only, and only shapes that actually start with a date. `Date.parse`
  // is generous enough to turn the number 0 into 2000-01-01, which is exactly
  // the kind of silent invention this helper exists to prevent.
  if (typeof value !== 'string') return undefined;
  const raw = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?)?/.test(raw)) return undefined;
  const candidate = raw.includes('T') ? raw : `${raw.replace(' ', 'T')}Z`;
  const parsed = Date.parse(candidate);
  if (Number.isNaN(parsed)) return undefined;
  return new Date(parsed).toISOString();
}

/**
 * Serialise JSON-LD for a <script> element.
 *
 * `JSON.stringify` leaves `<` and `&` intact, so `{"description":"…</script>
 * <img onerror=…>"}` closes the script element and the rest becomes HTML. The
 * escapes below are the ones Next.js itself recommends; `\u003c` is still valid
 * JSON and still parses to the same string for every consumer.
 */
export function safeJsonLd(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/** One script per page: a `@graph` so entities can cross-reference by @id. */
export function jsonLdGraph(nodes: Array<Record<string, any> | null | undefined>) {
  return {
    '@context': 'https://schema.org',
    '@graph': nodes.filter((n): n is Record<string, any> => !!n),
  };
}

/** A postal address as schema.org expects it, built only from declared settings. */
export interface PostalAddress {
  streetAddress?: string;
  addressLocality?: string;
  addressRegion?: string;
  postalCode?: string;
  addressCountry?: string;
}

export interface SiteIdentity {
  name: string;
  url: string;
  email: string;
  description: string;
  /** Only profiles the owner actually declared — empty settings are dropped. */
  sameAs: string[];
  /** Declared telephone, or '' — never a placeholder number. */
  telephone: string;
  /** null unless at least one address setting holds a value. */
  address: PostalAddress | null;
}

const IDENTITY_DESCRIPTION =
  'Curated products, honest comparisons, and practical recommendations to help you buy with confidence.';

const SOCIAL_KEYS: Array<[string, (handle: string) => string]> = [
  ['social_instagram', (v) => `https://instagram.com/${v}`],
  ['social_twitter', (v) => `https://twitter.com/${v}`],
  ['social_pinterest', (v) => `https://pinterest.com/${v}`],
  ['social_youtube', (v) => `https://youtube.com/@${v}`],
  ['social_linkedin', (v) => `https://www.linkedin.com/company/${v}`],
  ['social_facebook', (v) => `https://facebook.com/${v}`],
];

/** Settings key -> schema.org PostalAddress property. */
const BUSINESS_ADDRESS_KEYS: Record<string, keyof PostalAddress> = {
  business_street: 'streetAddress',
  business_city: 'addressLocality',
  business_region: 'addressRegion',
  business_postal_code: 'postalCode',
  business_country: 'addressCountry',
};

/** A setting may hold a bare handle or a full URL; both resolve to a profile URL. */
function socialUrl(settingKey: string, value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  if (/^https?:\/\//i.test(v)) return v;
  const rule = SOCIAL_KEYS.find(([k]) => k === settingKey);
  if (!rule) return null;
  return rule[1](v.replace(/^@/, ''));
}

/**
 * The business as the database knows it. Never throws: the layout renders on
 * every route, including a fresh clone with no settings row yet, and a missing
 * settings table must not take the whole page down.
 */
export function getSiteIdentity(): SiteIdentity {
  const identity: SiteIdentity = {
    name: 'Alaya Insider',
    url: SITE_URL,
    email: '',
    description: IDENTITY_DESCRIPTION,
    sameAs: [],
    telephone: '',
    address: null,
  };
  try {
    const db = getDb();
    const rows = db
      .prepare(
        "SELECT key, value FROM site_settings WHERE key IN (" +
          "'contact_email','contact_phone','business_street','business_city','business_region'," +
          "'business_postal_code','business_country','social_instagram','social_twitter'," +
          "'social_pinterest','social_youtube','social_linkedin','social_facebook')",
      )
      .all() as Array<{ key: string; value: string }>;
    const address: PostalAddress = {};
    for (const row of rows) {
      const value = String(row.value ?? '').trim();
      if (!value) continue;
      if (row.key === 'contact_email') {
        identity.email = value;
        continue;
      }
      if (row.key === 'contact_phone') {
        identity.telephone = value;
        continue;
      }
      const addressKey = BUSINESS_ADDRESS_KEYS[row.key];
      if (addressKey) {
        address[addressKey] = value;
        continue;
      }
      const url = socialUrl(row.key, value);
      if (url) identity.sameAs.push(url);
    }
    if (Object.keys(address).length) identity.address = address;
  } catch {
    // No settings table (fresh DB, fixture, build): identity stays minimal.
  }
  return identity;
}

/** The organisation entity — @id so pages can point at it instead of re-declaring it. */
export function organizationNode(identity: SiteIdentity, logoUrl = `${SITE_URL}/favicon.ico`) {
  const node: Record<string, any> = {
    '@type': 'Organization',
    '@id': `${identity.url}/#organization`,
    name: identity.name,
    url: identity.url,
    description: identity.description,
    logo: {
      '@type': 'ImageObject',
      '@id': `${identity.url}/#logo`,
      url: logoUrl,
      contentUrl: logoUrl,
    },
  };
  if (identity.email) node.email = identity.email;
  // Agent-readiness (2026-11-26): an assistant asked "how do I reach this
  // business, where are they" could not answer, because the node carried neither
  // a telephone nor an address. Both come from settings now — and stay absent
  // while those settings are empty, because a made-up phone number is worse
  // than a missing one.
  if (identity.telephone) node.telephone = identity.telephone;
  if (identity.address) node.address = { '@type': 'PostalAddress', ...identity.address };
  if (identity.sameAs.length) node.sameAs = identity.sameAs;
  if (identity.email || identity.telephone) {
    node.contactPoint = {
      '@type': 'ContactPoint',
      contactType: 'customer support',
      ...(identity.email ? { email: identity.email } : {}),
      ...(identity.telephone ? { telephone: identity.telephone } : {}),
      availableLanguage: ['en'],
      url: `${identity.url}/contact`,
    };
  }
  return node;
}

/** The site entity, with the search action the site really implements. */
export function webSiteNode(identity: SiteIdentity) {
  return {
    '@type': 'WebSite',
    '@id': `${identity.url}/#website`,
    name: identity.name,
    url: identity.url,
    description: identity.description,
    publisher: { '@id': `${identity.url}/#organization` },
    potentialAction: {
      '@type': 'SearchAction',
      target: { '@type': 'EntryPoint', urlTemplate: `${identity.url}/search?q={search_term_string}` },
      'query-input': 'required name=search_term_string',
    },
  };
}

export interface WebPageInput {
  path: string;
  name: string;
  description?: string;
  /** schema.org subtype: 'WebPage' | 'AboutPage' | 'ContactPage' | 'CollectionPage'. */
  type?: string;
  image?: string;
  breadcrumbs?: Array<{ label: string; href?: string }>;
}

/** A page entity, optionally with its breadcrumb trail, in one graph. */
export function webPageNode(identity: SiteIdentity, input: WebPageInput) {
  const url = abs(input.path);
  const node: Record<string, any> = {
    '@type': input.type || 'WebPage',
    '@id': `${url}#webpage`,
    url,
    name: input.name,
    isPartOf: { '@id': `${identity.url}/#website` },
    about: { '@id': `${identity.url}/#organization` },
  };
  if (input.description) node.description = input.description;
  if (input.image) node.primaryImageOfPage = { '@type': 'ImageObject', url: abs(input.image) };
  if (input.breadcrumbs?.length) {
    node.breadcrumb = { '@id': `${url}#breadcrumb` };
  }
  return node;
}

/** The breadcrumb trail as its own entity (same @id the page points at). */
export function breadcrumbNode(path: string, items: Array<{ label: string; href?: string }>) {
  const url = abs(path);
  const list = items.filter((i) => !!i.label);
  if (!list.length) return null;
  return {
    '@type': 'BreadcrumbList',
    '@id': `${url}#breadcrumb`,
    itemListElement: list.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.label,
      ...(item.href ? { item: abs(item.href) } : {}),
    })),
  };
}

/**
 * A category page: CollectionPage whose main entity is the ItemList of the
 * products the page actually shows. Positions are the rendered order, and only
 * rows that exist are listed — no placeholders.
 */
export function collectionPageNode(
  identity: SiteIdentity,
  input: {
    path: string;
    name: string;
    description?: string;
    products: Array<{ slug: string; name: string }>;
    breadcrumbs: Array<{ label: string; href?: string }>;
    image?: string;
  },
) {
  const page = webPageNode(identity, {
    path: input.path,
    name: input.name,
    description: input.description,
    type: 'CollectionPage',
    image: input.image,
    breadcrumbs: input.breadcrumbs,
  });
  const url = abs(input.path);
  const items = input.products.filter((p) => p.slug && p.name);
  if (items.length) {
    page.mainEntity = {
      '@type': 'ItemList',
      '@id': `${url}#products`,
      numberOfItems: items.length,
      itemListElement: items.map((p, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        url: abs(`/product/${p.slug}`),
        name: p.name,
      })),
    };
  }
  return page;
}
