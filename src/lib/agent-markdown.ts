/**
 * MARKDOWN FOR AGENTS — the same facts as the HTML, in the shape a language
 * model can read without parsing a document tree.
 *
 * Served two ways (see src/app/md/[...path]/route.ts and src/middleware.ts):
 *   - explicitly at  /md/<path>
 *   - negotiated    when a client sends `Accept: text/markdown` for a public
 *                   page, the middleware rewrites to /md/<path>
 *
 * Rules this module keeps:
 *   - REAL DATA ONLY. Every line comes from the database on this request. No
 *     invented prices, availability, ratings or URLs.
 *   - NO PRICE. Prices are fetched live from the retailer per request and the
 *     visible CTA says "See live price on Amazon"; a markdown snapshot would
 *     be a stale claim, so the canonical HTML page is linked instead.
 *   - CANONICAL FIRST. Line three of every document is the canonical HTML URL,
 *     so an agent that re-publishes the text knows which page it belongs to.
 *   - NO PRIVATE SURFACE. Categories, products, articles and the public pages
 *     only — never /admin, /api, users, orders or customer records.
 */
import getDb from './db';
import { PARKED_ANCHOR } from './taxonomy-v1';
import { SITE_URL } from './structured-data';

export interface MarkdownDoc {
  body: string;
  canonical: string;
}

