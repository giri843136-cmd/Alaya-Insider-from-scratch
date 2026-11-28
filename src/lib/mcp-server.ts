import getDb from './db';
import { getSearchCatalog } from './search-index';
import { buildSuggestions } from './search-suggest';
import { normalizeSearchInput } from './search-input';
import { abs } from './structured-data';

/**
 * THE CATALOGUE AS AN MCP SERVER (2026-11-26).
 *
 * The agent-readiness audit asked for an MCP Server Card at
 * `/.well-known/mcp/server-card.json`. Publishing a card that advertises an
 * endpoint which does not exist would be a claim with nothing behind it, so the
 * endpoint is here: a stateless JSON-RPC 2.0 MCP server over HTTP at `/api/mcp`,
 * serving the same catalogue the storefront serves.
 *
 * Deliberately small and read-only. Every tool answers from published rows:
 *   - search_catalogue  the exact ranking the header dropdown uses, so an agent
 *                       and a shopper can never be told two different things;
 *   - find_products     a browsable list with page URLs, brand, category, price
 *                       when the catalogue carries one;
 *   - get_product       one product by slug;
 *   - list_departments  the top-level departments, for "what do you sell".
 *
 * Nothing here writes, orders or reaches a private row. Prices are reported
 * from the catalogue's own column and are `null` when the catalogue has none —
 * never estimated, never scraped at request time.
 */

export const MCP_PROTOCOL_VERSION = '2025-06-18';

export const MCP_SERVER_INFO = {
  name: 'alaya-insider-catalogue',
  title: 'Alaya Insider catalogue',
  version: '1.0.0',
};

export const MCP_ENDPOINT_PATH = '/api/mcp';

export type McpTool = {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations?: Record<string, unknown>;
};