/** Strip an HTML fragment down to readable text, one line per block. */
export function htmlToText(html: string | null | undefined): string {
  if (!html) return '';
  return String(html)
    .replace(/<\s*br\s*\/?\s*>/gi, '\n')
    .replace(/<\/\s*(p|div|li|h[1-6]|tr|blockquote)\s*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .split('\n')
    .map((l) => l.trim())
    .join('\n')
    .trim();
}

/** Absolute URL for a local image path; external CDN URLs are passed through. */
function absoluteImage(src: string | null | undefined): string | null {
  if (!src) return null;
  const s = String(src).trim();
  if (!s) return null;
  if (/^https?:\/\//i.test(s)) return s;
  return `${SITE_URL}${s.startsWith('/') ? '' : '/'}${s}`;
}

function header(title: string, canonical: string, description?: string | null): string[] {
  const lines = [`# ${title}`, '', `Canonical: ${canonical}`];
  if (description) lines.push('', `> ${String(description).replace(/\s+/g, ' ').trim()}`);
  return lines;
}

const ROOT_CANONICAL = `${SITE_URL}/`;

/** `/` — what the site is, and where to go next. */
export function homeMarkdown(): MarkdownDoc {
  const db = getDb();
  const departments = db
    .prepare(
      `SELECT c.slug, c.name, c.description,
              (SELECT COUNT(*) FROM categories k WHERE k.parent_id = c.id) AS children
       FROM categories c WHERE c.parent_id IS NULL AND c.slug != ?
       ORDER BY c.sort_order, c.name`,
    )
    .all(PARKED_ANCHOR) as Array<{ slug: string; name: string; description: string | null; children: number }>;
  const products = (db.prepare("SELECT COUNT(*) n FROM products WHERE status='published' AND deleted_at IS NULL").get() as any)?.n ?? 0;
  const articles = (db.prepare("SELECT COUNT(*) n FROM articles WHERE status='published' AND deleted_at IS NULL").get() as any)?.n ?? 0;

  const lines = header(
    'Alaya Insider',
    ROOT_CANONICAL,
    'An independent editorial shopping guide: curated products, honest comparisons and practical ' +
      'recommendations across 15 departments. Every product links out to the retailer; the site does ' +
      'not sell directly and takes no orders.',
  );
  lines.push('', '## Departments', '');
  for (const d of departments) {
    lines.push(`- [${d.name}](${SITE_URL}/category/${d.slug}) — ${d.children} ${d.children === 1 ? 'category' : 'categories'}`);
  }
  lines.push(
    '',
    '## Discover',
    '',
    `- [All products](${SITE_URL}/products) — ${products} published`,
    `- [All departments](${SITE_URL}/categories)`,
    `- [Collections](${SITE_URL}/collections)`,
    `- [Brands](${SITE_URL}/brands)`,
    `- [Journal](${SITE_URL}/journal) — ${articles} published`,
    '',
    '## About the site',
    '',
    `- [About](${SITE_URL}/about)`,
    `- [Contact](${SITE_URL}/contact)`,
    `- [Affiliate disclosure](${SITE_URL}/affiliate-disclosure)`,
    `- [Privacy policy](${SITE_URL}/privacy-policy)`,
    '',
    '## Prices',
    '',
    `This site does not publish retailer prices as if they were offers: a product page says ` +
      `"See live price on Amazon" and the live price is fetched at request time. Treat the retailer ` +
      `as the source of truth. Affiliate links are marked as such on the HTML pages.`,
  );
  return { body: lines.join('\n') + '\n', canonical: ROOT_CANONICAL };
}

/** `/categories` — the department index. */
export function categoriesMarkdown(): MarkdownDoc {
  const db = getDb();
  const departments = db
    .prepare(
      `SELECT c.slug, c.name, c.description,
              (SELECT COUNT(*) FROM categories k WHERE k.parent_id = c.id) AS children
       FROM categories c WHERE c.parent_id IS NULL AND c.slug != ?
       ORDER BY c.sort_order, c.name`,
    )
    .all(PARKED_ANCHOR) as Array<{ slug: string; name: string; description: string | null; children: number }>;
  const canonical = `${SITE_URL}/categories`;
  const lines = header('Categories — every department', canonical, 'Every department on Alaya Insider, with the categories it holds.');
  lines.push('', '## Departments', '');
  for (const d of departments) {
    const note = d.description ? ` — ${htmlToText(d.description).split('\n')[0]}` : '';
    lines.push(`- [${d.name}](${SITE_URL}/category/${d.slug}): ${d.children} ${d.children === 1 ? 'category' : 'categories'}${note}`);
  }
  return { body: lines.join('\n') + '\n', canonical };
}

interface CategoryRow {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  seo_description: string | null;
  banner_image: string | null;
  image: string | null;
  parent_id: string | null;
}

/** Resolve a `/category/a/b/c` path by walking parents. Returns null when any level is missing. */
function resolveCategoryPath(pathname: string): { row: CategoryRow; chain: CategoryRow[] } | null {
  const db = getDb();
  const parts = pathname.split('/').filter(Boolean);
  if (parts[0] !== 'category' || parts.length < 2) return null;
  const bySlug = db.prepare(
    'SELECT id, slug, name, description, seo_description, banner_image, image, parent_id FROM categories WHERE slug = ?',
  );
  let parent: string | null = null;
  const chain: CategoryRow[] = [];
  for (const slug of parts.slice(1)) {
    const row = bySlug.get(slug) as CategoryRow | undefined;
    if (!row) return null;
    if (parent === null ? row.parent_id !== null : row.parent_id !== parent) return null;
    chain.push(row);
    parent = row.id;
  }
  return { row: chain[chain.length - 1], chain };
}

/** `/category/<…>` — breadcrumb, child categories, and the products the page lists. */
export function categoryMarkdown(pathname: string): MarkdownDoc | null {
  const resolved = resolveCategoryPath(pathname);
  if (!resolved) return null;
  const db = getDb();
  const { row, chain } = resolved;
  const canonical = `${SITE_URL}${pathname}`;

  const children = db
    .prepare('SELECT slug, name FROM categories WHERE parent_id = ? ORDER BY sort_order, name')
    .all(row.id) as Array<{ slug: string; name: string }>;
  const products = db
    .prepare(
      `SELECT p.slug, p.name, b.name AS brand_name
       FROM products p LEFT JOIN brands b ON p.brand_id = b.id
       WHERE (p.category_id = ? OR p.subcategory_id = ? OR p.category_id IN (SELECT id FROM categories WHERE parent_id = ?))
         AND p.status = 'published' AND p.deleted_at IS NULL
       ORDER BY p.is_featured DESC, p.created_at DESC LIMIT 100`,
    )
    .all(row.id, row.id, row.id) as Array<{ slug: string; name: string; brand_name: string | null }>;

  const lines = header(row.name, canonical, row.seo_description || row.description);
  const image = absoluteImage(row.banner_image || row.image);
  if (image) lines.push('', `Banner: ${image}`);
  lines.push('', '## Where this sits', '');
  lines.push(`- [Home](${SITE_URL}/)`);
  lines.push(`- [Categories](${SITE_URL}/categories)`);
  for (const c of chain.slice(0, -1)) lines.push(`- [${c.name}](${SITE_URL}/category/${chain.slice(0, chain.indexOf(c) + 1).map((x) => x.slug).join('/')})`);
  lines.push(`- ${row.name}`);

  if (children.length) {
    lines.push('', '## Categories', '');
    for (const c of children) {
      lines.push(`- [${c.name}](${SITE_URL}/category/${pathname.split('/').filter(Boolean).slice(1).join('/')}/${c.slug})`);
    }
  }
  lines.push('', '## Products', '');
  if (products.length) {
    for (const p of products) {
      lines.push(`- [${p.name}](${SITE_URL}/product/${p.slug})${p.brand_name ? ` — ${p.brand_name}` : ''}`);
    }
  } else {
    lines.push('No published products in this category yet.');
  }
  return { body: lines.join('\n') + '\n', canonical };
}

/** `/product/<slug>` — the facts a buyer asks for, with no fabricated price. */
export function productMarkdown(slug: string): MarkdownDoc | null {
  const db = getDb();
  const p = db
    .prepare(
      `SELECT p.slug, p.name, p.short_description, p.full_description, p.primary_image,
              p.global_affiliate_url, p.india_affiliate_url, b.name AS brand_name,
              c.name AS category_name, c.slug AS category_slug
       FROM products p
       LEFT JOIN brands b ON p.brand_id = b.id
       LEFT JOIN categories c ON p.category_id = c.id
       WHERE p.slug = ? AND p.status = 'published' AND p.deleted_at IS NULL`,
    )
    .get(slug) as any;
  if (!p) return null;

  const canonical = `${SITE_URL}/product/${p.slug}`;
  const lines = header(p.name, canonical, p.short_description);
  const image = absoluteImage(p.primary_image);
  if (image) lines.push('', `![${p.name}](${image})`);
  if (p.brand_name) lines.push('', `Brand: ${p.brand_name}`);
  if (p.category_name && p.category_slug) lines.push(`Category: [${p.category_name}](${SITE_URL}/category/${p.category_slug})`);

  const body = htmlToText(p.full_description);
  if (body) lines.push('', '## Description', '', body);

  lines.push(
    '',
    '## Price and availability',
    '',
    'Not stated here on purpose. The price and stock are fetched live from the retailer when the page ' +
      `is viewed — open the page (${canonical}) or the retailer listing for the current figure.`,
    '',
    '## Where to buy',
    '',
  );
  const buy = p.india_affiliate_url || p.global_affiliate_url;
  if (buy) {
    lines.push(`- Affiliate link: ${buy}`);
    lines.push(`- It is an affiliate link: ${SITE_URL}/affiliate-disclosure`);
  } else {
    lines.push('This product has no live retailer link at this time.');
  }
  return { body: lines.join('\n') + '\n', canonical };
}

/** `/journal` — the published index. */
export function journalIndexMarkdown(): MarkdownDoc {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT slug, title, excerpt, published_at FROM articles
       WHERE status = 'published' AND deleted_at IS NULL
       ORDER BY published_at DESC LIMIT 100`,
    )
    .all() as Array<{ slug: string; title: string; excerpt: string | null; published_at: string | null }>;
  const canonical = `${SITE_URL}/journal`;
  const lines = header('Journal — buying guides and analysis', canonical, 'Every published guide and review on Alaya Insider.');
  lines.push('', '## Articles', '');
  if (!rows.length) lines.push('No published articles yet.');
  for (const a of rows) {
    const date = a.published_at ? ` (${String(a.published_at).slice(0, 10)})` : '';
    lines.push(`- [${a.title}](${SITE_URL}/journal/${a.slug})${date}`);
  }
  return { body: lines.join('\n') + '\n', canonical };
}

/** `/journal/<slug>` — the article body as text, with its own metadata. */
export function articleMarkdown(slug: string): MarkdownDoc | null {
  const db = getDb();
  const a = db
    .prepare(
      `SELECT a.slug, a.title, a.excerpt, a.content, a.published_at, a.updated_at,
              (SELECT first_name || ' ' || last_name FROM users WHERE id = a.author_id) AS author_name
       FROM articles a WHERE a.slug = ? AND a.status = 'published' AND a.deleted_at IS NULL`,
    )
    .get(slug) as any;
  if (!a) return null;
  const canonical = `${SITE_URL}/journal/${a.slug}`;
  const lines = header(a.title, canonical, a.excerpt);
  const meta: string[] = [];
  if (a.author_name) meta.push(`Author: ${a.author_name}`);
  if (a.published_at) meta.push(`Published: ${String(a.published_at).slice(0, 10)}`);
  if (a.updated_at) meta.push(`Updated: ${String(a.updated_at).slice(0, 10)}`);
  if (meta.length) lines.push('', ...meta);
  const body = htmlToText(a.content);
  if (body) lines.push('', body);
  return { body: lines.join('\n') + '\n', canonical };
}

/** `/about` and `/contact` and the legal pages, as text. */
export function staticPageMarkdown(slug: string): MarkdownDoc | null {
  const allowed = new Set(['about', 'contact', 'affiliate-disclosure', 'privacy-policy', 'terms', 'cookie-policy']);
  if (!allowed.has(slug)) return null;
  const db = getDb();
  const page = db.prepare('SELECT slug, title, content FROM pages WHERE slug = ?').get(slug) as
    | { slug: string; title: string; content: string | null }
    | undefined;

  const canonical = `${SITE_URL}/${slug}`;
  const title = page?.title || slug.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());
  const lines = header(title, canonical);
  const text = htmlToText(page?.content);
  if (text) lines.push('', text);
  if (slug === 'contact') {
    lines.push(
      '',
      '## How to reach us',
      '',
      `- Contact form: ${SITE_URL}/contact`,
      `- Email: see the address published on the contact page (${SITE_URL}/contact)`,
    );
  }
  return { body: lines.join('\n') + '\n', canonical };
}

export type MarkdownResult = { status: 200; doc: MarkdownDoc } | { status: 404 };

/** Resolve any `/md/<path>` request to a document. */
export function renderMarkdown(pathname: string): MarkdownResult {
  const p = pathname.replace(/\/+$/, '') || '';
  const seg = p.split('/').filter(Boolean);

  if (!seg.length) return { status: 200, doc: homeMarkdown() };
  if (seg[0] === 'categories' && seg.length === 1) return { status: 200, doc: categoriesMarkdown() };
  if (seg[0] === 'journal' && seg.length === 1) return { status: 200, doc: journalIndexMarkdown() };
  if (seg[0] === 'journal' && seg.length === 2) {
    const doc = articleMarkdown(seg[1]);
    return doc ? { status: 200, doc } : { status: 404 };
  }
  if (seg[0] === 'product' && seg.length === 2) {
    const doc = productMarkdown(seg[1]);
    return doc ? { status: 200, doc } : { status: 404 };
  }
  if (seg[0] === 'category' && seg.length >= 2) {
    const doc = categoryMarkdown('/' + seg.join('/'));
    return doc ? { status: 200, doc } : { status: 404 };
  }
  if (seg.length === 1) {
    const doc = staticPageMarkdown(seg[0]);
    return doc ? { status: 200, doc } : { status: 404 };
  }
  return { status: 404 };
}

export { isMarkdownNegotiable } from './markdown-negotiation';