export const MCP_TOOLS: McpTool[] = [
  {
    name: 'search_catalogue',
    title: 'Search the catalogue',
    description:
      'Search Alaya Insider products, brands, departments, collections and journal articles. Returns ranked suggestions with the URL to open for each. This is the same ranking the site’s own autocomplete uses.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', maxLength: 100, description: 'What the shopper typed, e.g. "muji aroma diffuser" (maximum 100 characters).' },
        limit: { type: 'integer', minimum: 1, maximum: 20, description: 'Rows to return (default 8).' },
      },
      required: ['query'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'find_products',
    title: 'Find products',
    description:
      'List published products matching a term, with page URL, brand, category and the catalogue price when one exists. Use it when the caller wants a browsable list rather than autocomplete rows.',
    inputSchema: {
      type: 'object',
      properties: {
        search: { type: 'string', maxLength: 100, description: 'Free-text term, maximum 100 characters. Omit to list the newest products.' },
        limit: { type: 'integer', minimum: 1, maximum: 24, description: 'Products to return (default 8).' },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'get_product',
    title: 'Get one product',
    description:
      'Fetch a single published product by slug (the last segment of a /product/… URL): name, brand, category, description, image, price and currency when the catalogue carries them.',
    inputSchema: {
      type: 'object',
      properties: { slug: { type: 'string', maxLength: 120, pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*
      required: ['slug'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'list_departments',
    title: 'List departments',
    description: 'The top-level shopping departments the catalogue is organised into, with their category URLs.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
];

const clamp = (value: unknown, min: number, max: number, fallback: number) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(Math.trunc(n), min), max);
};

type Row = Record<string, unknown>;

function db() {
  return getDb() as unknown as {
    prepare: (sql: string) => { all: (...params: unknown[]) => Row[]; get: (...params: unknown[]) => Row | undefined };
  };
}

function searchCatalogue(args: Row) {
  const query = normalizeSearchInput(typeof args.query === 'string' ? args.query : '').query;
  if (!query) return { query, suggestions: [], didYouMean: null };
  const limit = clamp(args.limit, 1, 20, 8);
  const catalog = getSearchCatalog(db() as never);
  const result = buildSuggestions(catalog, query, { limit });
  return {
    query,
    didYouMean: result.didYouMean,
    suggestions: result.suggestions.map((row) => ({
      type: row.type,
      label: row.label,
      sublabel: row.sublabel ?? null,
      url: abs(row.href),
      score: row.score,
    })),
  };
}

function findProducts(args: Row) {
  const limit = clamp(args.limit, 1, 24, 8);
  const search = normalizeSearchInput(typeof args.search === 'string' ? args.search : '').query;
  const where = ["p.deleted_at IS NULL", "p.status = 'published'"];
  const params: unknown[] = [];
  if (search) {
    where.push('(LOWER(p.name) LIKE LOWER(?) OR LOWER(COALESCE(p.short_description, \'\')) LIKE LOWER(?))');
    params.push(`%${search}%`, `%${search}%`);
  }
  const rows = db()
    .prepare(
      `SELECT p.slug, p.name, p.short_description, p.primary_image, p.currency, p.current_price,
              b.name AS brand_name, c.name AS category_name
         FROM products p
         LEFT JOIN brands b ON b.id = p.brand_id
         LEFT JOIN categories c ON c.id = p.category_id
        WHERE ${where.join(' AND ')}
        ORDER BY p.created_at DESC, p.name ASC
        LIMIT ?`,
    )
    .all(...params, limit);
  return {
    search: search || null,
    count: rows.length,
    products: rows.map((row) => ({
      slug: row.slug,
      name: row.name,
      url: abs(`/product/${row.slug}`),
      brand: row.brand_name ?? null,
      category: row.category_name ?? null,
      description: row.short_description ?? null,
      image: row.primary_image ?? null,
      // The catalogue's own price, or nothing. Never fetched, never estimated.
      price: row.current_price ?? null,
      currency: row.current_price != null ? row.currency ?? null : null,
    })),
  };
}

function getProduct(args: Row) {
  const rawSlug = typeof args.slug === 'string' ? args.slug.trim() : '';
  if (!rawSlug || rawSlug.length > 120 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(rawSlug)) {
    throw new Error('A valid product slug of 1–120 letters, numbers and single hyphens is required.');
  }
  const slug = rawSlug.toLowerCase();
  const row = db()
    .prepare(
      `SELECT p.slug, p.name, p.short_description, p.full_description, p.primary_image,
              p.currency, p.current_price, p.specifications, p.best_for,
              b.name AS brand_name, b.slug AS brand_slug,
              c.name AS category_name, c.slug AS category_slug
         FROM products p
         LEFT JOIN brands b ON b.id = p.brand_id
         LEFT JOIN categories c ON c.id = p.category_id
        WHERE p.slug = ? AND p.deleted_at IS NULL AND p.status = 'published'`,
    )
    .get(slug);
  if (!row) return { found: false, slug };
  return {
    found: true,
    slug: row.slug,
    name: row.name,
    url: abs(`/product/${row.slug}`),
    brand: row.brand_name ?? null,
    brandUrl: row.brand_slug ? abs(`/brand/${row.brand_slug}`) : null,
    category: row.category_name ?? null,
    categoryUrl: row.category_slug ? abs(`/category/${row.category_slug}`) : null,
    description: row.short_description ?? null,
    fullDescription: row.full_description ?? null,
    image: row.primary_image ?? null,
    bestFor: row.best_for ?? null,
    price: row.current_price ?? null,
    currency: row.current_price != null ? row.currency ?? null : null,
  };
}

function listDepartments() {
  const rows = db()
    .prepare(
      `SELECT name, slug FROM categories
        WHERE parent_id IS NULL AND slug NOT LIKE '\\_\\_%' ESCAPE '\\'
        ORDER BY sort_order ASC, name ASC`,
    )
    .all();
  return { count: rows.length, departments: rows.map((row) => ({ name: row.name, url: abs(`/category/${row.slug}`) })) };
}

/** Execute one tool. Throws only for a genuinely bad request; unknown names are handled by the caller. */
export function callTool(name: string, args: Row): unknown {
  switch (name) {
    case 'search_catalogue':
      return searchCatalogue(args);
    case 'find_products':
      return findProducts(args);
    case 'get_product':
      return getProduct(args);
    case 'list_departments':
      return listDepartments();
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}
, description: 'Lowercase product slug, maximum 120 characters, e.g. "muji-aroma-diffuser"' } },
      required: ['slug'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'list_departments',
    title: 'List departments',
    description: 'The top-level shopping departments the catalogue is organised into, with their category URLs.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
];

const clamp = (value: unknown, min: number, max: number, fallback: number) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(Math.trunc(n), min), max);
};

type Row = Record<string, unknown>;

function db() {
  return getDb() as unknown as {
    prepare: (sql: string) => { all: (...params: unknown[]) => Row[]; get: (...params: unknown[]) => Row | undefined };
  };
}

function searchCatalogue(args: Row) {
  const query = String(args.query ?? '').trim();
  if (!query) return { query, suggestions: [], didYouMean: null };
  const limit = clamp(args.limit, 1, 20, 8);
  const catalog = getSearchCatalog(db() as never);
  const result = buildSuggestions(catalog, query, { limit });
  return {
    query,
    didYouMean: result.didYouMean,
    suggestions: result.suggestions.map((row) => ({
      type: row.type,
      label: row.label,
      sublabel: row.sublabel ?? null,
      url: abs(row.href),
      score: row.score,
    })),
  };
}

function findProducts(args: Row) {
  const limit = clamp(args.limit, 1, 24, 8);
  const search = String(args.search ?? '').trim();
  const where = ["p.deleted_at IS NULL", "p.status = 'published'"];
  const params: unknown[] = [];
  if (search) {
    where.push('(LOWER(p.name) LIKE LOWER(?) OR LOWER(COALESCE(p.short_description, \'\')) LIKE LOWER(?))');
    params.push(`%${search}%`, `%${search}%`);
  }
  const rows = db()
    .prepare(
      `SELECT p.slug, p.name, p.short_description, p.primary_image, p.currency, p.current_price,
              b.name AS brand_name, c.name AS category_name
         FROM products p
         LEFT JOIN brands b ON b.id = p.brand_id
         LEFT JOIN categories c ON c.id = p.category_id
        WHERE ${where.join(' AND ')}
        ORDER BY p.created_at DESC, p.name ASC
        LIMIT ?`,
    )
    .all(...params, limit);
  return {
    search: search || null,
    count: rows.length,
    products: rows.map((row) => ({
      slug: row.slug,
      name: row.name,
      url: abs(`/product/${row.slug}`),
      brand: row.brand_name ?? null,
      category: row.category_name ?? null,
      description: row.short_description ?? null,
      image: row.primary_image ?? null,
      // The catalogue's own price, or nothing. Never fetched, never estimated.
      price: row.current_price ?? null,
      currency: row.current_price != null ? row.currency ?? null : null,
    })),
  };
}

function getProduct(args: Row) {
  const slug = String(args.slug ?? '').trim();
  if (!slug) throw new Error('A product slug is required.');
  const row = db()
    .prepare(
      `SELECT p.slug, p.name, p.short_description, p.full_description, p.primary_image,
              p.currency, p.current_price, p.specifications, p.best_for,
              b.name AS brand_name, b.slug AS brand_slug,
              c.name AS category_name, c.slug AS category_slug
         FROM products p
         LEFT JOIN brands b ON b.id = p.brand_id
         LEFT JOIN categories c ON c.id = p.category_id
        WHERE p.slug = ? AND p.deleted_at IS NULL AND p.status = 'published'`,
    )
    .get(slug);
  if (!row) return { found: false, slug };
  return {
    found: true,
    slug: row.slug,
    name: row.name,
    url: abs(`/product/${row.slug}`),
    brand: row.brand_name ?? null,
    brandUrl: row.brand_slug ? abs(`/brand/${row.brand_slug}`) : null,
    category: row.category_name ?? null,
    categoryUrl: row.category_slug ? abs(`/category/${row.category_slug}`) : null,
    description: row.short_description ?? null,
    fullDescription: row.full_description ?? null,
    image: row.primary_image ?? null,
    bestFor: row.best_for ?? null,
    price: row.current_price ?? null,
    currency: row.current_price != null ? row.currency ?? null : null,
  };
}

function listDepartments() {
  const rows = db()
    .prepare(
      `SELECT name, slug FROM categories
        WHERE parent_id IS NULL AND slug NOT LIKE '\\_\\_%' ESCAPE '\\'
        ORDER BY sort_order ASC, name ASC`,
    )
    .all();
  return { count: rows.length, departments: rows.map((row) => ({ name: row.name, url: abs(`/category/${row.slug}`) })) };
}

/** Execute one tool. Throws only for a genuinely bad request; unknown names are handled by the caller. */
export function callTool(name: string, args: Row): unknown {
  switch (name) {
    case 'search_catalogue':
      return searchCatalogue(args);
    case 'find_products':
      return findProducts(args);
    case 'get_product':
      return getProduct(args);
    case 'list_departments':
      return listDepartments();
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}
